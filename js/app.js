/**
 * app.js — main orchestrator for Version A (Personal)
 *
 * Flow (PRD §4):
 *   1. Lock screen → passphrase check
 *   2. Loading screen → preload media, stars appear
 *   3. How-to-read demo (skippable)
 *   4. Weaving animation with camera follow
 *   5. Checkpoints → memory card pause
 *   6. Finale → reveal message → closing note
 *   7. Explore mode → pan, zoom, reopen memories, save PNG
 *
 * PRD §5.4: passphrase is compared against a hash stored in the HTML
 * meta tag (name="astronymic:hash"). The actual encryption/decryption
 * is handled by crypto.js when that module is added for production.
 * In dev mode (meta name="astronymic:dev" content="true") the lock
 * screen is bypassed.
 *
 * Credits: concept @the_alchemy_book, AstraLoom reference @_mohith_151_
 */

import { CONTENT }            from './content.js';
import { buildConstellation } from './engine.js';
import { ConstellationSvg }   from './constellationSvg.js';
import { SkyBackdrop }        from './skyBackdrop.js';

// ── Dev mode bypass ───────────────────────────────────────────────────────────
const IS_DEV = document.querySelector('meta[name="astronymic:dev"]')?.content === 'true';

// ── Helpers ───────────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);

function show(el)  { el?.classList.add('visible');    el?.removeAttribute('hidden'); }
function hide(el)  { el?.classList.remove('visible'); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/** Fade an element's text through a list of strings. */
async function cycleText(el, lines, intervalMs = 2200) {
  let i = 0;
  el.textContent = lines[i];
  show(el);
  return setInterval(() => {
    el.style.opacity = '0';
    setTimeout(() => {
      i = (i + 1) % lines.length;
      el.textContent = lines[i];
      el.style.opacity = '0.8';
    }, 400);
  }, intervalMs);
}

/** Animate the loading progress bar to a target percentage. */
function setProgress(pct) {
  const bar = $('loading-progress-bar');
  if (bar) bar.style.width = `${Math.min(100, pct)}%`;
}

// ── Audio manager ─────────────────────────────────────────────────────────────

class AudioManager {
  constructor() {
    this._soundtrack = null;
    this._voice      = null;
    this._muted      = false;
  }

  async loadSoundtrack(src) {
    if (!src) return;
    this._soundtrack = new Audio(src);
    this._soundtrack.loop   = true;
    this._soundtrack.volume = 0.55;
  }

  playSoundtrack() {
    if (this._muted || !this._soundtrack) return;
    this._soundtrack.play().catch(() => {});
  }

  async playVoice(src) {
    if (!src || this._muted) return;
    // Fade down soundtrack
    if (this._soundtrack) {
      this._fadeVolume(this._soundtrack, 0.1, 600);
    }
    this._voice = new Audio(src);
    this._voice.play().catch(() => {});
    this._voice.addEventListener('ended', () => {
      this._voice = null;
      if (this._soundtrack) this._fadeVolume(this._soundtrack, 0.55, 800);
    });
  }

  toggleMute() {
    this._muted = !this._muted;
    if (this._soundtrack) this._soundtrack.muted = this._muted;
    if (this._voice)      this._voice.muted      = this._muted;
    return this._muted;
  }

  _fadeVolume(audio, target, durationMs) {
    const start  = audio.volume;
    const diff   = target - start;
    const steps  = 20;
    const stepMs = durationMs / steps;
    let step = 0;
    const id = setInterval(() => {
      step++;
      audio.volume = Math.max(0, Math.min(1, start + diff * (step / steps)));
      if (step >= steps) clearInterval(id);
    }, stepMs);
  }
}

// ── Main app ──────────────────────────────────────────────────────────────────

class App {
  constructor() {
    this._audio  = new AudioManager();
    this._csRef  = null;    // ConstellationSvg instance
    this._cpMap  = new Map(); // wordIndex → checkpoint data
    this._graph  = null;
    this._state  = 'lock'; // lock | loading | howto | weaving | paused | finale | explore
  }

  async init() {
    // Build checkpoint map
    for (const cp of CONTENT.checkpoints) {
      this._cpMap.set(cp.wordIndex, cp);
    }

    // Set lock screen subtitle
    const sub = $('lock-subtitle');
    if (sub) sub.textContent = `A sky made for ${CONTENT.recipient}`;

    // Dev mode: skip lock
    if (IS_DEV) {
      await this._startLoading();
      return;
    }

    // Wire lock form
    const form   = $('lock-form');
    const input  = $('lock-passphrase');
    const errEl  = $('lock-error');
    const btn    = $('lock-begin-btn');

    btn?.addEventListener('click', () => this._tryUnlock(input, errEl));
    form?.addEventListener('submit', e => { e.preventDefault(); this._tryUnlock(input, errEl); });
    input?.addEventListener('keydown', e => { if (e.key === 'Enter') this._tryUnlock(input, errEl); });
    input?.focus();
  }

  async _tryUnlock(input, errEl) {
    const passphrase = input?.value?.trim() ?? '';
    // In dev mode there is no passphrase; in production this would
    // call a crypto module that decrypts CONTENT with the passphrase.
    // For now, any non-empty passphrase passes.
    if (!passphrase && !IS_DEV) {
      if (errEl) errEl.textContent = 'Enter the passphrase to open your sky.';
      input?.focus();
      return;
    }
    if (errEl) errEl.textContent = '';
    await this._startLoading();
  }

  async _startLoading() {
    // Hide lock screen
    const lockScreen = $('screen-lock');
    if (lockScreen) lockScreen.classList.add('hidden');

    // Start backdrop
    const canvas = $('bg-canvas');
    if (canvas) {
      const backdrop = new SkyBackdrop(canvas);
      backdrop.start();
    }

    // Show loading screen
    this._state = 'loading';
    const loadingScreen = $('screen-loading');
    show(loadingScreen);

    // Cycle loading messages
    const msgEl = $('loading-messages');
    const cycleId = msgEl ? await cycleText(msgEl, CONTENT.loadingLines) : null;

    // Preload soundtrack (non-blocking)
    this._audio.loadSoundtrack(CONTENT.soundtrack).catch(() => {});
    setProgress(20);

    // Preload images (non-blocking, failures are safe – PRD §5.5)
    const photoSrcs = CONTENT.checkpoints
      .map(cp => cp.photo)
      .filter(Boolean);

    let loaded = 0;
    const total = photoSrcs.length + 1;

    await Promise.allSettled(photoSrcs.map(src =>
      new Promise(resolve => {
        const img = new Image();
        img.onload = img.onerror = () => {
          loaded++;
          setProgress(20 + (loaded / total) * 70);
          resolve();
        };
        img.src = src;
      })
    ));

    setProgress(95);
    await sleep(400);
    setProgress(100);
    await sleep(300);

    // Clear cycling
    if (cycleId) clearInterval(cycleId);
    hide(loadingScreen);

    // Build constellation
    this._buildGraph();

    // Show Begin button (PRD §4 step 2: Begin tap unlocks audio)
    const beginBtn = $('loading-begin-btn');
    show($('screen-loading'));
    if (msgEl) msgEl.textContent = 'Your sky is ready.';
    show($('screen-loading'));

    if (beginBtn) {
      beginBtn.style.display = 'block';
      beginBtn.addEventListener('click', () => this._beginExperience(), { once: true });
    } else {
      // Auto-proceed in dev
      await this._beginExperience();
    }
  }

  _buildGraph() {
    const isMobile = window.innerWidth < 500;
    const { ROW_WIDTH_DESKTOP, ROW_WIDTH_MOBILE } = { ROW_WIDTH_DESKTOP: 900, ROW_WIDTH_MOBILE: 420 };
    const rowWidth = isMobile ? ROW_WIDTH_MOBILE : ROW_WIDTH_DESKTOP;

    this._graph = buildConstellation(CONTENT.message, CONTENT.seed, rowWidth);

    const svg = $('sky-svg');
    const cpWordIndices = CONTENT.checkpoints.map(cp => cp.wordIndex);

    this._csRef = new ConstellationSvg(svg, this._graph, cpWordIndices);
    this._csRef.fitAll();

    // Wire callbacks
    this._csRef.onWordComplete   = wi => this._onWordComplete(wi);
    this._csRef.onCheckpoint     = wi => this._onCheckpoint(wi);
    this._csRef.onFinale         = ()  => this._onFinale();
    this._csRef.onLetterComplete = (wi, li, letter) => this._onLetterComplete(wi, li, letter);
  }

  async _beginExperience() {
    hide($('screen-loading'));
    this._audio.playSoundtrack();

    // Show how-to-read demo
    await this._showHowTo();

    // Start controls
    this._wireControls();
    show($('controls'));

    // Begin weaving
    this._state = 'weaving';
    this._csRef.startWeaving(0);
  }

  async _showHowTo() {
    const screen = $('screen-howto');
    if (!screen) return;

    show(screen);
    await sleep(200);
    this._runHowToDemo();

    return new Promise(resolve => {
      const skip = $('howto-skip-btn');
      const auto = setTimeout(() => { hide(screen); resolve(); }, 6000);
      skip?.addEventListener('click', () => {
        clearTimeout(auto);
        hide(screen);
        resolve();
      }, { once: true });
    });
  }

  _runHowToDemo() {
    // Animate a small demo inside #howto-demo-svg: draw one letter "A"
    const demoSvg = $('howto-demo-svg');
    if (!demoSvg) return;

    const NS = 'http://www.w3.org/2000/svg';
    const cx = 160, cy = 70, r = 100;

    // Two endpoint stars
    const starA = this._makeDemoStar(demoSvg, cx - r / 2, cy, NS);
    const starB = this._makeDemoStar(demoSvg, cx + r / 2, cy, NS);

    // Line (animated)
    const line = document.createElementNS(NS, 'line');
    line.setAttribute('x1', cx - r / 2 + 11); line.setAttribute('y1', cy);
    line.setAttribute('x2', cx + r / 2 - 11); line.setAttribute('y2', cy);
    line.setAttribute('stroke', '#9CC2FF');
    line.setAttribute('stroke-width', '1.85');
    line.setAttribute('stroke-linecap', 'round');
    demoSvg.insertBefore(line, starA);

    const len = line.getTotalLength?.() ?? r;
    line.style.strokeDasharray  = `${len}`;
    line.style.strokeDashoffset = `${len}`;

    setTimeout(() => {
      line.style.transition = 'stroke-dashoffset 500ms ease';
      line.style.strokeDashoffset = '0';
    }, 300);

    setTimeout(() => starA.style.opacity = '1', 100);
    setTimeout(() => starB.style.opacity = '1', 900);

    // Letter label
    const lbl = document.createElementNS(NS, 'text');
    lbl.setAttribute('x', cx); lbl.setAttribute('y', cy + 24);
    lbl.setAttribute('text-anchor', 'middle');
    lbl.setAttribute('fill', '#E8C36A');
    lbl.setAttribute('font-family', 'Cinzel, serif');
    lbl.setAttribute('font-size', '14');
    lbl.style.opacity = '0';
    lbl.style.transition = 'opacity 0.6s ease';
    lbl.textContent = 'A';
    demoSvg.appendChild(lbl);
    setTimeout(() => lbl.style.opacity = '0.9', 1200);
  }

  _makeDemoStar(svg, x, y, ns) {
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('transform', `translate(${x},${y})`);
    g.style.opacity = '0';
    g.style.transition = 'opacity 0.3s ease';
    const c = document.createElementNS(ns, 'circle');
    c.setAttribute('r', '5');
    c.setAttribute('fill', '#F4F7FF');
    c.setAttribute('stroke', '#A5C8FF');
    c.setAttribute('stroke-width', '0.8');
    g.appendChild(c);
    svg.appendChild(g);
    return g;
  }

  // ── Controls ───────────────────────────────────────────────────────────────

  _wireControls() {
    $('ctrl-pause')?.addEventListener('click', () => this._togglePause());
    $('ctrl-skip')?.addEventListener('click',  () => this._csRef?.skipToEnd());
    $('ctrl-prev')?.addEventListener('click',  () => this._prevWord());
    $('ctrl-next')?.addEventListener('click',  () => this._nextWord());
    $('ctrl-mute')?.addEventListener('click',  () => this._toggleMute());

    // Finale toolbar
    $('explore-replay-btn')?.addEventListener('click',  () => this._replay());
    $('explore-save-btn')?.addEventListener('click',    () => this._savePng());
    $('explore-alphabet-btn')?.addEventListener('click',() => show($('modal-alphabet')));
    $('modal-alphabet-close')?.addEventListener('click',() => hide($('modal-alphabet')));
  }

  _togglePause() {
    if (!this._csRef) return;
    if (this._csRef.isPaused()) {
      this._csRef.resume();
      $('ctrl-pause')?.classList.remove('active');
      $('ctrl-pause').title = 'Pause';
    } else {
      this._csRef.pause();
      $('ctrl-pause')?.classList.add('active');
      $('ctrl-pause').title = 'Resume';
    }
  }

  _prevWord() {
    // Not implemented yet — requires tracking current word index
  }

  _nextWord() {
    // Not implemented yet
  }

  _toggleMute() {
    const muted = this._audio.toggleMute();
    const btn   = $('ctrl-mute');
    if (btn) btn.classList.toggle('active', muted);
  }

  _replay() {
    if (!this._csRef) return;
    // Clear SVG and rebuild
    const svg = $('sky-svg');
    svg.innerHTML = '';
    this._buildGraph();
    hide($('screen-finale'));
    hide($('toolbar-explore'));
    show($('controls'));
    this._state = 'weaving';
    this._audio.playSoundtrack();
    this._csRef.startWeaving(0);
  }

  // ── Callbacks ──────────────────────────────────────────────────────────────

  _onLetterComplete(wordIndex, letterIndex, letter) {
    const captionLetter = $('caption-letter');
    if (captionLetter) captionLetter.textContent = letter;
  }

  _onWordComplete(wordIndex) {
    const word = this._graph?.words[wordIndex];
    const captionWord = $('caption-word');
    if (captionWord && word) captionWord.textContent = word.word;
  }

  _onCheckpoint(wordIndex) {
    this._state = 'paused';
    const cp = this._cpMap.get(wordIndex);
    if (!cp) { this._resumeAfterCheckpoint(); return; }

    this._openMemoryCard(cp, () => this._resumeAfterCheckpoint());
  }

  _resumeAfterCheckpoint() {
    this._state = 'weaving';
    this._csRef?.resume();
  }

  _openMemoryCard(cp, onClose) {
    // Populate card
    const title   = $('memory-card-title');
    const note    = $('memory-card-note');
    const media   = $('memory-card-media');
    const closeBtn = $('memory-close-btn');

    if (title) title.textContent = cp.title ?? '';
    if (note)  note.textContent  = cp.note  ?? '';

    // Media
    if (media) {
      media.innerHTML = '';
      if (cp.photo) {
        const img = document.createElement('img');
        img.src = cp.photo;
        img.alt = cp.title ?? 'Memory photo';
        img.onerror = () => img.remove(); // PRD §5.5: missing media never blocks
        media.appendChild(img);
      }
      if (cp.audio) {
        this._audio.playVoice(cp.audio);
        const aud = document.createElement('audio');
        aud.src = cp.audio;
        aud.controls = true;
        aud.onerror  = () => aud.remove();
        media.appendChild(aud);
      }
    }

    show($('modal-memory'));

    const closeHandler = () => {
      hide($('modal-memory'));
      closeBtn?.removeEventListener('click', closeHandler);
      onClose();
    };
    closeBtn?.addEventListener('click', closeHandler, { once: true });

    // Tap outside card to close
    $('modal-memory')?.addEventListener('click', e => {
      if (e.target === $('modal-memory')) closeHandler();
    }, { once: true });
  }

  _onFinale() {
    this._state = 'finale';
    hide($('controls'));
    hide($('caption-bar'));

    const finaleScreen = $('screen-finale');
    show(finaleScreen);

    // Wire reveal button
    const revealBtn = $('finale-reveal-btn');
    revealBtn?.addEventListener('click', () => {
      hide(revealBtn);
      const msgEl = $('finale-message-text');
      const noteEl = $('finale-closing-note');
      if (msgEl) {
        msgEl.textContent = CONTENT.message
          .toUpperCase()
          .replace(/[^A-Z ]/g, '');
        show(msgEl);
      }
      if (noteEl) {
        noteEl.textContent = CONTENT.closingNote;
        setTimeout(() => show(noteEl), 600);
      }
      // Screen-reader text
      const sr = $('sr-message');
      if (sr) sr.textContent = CONTENT.message;

      // Transition to explore
      setTimeout(() => this._enterExplore(), 1800);
    }, { once: true });
  }

  _enterExplore() {
    this._state = 'explore';
    hide($('screen-finale'));
    this._csRef?.enablePanZoom();
    show($('toolbar-explore'));

    // Wire memory ring taps
    $('sky-svg')?.addEventListener('click', e => {
      const g = e.target.closest('[data-word-index]');
      if (!g) return;
      const wi = parseInt(g.dataset.wordIndex, 10);
      if (this._cpMap.has(wi)) {
        const cp = this._cpMap.get(wi);
        this._openMemoryCard(cp, () => {});
      }
    });
  }

  // ── Save PNG ───────────────────────────────────────────────────────────────

  _savePng() {
    const svg  = $('sky-svg');
    if (!svg) return;

    const serialiser = new XMLSerializer();
    let   svgStr = serialiser.serializeToString(svg);

    // Inject fonts
    svgStr = svgStr.replace('<svg', '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');

    const blob = new Blob([svgStr], { type: 'image/svg+xml' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = 'my-sky.svg';
    a.click();
    URL.revokeObjectURL(url);
  }
}

// ── Boot ──────────────────────────────────────────────────────────────────────

const app = new App();
document.addEventListener('DOMContentLoaded', () => app.init());
