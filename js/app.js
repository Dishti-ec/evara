import { CONTENT } from './content.js';
import { ConstellationSvg, drawLetter } from './constellationSvg.js';
import { buildConstellation } from './engine.js';
import { ALPHABET } from './alphabet.js';
import { SkyBackdrop } from './skyBackdrop.js';

const $ = id => document.getElementById(id);
const toggle = (id, on) => $(id).classList.toggle('visible', on);

new SkyBackdrop($('bg-canvas')).start();
const sky = new ConstellationSvg($('sky-svg'), CONTENT);
const music = CONTENT.soundtrack ? new Audio(CONTENT.soundtrack) : null;
if (music) music.loop = true; else $('ctrl-mute').hidden = true;

let index = 0, timer, paused = false, finished = false, held = false;

function weave(i) {
  clearTimeout(timer);
  if (i >= sky.words.length) return finish();
  index = i;
  const ms = sky.draw(i);
  sky.focus(i);
  const { memory, raw } = sky.words[i];
  $('caption-word').textContent = raw;
  timer = setTimeout(() => memory ? openMemory(memory) : weave(i + 1), ms + 600);
}

// Redraw everything before word i, then carry on from there.
function goTo(i) {
  clearTimeout(timer);
  i = Math.max(0, i);
  finished = false; paused = false;
  $('ctrl-pause').classList.remove('active');
  toggle('screen-finale', false); toggle('toolbar-explore', false);
  toggle('controls', true); $('caption-bar').hidden = false;
  sky.clear();
  for (let k = 0; k < Math.min(i, sky.words.length); k++) sky.draw(k, false);
  weave(i);
}

function finish() {
  clearTimeout(timer);
  finished = true;
  toggle('controls', false); $('caption-bar').hidden = true;
  sky.closeLoop();
  sky.fitAll();
  timer = setTimeout(() => toggle('screen-finale', true), 1500);
}

function openMemory(m) {
  clearTimeout(timer);
  held = true;
  $('memory-card-title').textContent = m.title;
  $('memory-card-note').textContent = m.note;
  const media = document.createElement(m.type === 'video' ? 'video' : 'img');
  if (m.type === 'video') { media.controls = true; media.playsInline = true; } else media.alt = m.title;
  media.onerror = () => {
    const fallback = document.createElement('p');
    fallback.textContent = `Memory media not found: ${m.src}`;
    fallback.className = 'memory-missing';
    media.replaceWith(fallback);
  };
  media.src = m.src;
  $('memory-card-media').replaceChildren(media);
  toggle('modal-memory', true);
  $('memory-close-btn').focus();
}

function closeMemory() {
  $('memory-card-media').replaceChildren();
  toggle('modal-memory', false);
  held = false;
  if (!finished && !paused) weave(index + 1);
}

function saveSky() {
  const copy = $('sky-svg').cloneNode(true);
  const [x, y, w, h] = copy.getAttribute('viewBox').split(' ').map(Number);
  const style = document.createElementNS(copy.namespaceURI, 'style');
  style.textContent = '.c-line,.c-line-extra{stroke:#9CC2FF;stroke-width:2.4}.c-line-slash{stroke:#FDE68A;stroke-width:2.4}' +
    '.word-label{fill:#E8C36A;font:30px Georgia,serif;text-anchor:middle}.halo-word{fill:#FFC85040}.halo-end{fill:#64A0FF33}' +
    '.memory-ring{fill:none;stroke:#FFD97D;stroke-width:2}.memory-glow{fill:#FFD97D22}';
  const bg = document.createElementNS(copy.namespaceURI, 'rect');
  Object.entries({ x, y, width: w, height: h, fill: '#050816' }).forEach(a => bg.setAttribute(...a));
  copy.prepend(style, bg);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  a.download = 'evara-sky.svg';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Alphabet key, drawn with the same code as the sky.
for (const letter in ALPHABET) {
  const { words: [word] } = buildConstellation(letter, 1, 1e9);
  const seg = word.segments[0];
  const cell = document.createElement('div');
  cell.className = 'alpha-cell';
  cell.innerHTML = `<span class="alpha-cell-letter">${letter}</span><svg viewBox="${(seg.start.x + seg.end.x) / 2 - 80} ${(seg.start.y + seg.end.y) / 2 - 65} 160 130" aria-hidden="true"></svg>`;
  drawLetter(cell.querySelector('svg'), seg);
  $('alphabet-grid').append(cell);
}

$('lock-begin-btn').onclick = () => {
  $('screen-lock').classList.add('hidden');
  $('screen-lock').inert = true;
  music?.play().catch(() => {});
  goTo(0);
};
$('ctrl-pause').onclick = e => {
  paused = !paused;
  e.currentTarget.classList.toggle('active', paused);
  e.currentTarget.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
  if (paused) clearTimeout(timer);
  else if (!held) goTo(index);
};
$('ctrl-prev').onclick = () => goTo(index - 1);
$('ctrl-next').onclick = () => goTo(index + 1);
$('ctrl-skip').onclick = () => goTo(sky.words.length);
$('ctrl-mute').onclick = e => { music.muted = !music.muted; e.currentTarget.classList.toggle('active', music.muted); };
$('memory-close-btn').onclick = closeMemory;
$('modal-memory').onclick = e => { if (e.target.id === 'modal-memory') closeMemory(); };
sky.onMemory = i => { if (finished) openMemory(sky.words[i].memory); };
$('finale-message-text').textContent = CONTENT.message;
$('finale-reveal-btn').onclick = () => { toggle('screen-finale', false); toggle('toolbar-explore', true); };
$('explore-replay-btn').onclick = () => goTo(0);
$('explore-save-btn').onclick = saveSky;
$('explore-read-btn').onclick = () => toggle('screen-finale', true);
$('explore-alphabet-btn').onclick = () => toggle('modal-alphabet', true);
$('modal-alphabet-close').onclick = () => toggle('modal-alphabet', false);
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (held) closeMemory();
  toggle('modal-alphabet', false);
});
addEventListener('resize', () => finished ? sky.fitAll() : sky.words[index] && sky.focus(index));
