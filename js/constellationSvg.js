// Lays out each word with engine.js / alphabet.js, then draws and flies over the sky.
import { buildConstellation, localToWorld } from './engine.js';
import { createStar } from './starShape.js';

const NS = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (name, attrs = {}, parent) => {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent?.appendChild(e);
  return e;
};

function star(parent, tier, p, delay = 0) {
  // Position lives on the wrapper so the pop animation cannot overwrite it.
  const wrap = el('g', { transform: `translate(${p.x},${p.y})` }, parent);
  const s = createStar(tier, 0, 0);
  s.style.animationDelay = `${delay}ms`;
  s.classList.add('popped');
  wrap.appendChild(s);
}

function line(parent, a, b, cls, delay = null) {
  const l = el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: cls }, parent);
  if (delay !== null) {
    l.setAttribute('pathLength', 1);
    l.classList.add('draw');
    l.style.animationDelay = `${delay}ms`;
  }
  return l;
}

// Draws one letter and returns how long its animation takes.
export function drawLetter(g, seg, t = null) {
  const { drawStart: a, drawEnd: b, glyph } = seg;
  line(g, a, b, 'c-line', t);
  const after = t === null ? null : t + 250;
  for (const s of seg.extraStrokes) line(g, s.from, s.to, 'c-line-extra', after);
  for (const x of glyph.slashT ?? [])
    line(g, localToWorld(x, -0.6, seg.start, seg.end, seg.length),
            localToWorld(x + 0.04, 0.6, seg.start, seg.end, seg.length), 'c-line-slash', after);
  seg.modifierStars.forEach((m, i) => star(g, 'modifier', m, t === null ? 0 : t + 450 + i * 80));
  star(g, 'endpoint', seg.end, t === null ? 0 : t + 500 + seg.modifierStars.length * 80);
  return 600 + seg.modifierStars.length * 80;
}

export class ConstellationSvg {
  constructor(svg, content) {
    this.svg = svg;
    this.groups = [];
    this.vb = this.target = [0, 0, 1000, 700];
    this._layout(content);
    this._gestures();
    const tick = () => {
      this.vb = this.vb.map((v, i) => calm ? this.target[i] : v + (this.target[i] - v) * 0.07);
      svg.setAttribute('viewBox', this.vb.join(' '));
      requestAnimationFrame(tick);
    };
    tick();
  }

  _layout({ message, seed, memories }) {
    const seen = {};
    const items = [];
    let n = 0;
    message.split('\n').forEach(paragraph => {
      for (const raw of paragraph.split(/\s+/).filter(Boolean)) {
        const key = raw.replace(/[^A-Za-z]/g, '').toLowerCase();
        let item;
        if (!key) item = { raw, heart: true, w: 220, h: 200, minX: -110, minY: -100 };
        else {
          const { words: [word], bounds: b } = buildConstellation(key, seed + n++, 1e9);
          seen[key] = (seen[key] || 0) + 1;
          item = { raw, word, minX: b.xMin - 25, minY: b.yMin - 35, w: b.xMax - b.xMin + 80, h: b.yMax - b.yMin + 110,
            memory: memories.find(m => m.word.toLowerCase() === key && (m.nth || 1) === seen[key]) };
        }
        items.push(item);
      }
    });
    this.words = items;

    const gap = 150;
    const circumference = items.reduce((sum, it) => sum + it.w + gap, 0);
    const aspect = Math.max(0.5, Math.min(2.5, innerWidth / innerHeight));
    const ellipseFactor = Math.PI * (3 * (aspect + 1) - Math.sqrt((3 * aspect + 1) * (aspect + 3)));
    const radiusY = circumference / ellipseFactor;
    const radiusX = radiusY * aspect;
    const arcSteps = 4096;
    const arc = [{ angle: -Math.PI / 2, distance: 0 }];
    for (let i = 1; i <= arcSteps; i++) {
      const angle = -Math.PI / 2 + 2 * Math.PI * i / arcSteps;
      const previous = arc[i - 1];
      const dx = radiusX * (Math.cos(angle) - Math.cos(previous.angle));
      const dy = radiusY * (Math.sin(angle) - Math.sin(previous.angle));
      arc.push({ angle, distance: previous.distance + Math.hypot(dx, dy) });
    }
    const angleAtDistance = distance => {
      const target = distance / circumference * arc[arc.length - 1].distance;
      let low = 0, high = arc.length - 1;
      while (low + 1 < high) {
        const mid = (low + high) >> 1;
        if (arc[mid].distance < target) low = mid;
        else high = mid;
      }
      const a = arc[low], b = arc[high];
      const ratio = (target - a.distance) / (b.distance - a.distance);
      return a.angle + (b.angle - a.angle) * ratio;
    };
    let distance = 0;
    for (const it of items) {
      const angle = angleAtDistance(distance + it.w / 2);
      it.cx = Math.cos(angle) * radiusX;
      it.cy = Math.sin(angle) * radiusY;
      it.rotation = Math.atan2(radiusY * Math.cos(angle), -radiusX * Math.sin(angle)) * 180 / Math.PI;
      const rotation = it.rotation * Math.PI / 180;
      const cos = Math.abs(Math.cos(rotation)), sin = Math.abs(Math.sin(rotation));
      const boundsW = cos * it.w + sin * it.h;
      const boundsH = sin * it.w + cos * it.h;
      it.bounds = {
        xMin: it.cx - boundsW / 2,
        xMax: it.cx + boundsW / 2,
        yMin: it.cy - boundsH / 2,
        yMax: it.cy + boundsH / 2
      };
      distance += it.w + gap;
    }
  }

  clear() {
    this.svg.replaceChildren();
    this.closed = false;
    this.groups = [];
  }

  _position(i, point) {
    const it = this.words[i];
    const angle = it.rotation * Math.PI / 180;
    const x = point.x - it.minX - it.w / 2;
    const y = point.y - it.minY - it.h / 2;
    return {
      x: it.cx + x * Math.cos(angle) - y * Math.sin(angle),
      y: it.cy + x * Math.sin(angle) + y * Math.cos(angle)
    };
  }

  _transform(it) {
    return `translate(${it.cx},${it.cy}) rotate(${it.rotation}) translate(${-it.w / 2 - it.minX},${-it.h / 2 - it.minY})`;
  }

  _startPoint(it) {
    return it.heart ? { x: 0, y: 70 } : it.word.startStar;
  }

  _endPoint(it) {
    return it.heart ? { x: 0, y: 70 } : it.word.segments.at(-1).end;
  }

  // Returns the animation time in ms.
  draw(i, animate = true) {
    const it = this.words[i];
    if (i > 0) {
      const prev = this.words[i - 1];
      const from = this._position(i - 1, this._endPoint(prev));
      const to = this._position(i, this._startPoint(it));
      const connector = line(this.svg, from, to, 'c-line c-line-link', animate && !calm ? 0 : null);
      this.svg.insertBefore(connector, this.groups[i - 1]);
    }
    const g = el('g', { transform: this._transform(it) }, this.svg);
    this.groups[i] = g;
    let t = animate && !calm ? 300 : null;
    if (it.heart) {
      const pts = [[0, 70], [-75, 0], [-75, -50], [-38, -72], [0, -38], [38, -72], [75, -50], [75, 0], [0, 70]]
        .map(([x, y]) => ({ x, y }));
      pts.slice(1).forEach((p, k) => {
        line(g, pts[k], p, 'c-line-slash', t === null ? null : t + k * 180);
        star(g, 'endpoint', p, t === null ? 0 : t + k * 180 + 150);
      });
      return t === null ? 0 : 2200;
    }
    const { word } = it;
    star(g, 'wordStart', word.startStar);
    for (const seg of word.segments) {
      const d = drawLetter(g, seg, t);
      if (t !== null) t += d;
    }
    const end = word.segments.at(-1).end;
    // Punctuation: an apostrophe is a small star above, a comma or full stop one just after the word.
    const letters = [...it.raw].filter(c => /[A-Za-z]/.test(c)).length;
    let before = 0;
    for (const c of it.raw) {
      if (/[A-Za-z]/.test(c)) before++;
      else if (before < letters) { const s = word.segments[before - 1].end; star(g, 'modifier', { x: s.x, y: s.y - 44 }, t ?? 0); }
      else star(g, 'modifier', { x: end.x + 34, y: end.y + 14 }, t ?? 0);
    }
    const labelX = it.minX + (it.w - 30) / 2, labelY = it.minY + it.h - 12;
    el('text', { x: labelX, y: labelY, transform: `rotate(${-it.rotation},${labelX},${labelY})`, class: 'word-label visible' }, g).textContent = it.raw;
    if (it.memory) {
      const s = word.startStar;
      el('circle', { cx: s.x, cy: s.y, r: 62, class: 'memory-glow' }, g);
      el('circle', { cx: s.x, cy: s.y, r: 30, class: 'memory-ring visible', 'data-memory': i, tabindex: 0,
        role: 'button', 'aria-label': `Open memory: ${it.memory.title}` }, g);
    }
    return t === null ? 0 : t + 500;
  }

  closeLoop() {
    if (!this.words.length || this.closed) return;
    const last = this.words.length - 1;
    const from = this._position(last, this._endPoint(this.words[last]));
    const to = this._position(0, this._startPoint(this.words[0]));
    const connector = line(this.svg, from, to, 'c-line c-line-link', calm ? null : 0);
    this.svg.insertBefore(connector, this.groups[0]);
    this.closed = true;
  }

  _fit(x, y, w, h) {
    const ar = this.svg.clientWidth / this.svg.clientHeight;
    const W = Math.max(w, h * ar), H = W / ar;
    this.target = [x + w / 2 - W / 2, y + h / 2 - H / 2, W, H];
  }

  focus(i) {
    const it = this.words[i];
    const { xMin, xMax, yMin, yMax } = it.bounds;
    this._fit(xMin - 100, yMin - 140, xMax - xMin + 200, yMax - yMin + 280);
  }

  fitAll() {
    const xMin = Math.min(...this.words.map(w => w.bounds.xMin));
    const xMax = Math.max(...this.words.map(w => w.bounds.xMax));
    const yMin = Math.min(...this.words.map(w => w.bounds.yMin));
    const yMax = Math.max(...this.words.map(w => w.bounds.yMax));
    this._fit(xMin - 180, yMin - 180, xMax - xMin + 360, yMax - yMin + 360);
  }

  // Drag to pan, wheel or pinch to zoom, tap a bright star to open it.
  _gestures() {
    const pts = new Map();
    let moved = 0;
    const zoom = (f, cx, cy) => {
      const [x, y, w, h] = this.target;
      const px = x + cx / innerWidth * w, py = y + cy / innerHeight * h;
      this.target = [px - (px - x) * f, py - (py - y) * f, w * f, h * f];
    };
    const open = e => { const m = e?.closest?.('[data-memory]'); if (m) this.onMemory?.(+m.dataset.memory); };
    this.svg.addEventListener('pointerdown', e => {
      if (!pts.size) moved = 0;
      pts.set(e.pointerId, e);
      this.svg.setPointerCapture(e.pointerId);
    });
    this.svg.addEventListener('pointermove', e => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      const other = [...pts.values()].find(p => p.pointerId !== e.pointerId);
      const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (other) {
        const dist = p => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
        zoom(dist(prev) / (dist(e) || 1), other.clientX, other.clientY);
      } else {
        const [x, y, w, h] = this.target;
        this.target = [x - dx / innerWidth * w, y - dy / innerHeight * h, w, h];
      }
      pts.set(e.pointerId, e);
    });
    this.svg.addEventListener('pointerup', e => {
      pts.delete(e.pointerId);
      if (moved < 8) open(document.elementFromPoint(e.clientX, e.clientY));
    });
    this.svg.addEventListener('pointercancel', e => pts.delete(e.pointerId));
    this.svg.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.08 : 0.92, e.clientX, e.clientY); }, { passive: false });
    this.svg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e.target); } });
  }
}
