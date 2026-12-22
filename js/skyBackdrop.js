/**
 * skyBackdrop.js — animated canvas backdrop
 *
 * Renders onto a <canvas> element:
 *   • Sky gradient: #040611 → #080D21 → #050816  (PRD §3.6)
 *   • 2 nebula blobs (indigo + teal)
 *   • 3 faint rings
 *   • 110 seeded background stars with 4.6 s twinkle loop  (PRD §3.6)
 *
 * Credits: concept @the_alchemy_book, AstraLoom reference @_mohith_151_
 */

// ── Seeded PRNG (same mulberry32 as engine, seed fixed for backdrop) ─────────

function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s += 0x6D2B79F5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fixed seed so the backdrop is always identical
const BACKDROP_SEED = 42;
const STAR_COUNT    = 110;
const TWINKLE_MS    = 4600; // PRD §3.6

// ── Star data ────────────────────────────────────────────────────────────────

function generateStars(count) {
  const rng = mulberry32(BACKDROP_SEED);
  return Array.from({ length: count }, () => ({
    xFrac:  rng(),             // 0–1 fraction of canvas width
    yFrac:  rng(),             // 0–1 fraction of canvas height
    radius: rng() * 1.3 + 0.3, // 0.3–1.6
    phase:  rng() * Math.PI * 2,
    speed:  rng() * 0.4 + 0.8  // twinkle speed multiplier
  }));
}

// ── Main class ───────────────────────────────────────────────────────────────

export class SkyBackdrop {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx    = canvas.getContext('2d');
    this.stars  = generateStars(STAR_COUNT);
    this._raf   = null;
    this._resizeObserver = null;
  }

  /** Start rendering. Call once after attaching to DOM. */
  start() {
    this._fit();
    this._resizeObserver = new ResizeObserver(() => this._fit());
    this._resizeObserver.observe(document.documentElement);
    this._loop(0);
  }

  /** Stop rendering and clean up. */
  stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._resizeObserver) this._resizeObserver.disconnect();
  }

  _fit() {
    const dpr = window.devicePixelRatio || 1;
    const w   = window.innerWidth;
    const h   = window.innerHeight;
    this.canvas.width  = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width  = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.scale(dpr, dpr);
    this._w = w;
    this._h = h;
  }

  _loop(ts) {
    this._draw(ts);
    this._raf = requestAnimationFrame(t => this._loop(t));
  }

  _draw(ts) {
    const { ctx, _w: w, _h: h } = this;
    ctx.clearRect(0, 0, w, h);

    // ── Background gradient ──────────────────────────────────────────────────
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0,   '#050816');
    grad.addColorStop(0.5, '#080D21');
    grad.addColorStop(1,   '#040611');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // ── Nebula blobs ─────────────────────────────────────────────────────────
    this._drawNebula(ctx, w * 0.25, h * 0.35, w * 0.38, '#5B3FC4', 0.09);  // indigo
    this._drawNebula(ctx, w * 0.72, h * 0.60, w * 0.30, '#1E6B6B', 0.07);  // teal

    // ── Faint rings ───────────────────────────────────────────────────────────
    this._drawRing(ctx, w * 0.5,  h * 0.5,  Math.min(w, h) * 0.46, 0.028);
    this._drawRing(ctx, w * 0.28, h * 0.42, Math.min(w, h) * 0.26, 0.022);
    this._drawRing(ctx, w * 0.70, h * 0.65, Math.min(w, h) * 0.18, 0.018);

    // ── Twinkling stars ───────────────────────────────────────────────────────
    const t = ts / TWINKLE_MS;
    for (const star of this.stars) {
      const alpha = 0.18 + 0.52 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * star.speed + star.phase));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#F3ECD8';
      ctx.beginPath();
      ctx.arc(star.xFrac * w, star.yFrac * h, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawNebula(ctx, cx, cy, r, colour, opacity) {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0,   colour + Math.round(opacity * 255 * 1.4).toString(16).padStart(2, '0'));
    grad.addColorStop(0.5, colour + Math.round(opacity * 255 * 0.7).toString(16).padStart(2, '0'));
    grad.addColorStop(1,   colour + '00');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.6, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawRing(ctx, cx, cy, r, opacity) {
    ctx.strokeStyle = `rgba(100, 130, 220, ${opacity})`;
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}
