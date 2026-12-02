// ==UserScript==
// @name         GeoGuessr Puzzle Reveal (NMPZ)
// @namespace    geoguessr-puzzle-reveal
// @version      1.3.0
// @description  Hides the round image and rebuilds it piece by piece as a jigsaw puzzle. Made for NMPZ.
// @match        https://www.geoguessr.com/*
// @run-at       document-start
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/HussainMirZ/GeoGuessr-Puzzle-Reveal/main/geoguessr-puzzle-reveal.user.js
// @updateURL    https://raw.githubusercontent.com/HussainMirZ/GeoGuessr-Puzzle-Reveal/main/geoguessr-puzzle-reveal.user.js
// ==/UserScript==

(function () {
  'use strict';

  // ───────────────────────────── SETTINGS ─────────────────────────────
  const CONFIG = {
    COLS: 6,                    // puzzle columns
    ROWS: 4,                    // puzzle rows  (6 x 4 = 24 pieces)
    REVEAL_SECONDS: 60,         // time from the first piece to the last piece
    START_DELAY_SECONDS: 2,     // wait after the puzzle appears before the first piece snaps in
    ORDER: 'random',            // order pieces go in: 'random', 'edges-first' (like a real jigsaw),
                                // 'outside-in' (centre last) or 'inside-out' (edges last)

    LOOSE_PIECES: 'float',      // 'float'  = unplaced pieces drift around scrambled on screen
                                // 'hidden' = only placed pieces are visible (harder)
    LOOSE_SCALE: 0.55,          // size of the drifting pieces (1 = full size)
    LOOSE_SPEED: 45,            // drift speed in px/second
    LOOSE_ROTATION: true,       // drifting pieces spin a bit

    FADE_TO_LIVE_WHEN_DONE: false, // when complete, fade out the puzzle and show the real view
    SHOW_HUD: true,             // the "12 / 24" counter + progress bar
    SHOW_KEY_HINTS: true,       // small hotkey list in the bottom-left corner (press K to hide/show)
    SHOW_TIMER: true,           // time since the puzzle appeared, in the counter
    SOUND: true,                // snap and finish sounds (press M to mute)
    SOUND_VOLUME: 0.5,          // 0 to 1
    BACKGROUND: '#0d0f14',
    Z_INDEX: 5,
    DEBUG: true,                // log what the script is doing to the browser console (F12)

    KEYS: {
      pause: 'p',      // pause / resume placing pieces
      revealAll: 'r',  // finish the puzzle right now
      toggle: 'h',     // hide/show the puzzle (peek at the real image)
      restart: 'n',    // re-capture the current view and start a fresh puzzle
      faster: ']',
      slower: '[',
      hints: 'k',      // hide/show the hotkey list in the corner
      mute: 'm',       // sound on/off
    },
  };
  // ────────────────────────────────────────────────────────────────────

  // 1) Make WebGL canvases keep their last frame so we can copy the Street View image.
  const webglCanvases = new WeakSet();
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    if (typeof type === 'string' && /webgl/i.test(type)) {
      attrs = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
      webglCanvases.add(this);
    }
    return origGetContext.call(this, type, attrs);
  };

  // ───────────────────────────── helpers ─────────────────────────────
  const log = (...a) => CONFIG.DEBUG && console.log('%c[Puzzle Reveal]', 'color:#7cf;font-weight:bold', ...a);
  const rand = (a, b) => a + Math.random() * (b - a);
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  let styleInjected = false;
  function injectStyle() {
    if (styleInjected || !document.head) return;
    styleInjected = true;
    const s = document.createElement('style');
    s.textContent = `
#gpr-overlay{position:absolute;overflow:hidden;z-index:${CONFIG.Z_INDEX};pointer-events:none;
  background:${CONFIG.BACKGROUND};
  background-image:radial-gradient(ellipse at 50% 45%,rgba(255,255,255,.07),transparent 65%);
  font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;transition:opacity .8s}
#gpr-overlay canvas{position:absolute;display:block}
#gpr-overlay .gpr-ghost{left:0;top:0;z-index:1}
#gpr-overlay .gpr-piece{z-index:3;will-change:transform;filter:drop-shadow(0 8px 10px rgba(0,0,0,.55))}
#gpr-overlay .gpr-piece.gpr-placed{z-index:2;filter:none}
#gpr-overlay .gpr-piece.gpr-pop{animation:gpr-pop .55s ease-out}
@keyframes gpr-pop{0%{filter:brightness(1.7) drop-shadow(0 0 14px rgba(255,255,255,.9))}
  100%{filter:brightness(1) drop-shadow(0 0 0 rgba(255,255,255,0))}}
#gpr-overlay .gpr-final{left:0;top:0;z-index:4;opacity:0;transition:opacity 1s}
#gpr-overlay .gpr-loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
  color:rgba(255,255,255,.75);font-size:22px;font-weight:700;letter-spacing:.12em;z-index:7;
  animation:gpr-pulse 1.2s ease-in-out infinite}
@keyframes gpr-pulse{50%{opacity:.35}}
#gpr-overlay .gpr-hud{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);z-index:6;
  display:flex;align-items:center;gap:12px;padding:8px 16px;border-radius:999px;
  background:rgba(0,0,0,.55);color:#fff;font-weight:700;font-size:15px;backdrop-filter:blur(4px)}
#gpr-overlay .gpr-bar{width:160px;height:6px;border-radius:3px;background:rgba(255,255,255,.2);overflow:hidden}
#gpr-overlay .gpr-bar>i{display:block;height:100%;width:0;background:#7cf;transition:width .4s}
#gpr-overlay .gpr-tag{font-size:12px;opacity:.8;letter-spacing:.08em}
#gpr-overlay .gpr-tag:empty{display:none}
#gpr-overlay .gpr-time{font-variant-numeric:tabular-nums;opacity:.85;font-weight:600}
#gpr-overlay .gpr-shine{position:absolute;inset:0;z-index:5;pointer-events:none;
  background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.45) 50%,transparent 65%);
  transform:translateX(-110%);animation:gpr-shine 1.1s ease-in-out forwards}
@keyframes gpr-shine{to{transform:translateX(110%)}}
#gpr-overlay .gpr-hud.gpr-solved{animation:gpr-solved .6s ease-out}
@keyframes gpr-solved{40%{transform:translateX(-50%) scale(1.12)}}
#gpr-overlay.gpr-peek{background:transparent}
#gpr-overlay.gpr-peek>:not(.gpr-keys){visibility:hidden}
#gpr-overlay .gpr-keys{position:absolute;left:10px;bottom:10px;z-index:8;padding:6px 9px;border-radius:7px;
  background:rgba(0,0,0,.5);color:rgba(255,255,255,.85);font-size:11px;line-height:1.55;opacity:.8}
#gpr-overlay .gpr-keys.gpr-off{display:none}
#gpr-overlay .gpr-keys .gpr-k{display:inline-block;width:48px;white-space:nowrap}
#gpr-overlay .gpr-keys kbd{display:inline-block;min-width:15px;margin-right:3px;padding:0 3px;border-radius:3px;
  background:rgba(255,255,255,.18);color:#fff;font:700 10px/15px ui-monospace,Menlo,Consolas,monospace;text-align:center}
#gpr-overlay .gpr-keys .gpr-on{color:#7cf}
`;
    document.head.appendChild(s);
  }

  // Jigsaw edge: from (x0,y0) to (x1,y1). sign = +1 bump outward, -1 inward, 0 flat.
  // Shape is symmetric, so the neighbouring piece (reverse direction, opposite sign) matches exactly.
  const TAB = [
    [0.34, 0],
    [0.40, 0, 0.42, 0.06, 0.38, 0.12],
    [0.33, 0.20, 0.38, 0.28, 0.50, 0.28],
    [0.62, 0.28, 0.67, 0.20, 0.62, 0.12],
    [0.58, 0.06, 0.60, 0, 0.66, 0],
  ];
  function edge(p, x0, y0, x1, y1, sign, amp) {
    if (!sign) { p.lineTo(x1, y1); return; }
    const L = Math.hypot(x1 - x0, y1 - y0);
    const dx = (x1 - x0) / L, dy = (y1 - y0) / L;
    const nx = dy, ny = -dx; // outward normal for clockwise traversal (screen coords)
    const m = (u, v) => [x0 + dx * u * L + nx * v * amp * sign, y0 + dy * u * L + ny * v * amp * sign];
    p.lineTo(...m(TAB[0][0], TAB[0][1]));
    for (let k = 1; k < TAB.length; k++) {
      const t = TAB[k];
      p.bezierCurveTo(...m(t[0], t[1]), ...m(t[2], t[3]), ...m(t[4], t[5]));
    }
    p.lineTo(x1, y1);
  }
  function piecePath(w, h, pad, s) {
    const amp = Math.min(w, h);
    const p = new Path2D();
    p.moveTo(pad, pad);
    edge(p, pad, pad, pad + w, pad, s.top, amp);
    edge(p, pad + w, pad, pad + w, pad + h, s.right, amp);
    edge(p, pad + w, pad + h, pad, pad + h, s.bottom, amp);
    edge(p, pad, pad + h, pad, pad, s.left, amp);
    p.closePath();
    return p;
  }

  // Small greyscale fingerprint of a canvas, used to tell when the image has loaded
  // and when it has changed (a new round).
  const PROBE = 32;
  // Shrink on the GPU first, then copy only the tiny result to the CPU. Reading the
  // full-size Street View frame back every half second would stall the GPU.
  const shrink = document.createElement('canvas');
  shrink.width = shrink.height = PROBE;
  const shrinkCtx = shrink.getContext('2d');
  const probe = document.createElement('canvas');
  probe.width = probe.height = PROBE;
  const probeCtx = probe.getContext('2d', { willReadFrequently: true });
  function signature(canvas) {
    try {
      shrinkCtx.clearRect(0, 0, PROBE, PROBE);
      shrinkCtx.drawImage(canvas, 0, 0, PROBE, PROBE);
      probeCtx.clearRect(0, 0, PROBE, PROBE);
      probeCtx.drawImage(shrink, 0, 0);
      const d = probeCtx.getImageData(0, 0, PROBE, PROBE).data;
      const lum = new Uint8Array(PROBE * PROBE);
      for (let i = 0; i < lum.length; i++) lum[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
      return lum;
    } catch (e) {
      return 'tainted';
    }
  }
  function isBlank(sig) {
    let sum = 0, sum2 = 0;
    for (const l of sig) { sum += l; sum2 += l * l; }
    const mean = sum / sig.length;
    return sum2 / sig.length - mean * mean < 25;
  }
  // Fraction (0–1) of the image that looks different. A static NMPZ view stays near 0;
  // a new location changes a big part of the picture even if the overall colours are similar.
  function sigDiff(a, b) {
    if (!a || !b || typeof a === 'string' || typeof b === 'string') return 1;
    let changed = 0;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 24) changed++;
    return changed / a.length;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ───────────────────────────── sound ─────────────────────────────
  // All sounds are generated in the browser, so there are no audio files to load.
  const Sound = {
    ctx: null, master: null, muted: !CONFIG.SOUND,
    audio() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = CONFIG.SOUND_VOLUME;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    tone(freq, start, dur, type = 'sine', vol = 0.3, endFreq) {
      const a = this.audio(); if (!a) return;
      const t = a.currentTime + start;
      const o = a.createOscillator(), g = a.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise(start, dur, vol, f0, f1) {
      const a = this.audio(); if (!a) return;
      const t = a.currentTime + start;
      const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = a.createBufferSource(), bp = a.createBiquadFilter(), g = a.createGain();
      src.buffer = buf;
      bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(f0, t);
      bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp).connect(g).connect(this.master);
      src.start(t); src.stop(t + dur);
    },
    scatter() { this.noise(0, 0.55, 0.35, 300, 2200); },
    snap(quiet) {
      const v = quiet ? 0.5 : 1;
      this.tone(rand(1500, 1900), 0, 0.045, 'triangle', 0.22 * v, 500);
      this.tone(150, 0, 0.09, 'sine', 0.35 * v, 60);
    },
    solved() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, i * 0.09, 0.6, 'triangle', 0.18));
    },
  };
  // Browsers only allow sound after the user has interacted with the page.
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => Sound.ctx && Sound.ctx.state === 'suspended' && Sound.ctx.resume(), true));

  // ───────────────────────────── piece order ─────────────────────────────
  function makeOrder() {
    const { COLS, ROWS, ORDER } = CONFIG;
    const ring = (i) => {
      const r = Math.floor(i / COLS), c = i % COLS;
      return Math.min(r, c, ROWS - 1 - r, COLS - 1 - c);
    };
    const all = [...Array(COLS * ROWS).keys()];
    const groups = new Map();
    for (const i of all) {
      let g = 0;
      if (ORDER === 'edges-first') g = ring(i) === 0 ? 0 : 1;
      else if (ORDER === 'outside-in') g = ring(i);
      else if (ORDER === 'inside-out') g = -ring(i);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(i);
    }
    return [...groups.keys()].sort((a, b) => a - b).flatMap((g) => shuffle(groups.get(g)));
  }

  // ───────────────────────────── key hints ─────────────────────────────
  let hintsVisible = CONFIG.SHOW_KEY_HINTS;
  function makeKeyHints() {
    const K = CONFIG.KEYS;
    const rows = [
      [K.pause, 'Pause / resume', 'pause'],
      [K.revealAll, 'Reveal all'],
      [K.toggle, 'Peek at real view', 'peek'],
      [K.restart, 'New snapshot'],
      [`${K.slower} ${K.faster}`, 'Slower / faster'],
      [K.mute, 'Sound on / off', 'mute'],
      [K.hints, 'Hide this list'],
    ];
    const box = document.createElement('div');
    box.className = 'gpr-keys' + (hintsVisible ? '' : ' gpr-off');
    for (const [key, label, flag] of rows) {
      const row = document.createElement('div');
      if (flag) row.dataset.flag = flag;
      const keyCol = document.createElement('span');
      keyCol.className = 'gpr-k';
      for (const part of String(key).split(' ')) {
        const kbd = document.createElement('kbd');
        kbd.textContent = part.toUpperCase();
        keyCol.appendChild(kbd);
      }
      row.appendChild(keyCol);
      row.appendChild(document.createTextNode(label));
      box.appendChild(row);
    }
    return box;
  }

  // ───────────────────────────── the puzzle ─────────────────────────────
  let lastRoundSig = null;

  class Puzzle {
    constructor(canvas) {
      injectStyle();
      this.canvas = canvas;
      this.alive = true;
      this.paused = false;
      this.speed = 1;
      this.elapsed = 0;
      this.placedCount = 0;
      this.done = false;

      const gm = canvas.closest('.gm-style');
      this.host = (gm && gm.parentElement) || canvas.parentElement;
      if (getComputedStyle(this.host).position === 'static') this.host.style.position = 'relative';

      this.el = document.createElement('div');
      this.el.id = 'gpr-overlay';
      this.loading = document.createElement('div');
      this.loading.className = 'gpr-loading';
      this.loading.textContent = 'SHUFFLING…';
      this.el.appendChild(this.loading);
      this.keys = makeKeyHints();
      this.el.appendChild(this.keys);
      this.host.appendChild(this.el);
      this.fit();

      // Rebuild the pieces when the panorama changes size (debounced so dragging
      // the window edge doesn't rebuild every frame).
      this.ro = new ResizeObserver(() => {
        if (!this.src) { this.fit(); return; }
        clearTimeout(this.resizeTimer);
        this.resizeTimer = setTimeout(() => {
          if (!this.alive) return;
          const { W, H } = this.fit();
          if (Math.abs(W - this.W) > 2 || Math.abs(H - this.H) > 2) this.build();
        }, 150);
      });
      this.ro.observe(this.canvas);

      this.start();
    }

    fit() {
      const c = this.canvas.getBoundingClientRect();
      const h = this.host.getBoundingClientRect();
      const s = this.el.style;
      s.left = c.left - h.left - this.host.clientLeft + 'px';
      s.top = c.top - h.top - this.host.clientTop + 'px';
      s.width = c.width + 'px';
      s.height = c.height + 'px';
      return { W: c.width, H: c.height };
    }

    async waitForImage() {
      const t0 = performance.now();
      let prev = null, stable = 0;
      while (this.alive && performance.now() - t0 < 12000) {
        await sleep(250);
        const sig = signature(this.canvas);
        if (sig === 'tainted') { await sleep(2500); return; }
        if (isBlank(sig) || (lastRoundSig && sigDiff(sig, lastRoundSig) < 0.05)) { prev = null; stable = 0; continue; }
        stable = prev && sigDiff(sig, prev) < 0.01 ? stable + 1 : 0;
        prev = sig;
        if (stable >= 3) break; // unchanged for ~0.75s → tiles finished loading
      }
      const sig = signature(this.canvas);
      if (sig !== 'tainted') lastRoundSig = sig;
    }

    async start() {
      await this.waitForImage();
      if (!this.alive) return;
      // Snapshot the Street View image at full resolution.
      this.src = document.createElement('canvas');
      this.src.width = this.canvas.width;
      this.src.height = this.canvas.height;
      this.src.getContext('2d').drawImage(this.canvas, 0, 0);
      this.snapSig = signature(this.canvas);
      this.changeTimer = 0;
      this.changeCount = 0;
      log('snapshot taken', this.src.width + 'x' + this.src.height,
        this.snapSig === 'tainted' ? '(image is cross-origin: automatic new-round detection off, press N on a new round)' : '');

      const N = CONFIG.COLS * CONFIG.ROWS;
      this.order = makeOrder();
      this.hTabs = [...Array(CONFIG.ROWS - 1)].map(() => [...Array(CONFIG.COLS)].map(() => (Math.random() < 0.5 ? 1 : -1)));
      this.vTabs = [...Array(CONFIG.ROWS)].map(() => [...Array(CONFIG.COLS - 1)].map(() => (Math.random() < 0.5 ? 1 : -1)));
      this.placed = new Set();

      this.loading.remove();
      this.startTime = performance.now();
      this.build();
      this.last = performance.now();
      const loop = (t) => {
        if (!this.alive) return;
        this.tick(Math.min(0.1, (t - this.last) / 1000));
        this.last = t;
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }

    build() {
      // (Re)create every piece for the current overlay size.
      [...this.el.querySelectorAll('canvas, .gpr-hud')].forEach((n) => n.remove());
      const { W, H } = this.fit();
      this.W = W; this.H = H;
      const dpr = window.devicePixelRatio || 1;
      const { COLS, ROWS } = CONFIG;
      const w = W / COLS, h = H / ROWS;
      const pad = Math.ceil(Math.min(w, h) * 0.3);
      const kx = this.src.width / W, ky = this.src.height / H;

      const ghost = document.createElement('canvas');
      ghost.className = 'gpr-ghost';
      ghost.width = Math.round(W * dpr); ghost.height = Math.round(H * dpr);
      ghost.style.width = W + 'px'; ghost.style.height = H + 'px';
      const gctx = ghost.getContext('2d');
      gctx.scale(dpr, dpr);
      this.el.appendChild(ghost);

      this.pieces = [];
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const signs = {
            top: r > 0 ? -this.hTabs[r - 1][c] : 0,
            bottom: r < ROWS - 1 ? this.hTabs[r][c] : 0,
            right: c < COLS - 1 ? this.vTabs[r][c] : 0,
            left: c > 0 ? -this.vTabs[r][c - 1] : 0,
          };
          const path = piecePath(w, h, pad, signs);
          const bx = c * w - pad, by = r * h - pad, bw = w + 2 * pad, bh = h + 2 * pad;

          const el = document.createElement('canvas');
          el.className = 'gpr-piece';
          el.width = Math.ceil(bw * dpr); el.height = Math.ceil(bh * dpr);
          Object.assign(el.style, { left: bx + 'px', top: by + 'px', width: bw + 'px', height: bh + 'px' });
          const ctx = el.getContext('2d');
          ctx.scale(dpr, dpr);
          ctx.save();
          ctx.clip(path);
          const x0 = Math.max(0, bx), y0 = Math.max(0, by);
          const x1 = Math.min(W, bx + bw), y1 = Math.min(H, by + bh);
          ctx.drawImage(this.src, x0 * kx, y0 * ky, (x1 - x0) * kx, (y1 - y0) * ky, x0 - bx, y0 - by, x1 - x0, y1 - y0);
          // bevel: light along the top-left edges, shade along the bottom-right, for a cardboard look
          ctx.lineWidth = 2.5;
          ctx.translate(1.2, 1.2); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.stroke(path);
          ctx.translate(-2.4, -2.4); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.stroke(path);
          ctx.restore();
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2; ctx.stroke(path);
          ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.stroke(path);

          gctx.save(); gctx.translate(bx, by);
          gctx.strokeStyle = 'rgba(255,255,255,.08)'; gctx.lineWidth = 1.5; gctx.stroke(path);
          gctx.restore();

          const piece = {
            i: r * COLS + c, el,
            hx: c * w + w / 2, hy: r * h + h / 2,
            x: rand(0, W), y: rand(0, H),
            vx: 0, vy: 0, rot: 0, vrot: 0,
          };
          const ang = rand(0, Math.PI * 2);
          piece.cruise = CONFIG.LOOSE_SPEED * rand(0.5, 1.5);
          piece.cruiseRot = CONFIG.LOOSE_ROTATION ? rand(-25, 25) : 0;
          if (CONFIG.LOOSE_ROTATION) piece.rot = rand(-30, 30);
          let sp = piece.cruise;
          piece.vrot = piece.cruiseRot;
          if (!this.scattered) {
            // first build: start in a pile in the middle and burst outwards
            piece.x = W / 2 + rand(-25, 25);
            piece.y = H / 2 + rand(-25, 25);
            sp = Math.max(W, H) * rand(0.9, 1.6);
            if (CONFIG.LOOSE_ROTATION) piece.vrot = rand(-360, 360);
          }
          piece.vx = Math.cos(ang) * sp; piece.vy = Math.sin(ang) * sp;
          this.pieces.push(piece);

          if (this.placed.has(piece.i)) {
            el.classList.add('gpr-placed');
          } else if (CONFIG.LOOSE_PIECES === 'hidden') {
            el.style.visibility = 'hidden';
          } else {
            this.applyLoose(piece);
          }
          this.el.appendChild(el);
        }
      }

      if (!this.scattered) {
        this.scattered = true;
        if (CONFIG.LOOSE_PIECES === 'float') Sound.scatter();
      }

      this.finalCanvas = document.createElement('canvas');
      this.finalCanvas.className = 'gpr-final';
      this.finalCanvas.width = Math.round(W * dpr); this.finalCanvas.height = Math.round(H * dpr);
      this.finalCanvas.style.width = W + 'px'; this.finalCanvas.style.height = H + 'px';
      this.finalCanvas.getContext('2d').drawImage(this.src, 0, 0, this.finalCanvas.width, this.finalCanvas.height);
      if (this.done) this.finalCanvas.style.opacity = '1';
      this.el.appendChild(this.finalCanvas);

      if (CONFIG.SHOW_HUD) {
        this.hud = document.createElement('div');
        this.hud.className = 'gpr-hud';
        this.hud.innerHTML = '<span>🧩 <b class="gpr-count"></b></span><span class="gpr-bar"><i></i></span>' +
          (CONFIG.SHOW_TIMER ? '<span class="gpr-time"></span>' : '') + '<span class="gpr-tag"></span>';
        if (this.done) this.hud.classList.add('gpr-solved');
        this.shownSec = -1;
        this.el.appendChild(this.hud);
        this.updateHud();
      }
    }

    applyLoose(p) {
      const s = CONFIG.LOOSE_SCALE;
      p.el.style.transform = `translate(${p.x - p.hx}px,${p.y - p.hy}px) rotate(${p.rot}deg) scale(${s})`;
    }

    // In NMPZ the view never changes during a round, so if the panorama changes
    // (or goes blank) for a couple of seconds, a new round has started.
    watchForNewRound(dt) {
      if (!this.snapSig || this.snapSig === 'tainted' || this.stale) return;
      this.changeTimer += dt;
      if (this.changeTimer < 0.5) return;
      this.changeTimer = 0;
      const sig = signature(this.canvas);
      if (sig === 'tainted') return;
      const diff = sigDiff(sig, this.snapSig);
      const changed = isBlank(sig) || diff > 0.12;
      this.changeCount = changed ? this.changeCount + 1 : 0;
      if (this.changeCount >= 2) {
        log(`new round detected (${Math.round(diff * 100)}% of the image changed)`);
        lastRoundSig = this.snapSig;
        this.stale = true;
      }
    }

    tick(dt) {
      this.watchForNewRound(dt);
      this.updateTimer();

      const N = this.pieces.length;
      if (!this.paused && !this.done) {
        this.elapsed += dt * this.speed;
        const interval = N > 1 ? CONFIG.REVEAL_SECONDS / (N - 1) : 0;
        while (this.placedCount < N && this.elapsed >= CONFIG.START_DELAY_SECONDS + this.placedCount * interval) {
          this.placeNext();
        }
      }

      if (CONFIG.LOOSE_PIECES === 'float') {
        const m = 20;
        for (const p of this.pieces) {
          if (this.placed.has(p.i)) continue;
          // ease burst speed back down to the gentle drift speed
          const sp = Math.hypot(p.vx, p.vy);
          if (sp > p.cruise * 1.01) {
            const k = (p.cruise + (sp - p.cruise) * Math.exp(-dt * 2.5)) / sp;
            p.vx *= k; p.vy *= k;
          }
          p.vrot = p.cruiseRot + (p.vrot - p.cruiseRot) * Math.exp(-dt * 2.5);
          p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vrot * dt;
          if (p.x < m) { p.x = m; p.vx = Math.abs(p.vx); }
          if (p.x > this.W - m) { p.x = this.W - m; p.vx = -Math.abs(p.vx); }
          if (p.y < m) { p.y = m; p.vy = Math.abs(p.vy); }
          if (p.y > this.H - m) { p.y = this.H - m; p.vy = -Math.abs(p.vy); }
          this.applyLoose(p);
        }
      }
    }

    placeNext() {
      const idx = this.order[this.placedCount++];
      const p = this.pieces[idx];
      this.placed.add(idx);
      const el = p.el;
      if (CONFIG.LOOSE_PIECES === 'hidden') {
        el.style.transition = 'none';
        el.style.transform = `translate(0,${-this.H * 0.15}px) scale(1.4)`;
        el.style.opacity = '0';
        el.style.visibility = 'visible';
        el.getBoundingClientRect(); // commit start state
        el.style.transition = 'transform .7s cubic-bezier(.2,.9,.3,1.15), opacity .3s';
        el.style.opacity = '1';
      } else {
        el.style.transition = 'transform .9s cubic-bezier(.2,.85,.25,1.12)';
      }
      el.style.zIndex = '5';
      el.style.transform = 'translate(0px,0px) rotate(0deg) scale(1)';
      setTimeout(() => {
        if (!this.alive) return;
        el.style.zIndex = '';
        el.classList.add('gpr-placed', 'gpr-pop');
      }, 900);
      setTimeout(() => this.alive && Sound.snap(this.revealing), CONFIG.LOOSE_PIECES === 'hidden' ? 450 : 620);
      this.updateHud();
      if (this.placedCount >= this.pieces.length) this.finish();
    }

    finish() {
      this.done = true;
      this.endTime = performance.now();
      setTimeout(() => {
        if (!this.alive) return;
        this.finalCanvas.style.opacity = '1';
        const shine = document.createElement('div');
        shine.className = 'gpr-shine';
        this.el.appendChild(shine);
        setTimeout(() => shine.remove(), 1300);
        Sound.solved();
        this.updateHud();
        if (this.hud) this.hud.classList.add('gpr-solved');
        if (CONFIG.FADE_TO_LIVE_WHEN_DONE) setTimeout(() => this.alive && (this.el.style.opacity = '0'), 1500);
      }, 1000);
    }

    revealAll() {
      if (!this.pieces || this.done) return;
      this.revealing = true;
      const tick = () => {
        if (!this.alive || this.placedCount >= this.pieces.length) return;
        this.placeNext();
        setTimeout(tick, 60);
      };
      tick();
    }

    updateTimer() {
      const el = this.hud && this.hud.querySelector('.gpr-time');
      if (!el) return;
      const sec = Math.floor(((this.endTime || performance.now()) - this.startTime) / 1000);
      if (sec === this.shownSec) return;
      this.shownSec = sec;
      el.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    }

    updateHud() {
      if (this.keys) {
        this.keys.classList.toggle('gpr-off', !hintsVisible);
        const pause = this.keys.querySelector('[data-flag="pause"]');
        const peek = this.keys.querySelector('[data-flag="peek"]');
        if (pause) pause.classList.toggle('gpr-on', this.paused);
        if (peek) peek.classList.toggle('gpr-on', this.el.classList.contains('gpr-peek'));
        const mute = this.keys.querySelector('[data-flag="mute"]');
        if (mute) mute.lastChild.textContent = Sound.muted ? 'Sound off (muted)' : 'Sound on / off';
      }
      if (!this.hud || !this.pieces) return;
      const N = this.pieces.length;
      this.hud.querySelector('.gpr-count').textContent = `${this.placedCount} / ${N}`;
      this.hud.querySelector('.gpr-bar>i').style.width = (100 * this.placedCount) / N + '%';
      this.hud.querySelector('.gpr-tag').textContent =
        this.done ? 'SOLVED' : this.paused ? 'PAUSED' : this.speed !== 1 ? `${this.speed}x` : '';
      this.updateTimer();
    }

    destroy() {
      this.alive = false;
      this.ro.disconnect();
      clearTimeout(this.resizeTimer);
      this.el.remove();
    }
  }

  // ───────────────────────────── round detection ─────────────────────────────
  const MAP_ANCESTOR = '[class*="guess-map" i], [class*="guessMap" i], [class*="result" i], [data-qa*="guess-map" i], [class*="minimap" i]';

  function biggest(list) {
    let best = null, bestArea = 0;
    for (const c of list) {
      if (c.closest('#gpr-overlay')) continue;
      if (c.checkVisibility && !c.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = c.getBoundingClientRect();
      const area = r.width * r.height;
      if (area > bestArea) { best = c; bestArea = area; }
    }
    if (!best || bestArea < innerWidth * innerHeight * 0.25) return null;
    return best;
  }

  function findPanoCanvas() {
    const all = [...document.querySelectorAll('canvas')];
    // 1) Google's Street View canvas class
    const scene = biggest(all.filter((c) => c.classList.contains('widget-scene-canvas') || c.closest('.widget-scene')));
    if (scene) return scene;
    // 2) a canvas inside something GeoGuessr calls a panorama
    const pano = biggest(all.filter((c) => c.closest('[class*="panorama" i], [data-qa*="panorama" i]')));
    if (pano) return pano;
    // 3) the largest WebGL canvas that isn't inside a map
    return biggest(all.filter((c) => webglCanvases.has(c) && !c.closest(MAP_ANCESTOR)));
  }

  // Type gprDebug() in the browser console to see what the script can find.
  window.gprDebug = function () {
    const rows = [...document.querySelectorAll('canvas')].filter((c) => !c.closest('#gpr-overlay')).map((c) => {
      const r = c.getBoundingClientRect();
      const chain = [];
      for (let e = c.parentElement; e && chain.length < 6; e = e.parentElement) {
        chain.push((e.getAttribute('data-qa') ? `[data-qa=${e.getAttribute('data-qa')}]` : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : e.tagName.toLowerCase()));
      }
      return { size: `${Math.round(r.width)}x${Math.round(r.height)}`, webgl: webglCanvases.has(c), class: c.className, parents: chain.join(' < ') };
    });
    console.table(rows);
    const chosen = findPanoCanvas();
    console.log('[Puzzle Reveal] url:', location.pathname, '| chosen canvas:', chosen, '| puzzle active:', !!current,
      '| round element:', document.querySelector('[data-qa="round-number"]')?.textContent);
    return rows.length + ' canvases listed above';
  };

  const canvasIds = new WeakMap();
  let nextCanvasId = 1;
  function roundKey(canvas) {
    if (!canvasIds.has(canvas)) canvasIds.set(canvas, nextCanvasId++);
    const round = document.querySelector('[data-qa="round-number"]');
    return `${location.pathname}|${round ? round.textContent.trim() : ''}|${canvasIds.get(canvas)}`;
  }

  let current = null, currentKey = null, lastStatus = '';
  function status(msg) { if (msg !== lastStatus) { lastStatus = msg; log(msg); } }

  function check() {
    const canvas = findPanoCanvas();
    const visible = canvas && canvas.getBoundingClientRect().width > 0 &&
      (!canvas.checkVisibility || canvas.checkVisibility());
    if (!visible) {
      status(canvas ? 'panorama hidden' : 'no panorama found on this page');
      if (current) { current.destroy(); current = null; }
      currentKey = null;
      return;
    }
    const key = roundKey(canvas);
    if (key !== currentKey || !current || !current.el.isConnected || current.stale) {
      if (current) current.destroy();
      currentKey = key;
      status('starting puzzle on ' + location.pathname + ' (' + key + ')');
      lastStatus = '';
      current = new Puzzle(canvas);
    }
  }

  let scheduled = false;
  function scheduleCheck() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; check(); });
  }

  function boot() {
    log('loaded v1.3.0 on', location.pathname, '- type gprDebug() in this console if the puzzle does not show');
    // Only react to page changes outside the puzzle; the puzzle's own updates
    // (counter, timer, pieces) would otherwise trigger a page scan many times a second.
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        if (!el || !el.closest('#gpr-overlay')) { scheduleCheck(); return; }
      }
    }).observe(document.documentElement, {
      childList: true, subtree: true, characterData: true,
    });
    setInterval(check, 500);
    check();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // ───────────────────────────── hotkeys ─────────────────────────────
  window.addEventListener('keydown', (e) => {
    if (!current || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;
    const k = e.key.toLowerCase(), K = CONFIG.KEYS;
    let handled = true;
    if (k === K.pause) current.paused = !current.paused;
    else if (k === K.revealAll) current.revealAll();
    else if (k === K.toggle) current.el.classList.toggle('gpr-peek');
    else if (k === K.hints) hintsVisible = !hintsVisible;
    else if (k === K.mute) Sound.muted = !Sound.muted;
    else if (k === K.faster) current.speed = Math.min(8, current.speed * 2);
    else if (k === K.slower) current.speed = Math.max(0.25, current.speed / 2);
    else if (k === K.restart) { lastRoundSig = null; const c = current.canvas; current.destroy(); current = new Puzzle(c); }
    else handled = false;
    if (handled) { e.stopPropagation(); current && current.updateHud(); }
  }, true);
})();
