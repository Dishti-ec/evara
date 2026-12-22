/**
 * constellationSvg.js — renders and animates the constellation SVG
 *
 * Responsibilities:
 *   • Build SVG elements from the engine graph
 *   • Run the weaving animation timeline (PRD §4 step 4)
 *   • Animate camera (viewBox) to follow the active word
 *   • Signal when each word completes (callbacks)
 *   • Support pan & zoom in explore mode
 *
 * PRD animation timings (§4):
 *   250 ms start star, 500 ms line, 80 ms per small star,
 *   250 ms end star, 900 ms between words
 *
 * Credits: concept @the_alchemy_book, AstraLoom reference @_mohith_151_
 */

import { createStar, createMemoryRing, createWordLink } from './starShape.js';
import { computeViewBox } from './engine.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// ── Timing constants (PRD §4) ────────────────────────────────────────────────
const T_START_STAR  =  250;  // ms — word-start star pop
const T_LINE        =  500;  // ms — line draw
const T_SMALL_STAR  =   80;  // ms — per modifier star pop
const T_END_STAR    =  250;  // ms — endpoint star pop
const T_BETWEEN     =  900;  // ms — pause between words
const T_LABEL_FADE  =  600;  // ms — word label fade in

// ── easing ───────────────────────────────────────────────────────────────────
const ease = {
  out: t => 1 - Math.pow(1 - t, 3),
  inOut: t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
};

// ── SVG line length helper ───────────────────────────────────────────────────
function lineLen(el) {
  try { return el.getTotalLength(); }
  catch { return 0; }
}

// ── Main renderer class ──────────────────────────────────────────────────────

export class ConstellationSvg {
  /**
   * @param {SVGSVGElement} svgEl    The <svg> element to render into
   * @param {object}        graph    Output of buildConstellation()
   * @param {number[]}      cpWords  Word indices that are checkpoints
   */
  constructor(svgEl, graph, cpWords = []) {
    this.svg     = svgEl;
    this.graph   = graph;
    this.cpWords = new Set(cpWords);

    // Groups
    this._gLinks  = this._makeGroup('g-links');   // inter-word dashes
    this._gLines  = this._makeGroup('g-lines');   // baseline + extra strokes
    this._gStars  = this._makeGroup('g-stars');   // all stars + rings
    this._gLabels = this._makeGroup('g-labels');  // word labels

    // Animation state
    this._timer    = null;
    this._paused   = false;
    this._queue    = [];
    this._qIdx     = 0;
    this._running  = false;

    // Camera (viewBox) animation
    this._vbCurrent = null;
    this._vbTarget  = null;
    this._vbRaf     = null;

    // Pan/zoom (explore mode)
    this._pan       = { active: false, startX: 0, startY: 0, originVB: null };
    this._pinch     = { active: false, startDist: 0, originVB: null };

    // Callbacks
    this.onWordComplete   = null; // (wordIndex) => void
    this.onCheckpoint     = null; // (wordIndex) => void  — called after word complete
    this.onFinale         = null; // () => void
    this.onLetterComplete = null; // (wordIndex, letterIndex, letter) => void
  }

  // ── Setup ──────────────────────────────────────────────────────────────────

  _makeGroup(id) {
    const g = document.createElementNS(SVG_NS, 'g');
    g.id = id;
    this.svg.appendChild(g);
    return g;
  }

  /**
   * Set the initial viewBox to fit the whole constellation (zoomed out).
   */
  fitAll() {
    const { bounds } = this.graph;
    if (!bounds) return;
    const ar = this.svg.clientWidth / (this.svg.clientHeight || 1);
    const vb = computeViewBox(bounds, 100, ar);
    this.svg.setAttribute('viewBox', vb);
    this._vbCurrent = vb.split(' ').map(Number);
  }

  /**
   * Animate viewBox to show the given word's bounding area.
   */
  focusWord(wordIndex) {
    const word = this.graph.words[wordIndex];
    if (!word) return;

    const pts = word.segments.flatMap(s => [
      s.start, s.end, ...s.modifierStars,
      ...s.extraStrokes.flatMap(es => [es.from, es.to])
    ]);
    const xs = pts.map(p => p.x);
    const ys = pts.map(p => p.y);
    const pad = 90;
    const xMin = Math.min(...xs) - pad;
    const xMax = Math.max(...xs) + pad;
    const yMin = Math.min(...ys) - pad;
    const yMax = Math.max(...ys) + pad;

    const ar = this.svg.clientWidth / (this.svg.clientHeight || 1);
    let w = xMax - xMin;
    let h = yMax - yMin;
    if (w / h < ar) w = h * ar; else h = w / ar;
    const cx = (xMin + xMax) / 2;
    const cy = (yMin + yMax) / 2;

    this._animateViewBox([cx - w / 2, cy - h / 2, w, h]);
  }

  _animateViewBox(target) {
    this._vbTarget = target;
    if (!this._vbCurrent) {
      this._vbCurrent = [...target];
      this.svg.setAttribute('viewBox', target.join(' '));
      return;
    }
    if (this._vbRaf) return; // already running
    const start  = [...this._vbCurrent];
    const dur    = 800;
    const t0     = performance.now();
    const tick   = (now) => {
      const prog = Math.min(1, (now - t0) / dur);
      const e    = ease.inOut(prog);
      this._vbCurrent = start.map((v, i) => v + (target[i] - v) * e);
      this.svg.setAttribute('viewBox', this._vbCurrent.join(' '));
      if (prog < 1) {
        this._vbRaf = requestAnimationFrame(tick);
      } else {
        this._vbRaf = null;
        this._vbCurrent = [...target];
      }
    };
    this._vbRaf = requestAnimationFrame(tick);
  }

  // ── Weaving animation ──────────────────────────────────────────────────────

  /**
   * Start the sequential weaving animation.
   * @param {number} [startWord=0]  Word index to begin from
   */
  startWeaving(startWord = 0) {
    this._buildQueue();
    this._qIdx   = 0;
    this._running = true;
    this._paused  = false;

    // Skip to startWord
    if (startWord > 0) {
      this._qIdx = this._queue.findIndex(item => item.wordIndex >= startWord);
      if (this._qIdx < 0) this._qIdx = 0;
    }

    this._runNext();
  }

  pause()  { this._paused = true;  clearTimeout(this._timer); }
  resume() { if (this._paused) { this._paused = false; this._runNext(); } }
  isPaused() { return this._paused; }

  /**
   * Skip directly to the finale view (all words revealed instantly).
   */
  skipToEnd() {
    this.pause();
    clearTimeout(this._timer);
    this._running = false;
    // Render all remaining words instantly
    for (let wi = 0; wi < this.graph.words.length; wi++) {
      this._renderWordInstant(wi);
    }
    this.fitAll();
    if (this.onFinale) this.onFinale();
  }

  /**
   * Jump to a specific word (renders all prior words instantly, then continues).
   */
  jumpToWord(wi) {
    clearTimeout(this._timer);
    this._running = false;
    for (let i = 0; i < wi; i++) this._renderWordInstant(i);
    this.startWeaving(wi);
  }

  // ── Queue builder ──────────────────────────────────────────────────────────

  _buildQueue() {
    this._queue = [];
    for (let wi = 0; wi < this.graph.words.length; wi++) {
      const word = this.graph.words[wi];
      this._queue.push({ type: 'wordStart', wordIndex: wi, word });

      for (let si = 0; si < word.segments.length; si++) {
        const seg = word.segments[si];
        this._queue.push({ type: 'segment', wordIndex: wi, segIndex: si, seg, word });
      }

      this._queue.push({ type: 'wordEnd', wordIndex: wi, word });

      if (this.cpWords.has(wi)) {
        this._queue.push({ type: 'checkpoint', wordIndex: wi });
      }
    }
    this._queue.push({ type: 'finale' });
  }

  _runNext() {
    if (this._paused || !this._running) return;
    if (this._qIdx >= this._queue.length) return;

    const item = this._queue[this._qIdx++];
    this._processItem(item);
  }

  _schedule(ms, fn) {
    if (this._paused) return;
    this._timer = setTimeout(() => { fn(); this._runNext(); }, ms);
  }

  _processItem(item) {
    switch (item.type) {
      case 'wordStart': {
        // Focus camera on this word
        this.focusWord(item.wordIndex);
        // Draw the inter-word link if it exists
        if (item.word.linkFrom) {
          const link = createWordLink(item.word.linkFrom, item.word.startStar);
          this._gLinks.appendChild(link);
        }
        // Pop the word-start star
        const star = createStar('wordStart', item.word.startStar.x, item.word.startStar.y, {
          dataWordIndex: String(item.wordIndex)
        });
        this._gStars.appendChild(star);
        this._schedule(T_START_STAR, () => star.classList.add('popped'));
        break;
      }

      case 'segment': {
        const { seg, wordIndex, segIndex } = item;
        const totalMs = T_LINE + seg.modifierStars.length * T_SMALL_STAR + T_END_STAR;

        // Draw baseline
        this._drawLine(seg, wordIndex, segIndex);

        // After line draws, pop modifier stars, then endpoint
        let delay = T_LINE;
        for (let mi = 0; mi < seg.modifierStars.length; mi++) {
          const m = seg.modifierStars[mi];
          const modStar = createStar('modifier', m.x, m.y);
          this._gStars.appendChild(modStar);
          setTimeout(() => modStar.classList.add('popped'), delay);
          delay += T_SMALL_STAR;
        }

        // Endpoint star
        const endStar = createStar('endpoint', seg.end.x, seg.end.y, {
          dataWordIndex: String(wordIndex),
          dataSegIndex:  String(segIndex)
        });
        this._gStars.appendChild(endStar);
        setTimeout(() => endStar.classList.add('popped'), delay);

        // Letter complete callback
        if (this.onLetterComplete) {
          setTimeout(() => this.onLetterComplete(wordIndex, segIndex, seg.letter), delay);
        }

        this._schedule(totalMs, () => {});
        break;
      }

      case 'wordEnd': {
        // Add word label
        const word = item.word;
        const cx   = (word.startStar.x + word.segments[word.segments.length - 1].end.x) / 2;
        const cy   = word.startStar.y + 28; // below the word
        const label = document.createElementNS(SVG_NS, 'text');
        label.setAttribute('x', cx.toFixed(2));
        label.setAttribute('y', cy.toFixed(2));
        label.classList.add('word-label');
        label.textContent = word.word;
        this._gLabels.appendChild(label);

        // Add memory ring if checkpoint
        if (this.cpWords.has(item.wordIndex)) {
          const ring = createMemoryRing(word.startStar.x, word.startStar.y);
          this._gStars.appendChild(ring);
          setTimeout(() => ring.classList.add('visible'), 200);
        }

        if (this.onWordComplete) this.onWordComplete(item.wordIndex);

        this._schedule(T_LABEL_FADE, () => label.classList.add('visible'));
        break;
      }

      case 'checkpoint': {
        // Pause and fire callback; app.js resumes after memory card closes
        this._paused = true;
        if (this.onCheckpoint) this.onCheckpoint(item.wordIndex);
        break;
      }

      case 'finale': {
        this._running = false;
        // Zoom out to full view
        this.fitAll();
        // Apply glow to all stars
        setTimeout(() => {
          this._gStars.classList.add('finale-glow');
          this._gLines.classList.add('finale-glow');
          if (this.onFinale) this.onFinale();
        }, 1200);
        break;
      }
    }
  }

  // ── Line drawing ───────────────────────────────────────────────────────────

  _drawLine(seg, wordIndex, segIndex) {
    const { drawStart, drawEnd, glyph } = seg;

    if (glyph.baseline === 'double') {
      // V: two parallel lines offset ±3.2 px perpendicular (PRD §3.3)
      const offset = glyph.doubleOffset || 3.2;
      const dx = drawEnd.x - drawStart.x;
      const dy = drawEnd.y - drawStart.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const px = -dy / len * offset;
      const py =  dx / len * offset;

      this._makeLine(
        { x: drawStart.x + px, y: drawStart.y + py },
        { x: drawEnd.x   + px, y: drawEnd.y   + py },
        'c-line'
      );
      this._makeLine(
        { x: drawStart.x - px, y: drawStart.y - py },
        { x: drawEnd.x   - px, y: drawEnd.y   - py },
        'c-line'
      );
    } else {
      // Single baseline
      const line = this._makeLine(drawStart, drawEnd, 'c-line');
      this._animateDraw(line);
    }

    // Extra strokes (B, C, H, P, Q)
    for (const es of seg.extraStrokes) {
      this._makeLine(es.from, es.to, 'c-line-extra');
    }

    // W slashes
    if (glyph.baseline === 'slashed' && glyph.slashT) {
      const { start, end, length } = seg;
      for (const tPos of glyph.slashT) {
        const { localToWorld } = this._getLocalToWorld(start, end, length);
        const slashFrom = localToWorld(tPos, -0.4);
        const slashTo   = localToWorld(tPos,  0.4);
        this._makeLine(slashFrom, slashTo, 'c-line-slash');
      }
    }
  }

  _getLocalToWorld(start, end, length) {
    const ux = (end.x - start.x) / length;
    const uy = (end.y - start.y) / length;
    const px = -uy, py = ux;
    const offset = Math.max(16, Math.min(30, length * 0.24));
    return {
      localToWorld: (t, n) => ({
        x: start.x + t * (end.x - start.x) + n * offset * px,
        y: start.y + t * (end.y - start.y) + n * offset * py
      })
    };
  }

  _makeLine(from, to, cssClass) {
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', from.x.toFixed(2));
    line.setAttribute('y1', from.y.toFixed(2));
    line.setAttribute('x2', to.x.toFixed(2));
    line.setAttribute('y2', to.y.toFixed(2));
    line.classList.add(cssClass);
    this._gLines.appendChild(line);
    return line;
  }

  _animateDraw(line) {
    // Use stroke-dashoffset animation via getTotalLength
    requestAnimationFrame(() => {
      const len = lineLen(line);
      if (!len) return;
      line.style.strokeDasharray  = `${len}`;
      line.style.strokeDashoffset = `${len}`;
      line.style.transition = `stroke-dashoffset ${T_LINE}ms ease`;
      requestAnimationFrame(() => { line.style.strokeDashoffset = '0'; });
    });
  }

  // ── Instant render (for skip / jump) ──────────────────────────────────────

  _renderWordInstant(wi) {
    const word = this.graph.words[wi];
    if (!word || this._renderedInstant?.has(wi)) return;
    if (!this._renderedInstant) this._renderedInstant = new Set();
    this._renderedInstant.add(wi);

    if (word.linkFrom) {
      this._gLinks.appendChild(createWordLink(word.linkFrom, word.startStar));
    }

    this._gStars.appendChild(
      createStar('wordStart', word.startStar.x, word.startStar.y)
    );

    for (const seg of word.segments) {
      this._makeLine(seg.drawStart, seg.drawEnd, 'c-line');
      for (const es of seg.extraStrokes) this._makeLine(es.from, es.to, 'c-line-extra');
      for (const m of seg.modifierStars) this._gStars.appendChild(createStar('modifier', m.x, m.y));
      this._gStars.appendChild(createStar('endpoint', seg.end.x, seg.end.y));
    }

    if (this.cpWords.has(wi)) {
      const ring = createMemoryRing(word.startStar.x, word.startStar.y);
      ring.classList.add('visible');
      this._gStars.appendChild(ring);
    }

    const cx = (word.startStar.x + word.segments[word.segments.length - 1].end.x) / 2;
    const cy  = word.startStar.y + 28;
    const label = document.createElementNS(SVG_NS, 'text');
    label.setAttribute('x', cx.toFixed(2));
    label.setAttribute('y', cy.toFixed(2));
    label.classList.add('word-label', 'visible');
    label.textContent = word.word;
    this._gLabels.appendChild(label);
  }

  // ── Pan & Zoom (explore mode) ──────────────────────────────────────────────

  enablePanZoom() {
    const svg = this.svg;
    svg.addEventListener('pointerdown', e => this._onPanStart(e));
    svg.addEventListener('pointermove', e => this._onPanMove(e));
    svg.addEventListener('pointerup',   e => this._onPanEnd(e));
    svg.addEventListener('wheel',       e => this._onWheel(e), { passive: false });
    svg.addEventListener('touchstart',  e => this._onTouchStart(e), { passive: true });
    svg.addEventListener('touchmove',   e => this._onTouchMove(e),  { passive: false });
  }

  _getVB() {
    return (this._vbCurrent || this.svg.getAttribute('viewBox').split(' ').map(Number));
  }

  _setVB(vb) {
    this._vbCurrent = [...vb];
    this.svg.setAttribute('viewBox', vb.join(' '));
  }

  _svgPoint(clientX, clientY) {
    const rect = this.svg.getBoundingClientRect();
    const vb   = this._getVB();
    return {
      x: vb[0] + (clientX - rect.left) / rect.width  * vb[2],
      y: vb[1] + (clientY - rect.top)  / rect.height * vb[3]
    };
  }

  _onPanStart(e) {
    if (e.touches) return;
    this._pan.active  = true;
    this._pan.startX  = e.clientX;
    this._pan.startY  = e.clientY;
    this._pan.originVB = this._getVB();
    svg.setPointerCapture?.(e.pointerId);
  }

  _onPanMove(e) {
    if (!this._pan.active) return;
    const rect = this.svg.getBoundingClientRect();
    const vb   = this._pan.originVB;
    const dx   = -(e.clientX - this._pan.startX) / rect.width  * vb[2];
    const dy   = -(e.clientY - this._pan.startY) / rect.height * vb[3];
    this._setVB([vb[0] + dx, vb[1] + dy, vb[2], vb[3]]);
  }

  _onPanEnd() { this._pan.active = false; }

  _onWheel(e) {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.08 : 0.92;
    const pt     = this._svgPoint(e.clientX, e.clientY);
    const vb     = this._getVB();
    const nw     = vb[2] * factor;
    const nh     = vb[3] * factor;
    this._setVB([
      pt.x - (pt.x - vb[0]) * factor,
      pt.y - (pt.y - vb[1]) * factor,
      nw, nh
    ]);
  }

  _onTouchStart(e) {
    if (e.touches.length === 2) {
      const a = e.touches[0], b = e.touches[1];
      this._pinch.active    = true;
      this._pinch.startDist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
      this._pinch.originVB  = this._getVB();
    } else {
      const t = e.touches[0];
      this._pan.active  = true;
      this._pan.startX  = t.clientX;
      this._pan.startY  = t.clientY;
      this._pan.originVB = this._getVB();
    }
  }

  _onTouchMove(e) {
    if (e.touches.length === 2 && this._pinch.active) {
      e.preventDefault();
      const a    = e.touches[0], b = e.touches[1];
      const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
      const factor = this._pinch.startDist / dist;
      const vb     = this._pinch.originVB;
      const cx     = (a.clientX + b.clientX) / 2;
      const cy     = (a.clientY + b.clientY) / 2;
      const pt     = this._svgPoint(cx, cy);
      const nw     = vb[2] * factor;
      const nh     = vb[3] * factor;
      this._setVB([
        pt.x - (pt.x - vb[0]) * factor,
        pt.y - (pt.y - vb[1]) * factor,
        nw, nh
      ]);
    } else if (e.touches.length === 1 && this._pan.active) {
      const t  = e.touches[0];
      const rect = this.svg.getBoundingClientRect();
      const vb   = this._pan.originVB;
      const dx   = -(t.clientX - this._pan.startX) / rect.width  * vb[2];
      const dy   = -(t.clientY - this._pan.startY) / rect.height * vb[3];
      this._setVB([vb[0] + dx, vb[1] + dy, vb[2], vb[3]]);
    }
  }
}
