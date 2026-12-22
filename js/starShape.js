/**
 * starShape.js — SVG star drawing helpers
 *
 * Three tiers of 4-point stars as specified in PRD §3.2.
 * Each star is a <g> element containing a halo circle, the 4-point
 * star path, and optionally a larger transparent hit-target circle.
 *
 * Credits: concept @the_alchemy_book, AstraLoom reference @_mohith_151_
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

// ── Tier specs (PRD §3.2) ────────────────────────────────────────────────────

const TIERS = {
  wordStart: {
    outer:       15.5,
    waist:        4.4,
    flare:       true,    // 45° flare on outer points
    fill:        '#FFF7D6',
    stroke:      '#FFD97D',
    haloR:       22,
    haloClass:   'halo-word'
  },
  endpoint: {
    outer:       10,
    waist:        2.9,
    flare:       false,
    fill:        '#F4F7FF',
    stroke:      '#A5C8FF',
    haloR:       14,
    haloClass:   'halo-end'
  },
  modifier: {
    outer:        4.7,
    waist:        1.5,
    flare:       false,
    fill:        '#CFE2FF',
    stroke:      'none',
    haloR:        0,
    haloClass:   null
  }
};

// ── 4-point star path ────────────────────────────────────────────────────────

/**
 * Build the `d` attribute for a 4-point star centred at (0,0).
 * With flare=true, the spike angle opens by 45° (PRD §3.2 word-start).
 *
 * @param {number} outer  outer radius (tip)
 * @param {number} waist  inner radius (between points)
 * @param {boolean} flare add 45° diagonal flare to outer points
 * @returns {string}
 */
function starPath(outer, waist, flare) {
  if (!flare) {
    // Standard 4-point star: alternate outer/waist at 0°, 90°, 180°, 270°
    // Between each outer tip and the next, two waist points at ±22.5°
    const pts = [];
    for (let i = 0; i < 4; i++) {
      const baseAngle = (i * 90 - 90) * Math.PI / 180;
      // Outer tip
      pts.push([Math.cos(baseAngle) * outer, Math.sin(baseAngle) * outer]);
      // Waist before next
      const w1 = (baseAngle + 45 * Math.PI / 180);
      pts.push([Math.cos(w1) * waist, Math.sin(w1) * waist]);
    }
    return 'M' + pts.map(p => p.map(v => v.toFixed(2)).join(',')).join('L') + 'Z';
  }

  // Flared: outer tips are ± 22.5° wide (PRD "plus 45° flare")
  const pts = [];
  for (let i = 0; i < 4; i++) {
    const baseAngle = (i * 90 - 90) * Math.PI / 180;
    const halfFlare = (22.5 * Math.PI / 180);

    // Left edge of flare
    pts.push([
      Math.cos(baseAngle - halfFlare) * outer * 0.72,
      Math.sin(baseAngle - halfFlare) * outer * 0.72
    ]);
    // Tip
    pts.push([Math.cos(baseAngle) * outer, Math.sin(baseAngle) * outer]);
    // Right edge of flare
    pts.push([
      Math.cos(baseAngle + halfFlare) * outer * 0.72,
      Math.sin(baseAngle + halfFlare) * outer * 0.72
    ]);
    // Waist
    const w1 = baseAngle + 45 * Math.PI / 180;
    pts.push([Math.cos(w1) * waist, Math.sin(w1) * waist]);
  }
  return 'M' + pts.map(p => p.map(v => v.toFixed(2)).join(',')).join('L') + 'Z';
}

// ── Star factory ─────────────────────────────────────────────────────────────

/**
 * Create a star <g> element in SVG namespace.
 *
 * @param {string} tier        'wordStart' | 'endpoint' | 'modifier'
 * @param {number} cx          world x
 * @param {number} cy          world y
 * @param {object} [options]
 * @param {string} [options.extraClass]   additional CSS class on the <g>
 * @param {boolean} [options.withHitArea] add a transparent circle for pointer events
 * @param {string} [options.dataWordIndex]
 * @param {string} [options.dataSegIndex]
 * @returns {SVGGElement}
 */
export function createStar(tier, cx, cy, options = {}) {
  const spec = TIERS[tier];
  if (!spec) throw new Error(`Unknown star tier: ${tier}`);

  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('transform', `translate(${cx.toFixed(2)},${cy.toFixed(2)})`);
  g.classList.add('star-group', `star-${tier}`, 'star-pop');

  if (options.extraClass) g.classList.add(options.extraClass);
  if (options.dataWordIndex != null) g.dataset.wordIndex = options.dataWordIndex;
  if (options.dataSegIndex  != null) g.dataset.segIndex  = options.dataSegIndex;

  // Halo
  if (spec.haloR > 0 && spec.haloClass) {
    const halo = document.createElementNS(SVG_NS, 'circle');
    halo.setAttribute('r', spec.haloR);
    halo.classList.add(spec.haloClass);
    g.appendChild(halo);
  }

  // Star path
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', starPath(spec.outer, spec.waist, spec.flare));
  path.setAttribute('fill', spec.fill);
  if (spec.stroke !== 'none') {
    path.setAttribute('stroke', spec.stroke);
    path.setAttribute('stroke-width', '0.8');
  }
  g.appendChild(path);

  // Transparent hit target (larger circle for pointer events)
  if (options.withHitArea) {
    const hit = document.createElementNS(SVG_NS, 'circle');
    const hitR = Math.max(spec.haloR, spec.outer) + 8;
    hit.setAttribute('r', hitR);
    hit.setAttribute('fill', 'transparent');
    hit.style.cursor = 'pointer';
    hit.style.pointerEvents = 'all';
    g.appendChild(hit);
  }

  return g;
}

/**
 * Create a memory ring <circle> overlaid on a star position.
 * PRD §5.3 — a ring on an existing node.
 *
 * @param {number} cx
 * @param {number} cy
 * @param {number} [r=22]
 * @returns {SVGCircleElement}
 */
export function createMemoryRing(cx, cy, r = 22) {
  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('cx', cx.toFixed(2));
  ring.setAttribute('cy', cy.toFixed(2));
  ring.setAttribute('r', r);
  ring.classList.add('memory-ring');
  return ring;
}

/**
 * Create a dashed inter-word link line.
 *
 * @param {{x:number,y:number}} from
 * @param {{x:number,y:number}} to
 * @returns {SVGLineElement}
 */
export function createWordLink(from, to) {
  const line = document.createElementNS(SVG_NS, 'line');
  line.setAttribute('x1', from.x.toFixed(2));
  line.setAttribute('y1', from.y.toFixed(2));
  line.setAttribute('x2', to.x.toFixed(2));
  line.setAttribute('y2', to.y.toFixed(2));
  line.classList.add('c-line-word-link');
  return line;
}
