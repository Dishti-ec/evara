/**
 * engine.js — constellation layout engine
 *
 * Implements the "Flow" layout described in PRD §3.3–3.4.
 *
 *   • Seeded random via mulberry32 (seed + text.length × 97)
 *   • Zig-zag angles, length 114–138, y clamped 110–490
 *   • Row wrapping: start new row when word would exceed rowWidth
 *   • Near-vertical guard: |dx|/length < 0.21 → retry
 *   • Returns a full graph ready for rendering and animation
 *
 * Credits: concept @the_alchemy_book, AstraLoom reference @_mohith_151_
 */

import { ALPHABET, normaliseText } from './alphabet.js';

// ── Constants (PRD §3.3–3.4) ─────────────────────────────────────────────────

const TRIM_WORD_START = 16;    // px trimmed at word-start star
const TRIM_ENDPOINT   = 11;    // px trimmed at endpoint star
const OFFSET_RATIO    = 0.24;  // perpendicular offset = length × ratio
const OFFSET_MIN      = 16;    // clamp min
const OFFSET_MAX      = 30;    // clamp max
const NEAR_VERT_THRESHOLD = 0.21;  // |dx|/length < this → near vertical

const FLOW_START_X    = 120;
const FLOW_START_Y    = 300;
const Y_MIN           = 110;
const Y_MAX           = 490;

const LENGTH_MIN      = 114;
const LENGTH_MAX      = 138;
const ANGLE_ODD_MIN   =  18;   // degrees up from horizontal (odd letters)
const ANGLE_ODD_MAX   =  44;
const ANGLE_EVEN_MIN  = -44;   // degrees (even letters go downward)
const ANGLE_EVEN_MAX  = -18;

const WORD_GAP_MIN    = 115;   // px between last star and next word start
const WORD_GAP_MAX    = 145;
const WORD_GAP_ANGLE  =  21;   // ± degrees for word-gap direction

// Row wrapping
const ROW_WIDTH_DESKTOP  = 900;
const ROW_WIDTH_MOBILE   = 420;
const ROW_Y_STEP         = 240; // px between row baselines

// ── mulberry32 seeded PRNG ───────────────────────────────────────────────────

function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s += 0x6D2B79F5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rangeRng(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

// ── Local → world coordinate conversion ─────────────────────────────────────

/**
 * Convert (t, n) local coordinates to world (x, y).
 *
 * t: 0–1 along segment from start to end.
 * n: perpendicular, positive = screen-up (PRD §3.3).
 *
 * @param {number} t
 * @param {number} n
 * @param {{x:number,y:number}} start  segment start in world coords
 * @param {{x:number,y:number}} end    segment end in world coords
 * @param {number} length              segment length in px
 * @returns {{x:number, y:number}}
 */
export function localToWorld(t, n, start, end, length) {
  // Unit along-segment vector
  const ux = (end.x - start.x) / length;
  const uy = (end.y - start.y) / length;

  // Perpendicular (screen-up = -y in SVG), rotated 90° CCW
  const px = -uy;
  const py =  ux;   // note: SVG y-axis is flipped, so +n is visually up

  const offset = Math.max(OFFSET_MIN, Math.min(OFFSET_MAX, length * OFFSET_RATIO));

  return {
    x: start.x + t * (end.x - start.x) + n * offset * px,
    y: start.y + t * (end.y - start.y) + n * offset * py
  };
}

// ── Segment trimming ─────────────────────────────────────────────────────────

/**
 * Compute trimmed start and end points for drawing the baseline.
 * Lines are trimmed by TRIM_WORD_START px at the first star,
 * and TRIM_ENDPOINT px at the last star (PRD §3.3).
 *
 * @param {{x:number,y:number}} s start (world)
 * @param {{x:number,y:number}} e end (world)
 * @param {number} length
 * @param {boolean} isWordStart  true if this is the first segment of a word
 * @returns {{ drawStart: {x,y}, drawEnd: {x,y} }}
 */
function trimmedSegment(s, e, length, isWordStart) {
  const ux = (e.x - s.x) / length;
  const uy = (e.y - s.y) / length;
  const trimS = isWordStart ? TRIM_WORD_START : TRIM_ENDPOINT;
  const trimE = TRIM_ENDPOINT;
  return {
    drawStart: { x: s.x + ux * trimS, y: s.y + uy * trimS },
    drawEnd:   { x: e.x - ux * trimE, y: e.y - uy * trimE }
  };
}

// ── isNearVertical ───────────────────────────────────────────────────────────

function isNearVertical(dx, length) {
  return Math.abs(dx) / length < NEAR_VERT_THRESHOLD;
}

// ── Main layout function ─────────────────────────────────────────────────────

/**
 * Build a full constellation graph for the given text.
 *
 * @param {string} text        Raw message text
 * @param {number} seed        Numeric seed
 * @param {number} [rowWidth]  Row wrap width in px; defaults to desktop
 * @returns {ConstellationGraph}
 */
export function buildConstellation(text, seed, rowWidth = ROW_WIDTH_DESKTOP) {
  const { words: wordList } = normaliseText(text);
  if (wordList.length === 0) return { words: [], bounds: null };

  const rngSeed = (seed + text.length * 97) >>> 0;
  const rng = mulberry32(rngSeed);

  const words = [];
  let letterIndex = 0; // global letter index (odd/even determines angle direction)

  // Current position for the cursor
  let curX = FLOW_START_X;
  let curY = FLOW_START_Y;

  // Row tracking
  let rowStartX = FLOW_START_X;
  let rowIndex  = 0;

  for (let wi = 0; wi < wordList.length; wi++) {
    const rawWord = wordList[wi];
    const letters = [...rawWord].filter(c => ALPHABET[c]);
    if (letters.length === 0) continue;

    // ── Row-wrap decision ────────────────────────────────────────────────────
    // Estimate word width: average segment length × letter count
    const estimatedWidth = letters.length * ((LENGTH_MIN + LENGTH_MAX) / 2 + WORD_GAP_MIN / letters.length);

    // Start new row if this word would go too far right
    if (wi > 0 && curX + estimatedWidth > rowStartX + rowWidth) {
      rowIndex++;
      curX = FLOW_START_X;
      curY = FLOW_START_Y + rowIndex * ROW_Y_STEP;
      rowStartX = FLOW_START_X;
    }

    const wordStartX = curX;
    const wordStartY = curY;

    // ── Word-gap link (dashed line from previous word's last star) ───────────
    let linkFrom = null;
    if (wi > 0 && words.length > 0) {
      const prevWord = words[words.length - 1];
      const prevLastStar = prevWord.segments[prevWord.segments.length - 1].end;

      // Gap vector: forward +- 21°
      const gapAngleRad = rangeRng(rng, -WORD_GAP_ANGLE, WORD_GAP_ANGLE) * Math.PI / 180;
      const gapDist = rangeRng(rng, WORD_GAP_MIN, WORD_GAP_MAX);
      curX = prevLastStar.x + Math.cos(gapAngleRad) * gapDist;
      curY = prevLastStar.y + Math.sin(gapAngleRad) * gapDist;

      // Clamp y to row bounds
      const rowYMin = Y_MIN + rowIndex * ROW_Y_STEP;
      const rowYMax = Y_MAX + rowIndex * ROW_Y_STEP;
      curY = Math.max(rowYMin, Math.min(rowYMax, curY));

      linkFrom = prevLastStar;
    }

    const wordStartStar = { x: curX, y: curY };
    const segments = [];

    // ── Build each letter segment ─────────────────────────────────────────
    for (let li = 0; li < letters.length; li++) {
      const letter = letters[li];
      const glyph  = ALPHABET[letter];
      const isOdd  = (letterIndex % 2) !== 0;
      letterIndex++;

      let angleMin, angleMax;
      if (isOdd) {
        angleMin = ANGLE_ODD_MIN;
        angleMax = ANGLE_ODD_MAX;
      } else {
        angleMin = ANGLE_EVEN_MIN;
        angleMax = ANGLE_EVEN_MAX;
      }

      // Try up to 8 times to avoid near-vertical
      let angle, length, dx, dy, endX, endY;
      let attempts = 0;
      do {
        angle  = rangeRng(rng, angleMin, angleMax) * Math.PI / 180;
        length = rangeRng(rng, LENGTH_MIN, LENGTH_MAX);
        dx = Math.cos(angle) * length;
        dy = Math.sin(angle) * length;  // SVG y is flipped, but we keep the angle math consistent
        endX = curX + dx;
        endY = curY + dy;
        attempts++;
      } while (isNearVertical(dx, length) && attempts < 8);

      // Clamp y
      const rowYMin = Y_MIN + rowIndex * ROW_Y_STEP;
      const rowYMax = Y_MAX + rowIndex * ROW_Y_STEP;
      endY = Math.max(rowYMin, Math.min(rowYMax, endY));

      const startPt = { x: curX, y: curY };
      const endPt   = { x: endX, y: endY };

      // Recompute actual length after y clamp
      const actualDx = endX - curX;
      const actualDy = endY - curY;
      const actualLength = Math.sqrt(actualDx * actualDx + actualDy * actualDy) || 1;

      // Build modifier star world positions
      const modifierStars = glyph.modifiers.map(([t, n]) =>
        localToWorld(t, n, startPt, endPt, actualLength)
      );

      // Build extra stroke world positions
      const extraStrokes = glyph.extraStrokes.map(([[t0, n0], [t1, n1]]) => ({
        from: localToWorld(t0, n0, startPt, endPt, actualLength),
        to:   localToWorld(t1, n1, startPt, endPt, actualLength)
      }));

      // Trimmed draw endpoints
      const isWordStartSeg = (li === 0);
      const { drawStart, drawEnd } = trimmedSegment(startPt, endPt, actualLength, isWordStartSeg);

      segments.push({
        letter,
        glyph,
        start:         startPt,
        end:           endPt,
        drawStart,
        drawEnd,
        length:        actualLength,
        modifierStars,
        extraStrokes,
        isWordStart:   isWordStartSeg
      });

      curX = endX;
      curY = endY;
    }

    words.push({
      word:       rawWord,
      startStar:  wordStartStar,
      linkFrom,
      segments,
      rowIndex
    });
  }

  // Compute bounding box
  const allX = [], allY = [];
  for (const w of words) {
    for (const seg of w.segments) {
      allX.push(seg.start.x, seg.end.x);
      allY.push(seg.start.y, seg.end.y);
      for (const m of seg.modifierStars) { allX.push(m.x); allY.push(m.y); }
    }
  }
  const bounds = {
    xMin: Math.min(...allX),
    xMax: Math.max(...allX),
    yMin: Math.min(...allY),
    yMax: Math.max(...allY)
  };

  return { words, bounds };
}

/**
 * Compute viewBox for the full constellation with padding.
 * @param {{xMin,xMax,yMin,yMax}} bounds
 * @param {number} pad
 * @param {number} aspectRatio   viewport width / height
 * @returns {string}  SVG viewBox string
 */
export function computeViewBox(bounds, pad = 80, aspectRatio = 16 / 9) {
  const cx = (bounds.xMin + bounds.xMax) / 2;
  const cy = (bounds.yMin + bounds.yMax) / 2;
  let w  = (bounds.xMax - bounds.xMin) + pad * 2;
  let h  = (bounds.yMax - bounds.yMin) + pad * 2;

  // Fit to aspect ratio
  if (w / h < aspectRatio) {
    w = h * aspectRatio;
  } else {
    h = w / aspectRatio;
  }

  return `${cx - w / 2} ${cy - h / 2} ${w} ${h}`;
}
