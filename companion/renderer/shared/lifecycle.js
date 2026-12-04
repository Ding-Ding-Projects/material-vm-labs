'use strict';
// Machine lifecycle moments (design/canvases/10-soft-glass/LifecycleMotion.dc.html).
// Each moment plays once on the affected machine card, and on the open machine page header, only
// after the real operation succeeded. A failed job keeps its own shake on the running operations
// card; nothing here runs for it. With motion off (data-motion="off"), reduced motion in the app
// (data-reduce-motion="true") or in the system, play() resolves at once and the state just changes.
// Every added element is decorative (aria-hidden), ignores the pointer and is removed when its
// animation ends, with a timer as the fallback.
(function () {
  const root = document.documentElement;
  // CLI operation -> lifecycle moment.
  const OPS = { new: 'create', start: 'start', stop: 'stop', reset: 'reset', rm: 'destroy', snapshot: 'snapshot' };
  // Longest animation of each moment in milliseconds; the fallback timer adds a margin.
  const DUR = { create: 1500, start: 1700, stop: 1500, reset: 1400, snapshot: 1100, destroy: 1800 };
  const KINDS = Object.keys(DUR);
  const SHARD_COLOURS = ['var(--md-sys-color-primary)', '#C23A75', '#E0A21B', '#5B4FD6'];
  const key = (n) => String(n).toLowerCase();
  const running = new WeakMap();
  let flipFrom = null;

  function still() {
    if (root.dataset.motion === 'off' || root.dataset.reduceMotion === 'true') return true;
    const os = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return !!os && root.dataset.reduceMotion !== 'false';
  }
  const visible = (el) => !!(el && el.isConnected && el.getClientRects().length);

  // The machine's card in the Machines grid (or null).
  function cardFor(name) {
    for (const b of document.querySelectorAll('.mcard .mname[data-n]')) if (key(b.dataset.n) === key(name)) return b.closest('.mcard');
    return null;
  }
  // The header of the machine's own page, when it is open.
  function heroFor(name) {
    const page = document.getElementById('panel-m-' + key(name));
    return page ? page.querySelector('.mhead') : null;
  }
  // Every visible place the machine is shown.
  function targets(name) { return [cardFor(name), heroFor(name)].filter(visible); }

  function node(cls, parent, style) {
    const el = document.createElement('span');
    el.className = cls; el.setAttribute('aria-hidden', 'true');
    if (style) for (const [k, v] of Object.entries(style)) el.style.setProperty(k, v);
    parent.append(el);
    return el;
  }

  // Plays one moment on one element. Resolves when it is over (at once when motion is off).
  function play(el, kind) {
    if (!el || !DUR[kind] || still() || !visible(el)) return Promise.resolve(false);
    const prev = running.get(el); if (prev) prev.finish();
    return new Promise((resolve) => {
      const added = [];
      const add = (cls, parent, style) => { const n = node(cls, parent, style); added.push(n); n.addEventListener('animationend', (e) => { if (e.target === n && e.animationName === n.dataset.end) n.remove(); }); return n; };
      const badge = el.querySelector('.osb, [data-osb]');
      const addr = el.querySelector('.ipbox') || (el.closest('.page') && el.closest('.page').querySelector('.hero-ip .ipline'));
      const fx = add('lc-fx', el);
      const box = el.getBoundingClientRect();
      if (kind === 'create') { add('lc-ring', el).dataset.end = 'lc-ring-out'; }
      if (kind === 'reset') { add('lc-ring lc-back', el).dataset.end = 'lc-ring-out'; }
      if (kind === 'start') {
        const b = badge ? badge.getBoundingClientRect() : { left: box.left + 16, top: box.top + 16, width: 44, height: 44 };
        const at = { '--lc-x': (b.left - box.left + b.width / 2) + 'px', '--lc-y': (b.top - box.top + b.height / 2) + 'px', '--lc-s': Math.max(box.width, box.height) / 22 };
        add('lc-ripple', fx, at).dataset.end = 'lc-ripple';
        add('lc-ripple lc-r2', fx, at).dataset.end = 'lc-ripple';
        add('lc-glow', el).dataset.end = 'lc-glow';
        if (addr) add('lc-sweep', addr).dataset.end = 'lc-light';
      }
      if (kind === 'stop') add('lc-tint', fx).dataset.end = 'lc-drain';
      if (kind === 'snapshot') {
        add('lc-lid', fx).dataset.end = 'lc-shutter';
        add('lc-lid lc-bot', fx).dataset.end = 'lc-shutter';
        add('lc-flash', fx).dataset.end = 'lc-flash';
      }
      if (kind === 'destroy') {
        // The shards live outside the card, which fades as it cracks, in a fixed layer over it.
        const layer = add('lc-shards', document.body, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' });
        const w = box.width, h = box.height, unit = Math.max(.7, Math.min(1.6, w / 250));
        for (let i = 0; i < 14; i++) {
          const s = node('lc-shard', layer, {
            '--w': Math.round((26 + (i * 7) % 30) * unit) + 'px', '--h': Math.round((20 + (i * 5) % 22) * unit) + 'px',
            '--x': Math.round(((14 + (i * 37) % 220) / 250) * (w - 24)) + 'px', '--y': Math.round(((12 + (i * 23) % 120) / 140) * (h - 24)) + 'px',
            '--dx': ((i % 2 ? 1 : -1) * (20 + (i * 13) % 60) * unit) + 'px', '--fall': Math.round(140 + h * .5 + (i % 3) * 30) + 'px',
            '--rot': ((i % 2 ? 1 : -1) * (40 + i * 17)) + 'deg', '--sc': SHARD_COLOURS[i % 4], '--d': (520 + (i % 5) * 40) + 'ms'
          });
          s.style.clipPath = ['polygon(0 0,100% 12%,82% 100%,8% 86%)', 'polygon(10% 0,100% 0,90% 100%,0 70%)', 'polygon(0 20%,70% 0,100% 100%,20% 90%)', 'polygon(50% 0,100% 60%,60% 100%,0 80%)'][i % 4];
        }
      }
      const cls = ['lc-play', 'lc-' + kind];
      el.classList.add(...cls);
      el.dataset.lc = kind;
      let done = false;
      const finish = () => {
        if (done) return; done = true;
        clearTimeout(timer);
        for (const n of added) n.remove();
        el.classList.remove(...cls);
        if (el.dataset.lc === kind) delete el.dataset.lc;
        // A destroyed card stays invisible until the refreshed list removes it.
        if (kind === 'destroy') el.classList.add('lc-gone');
        running.delete(el);
        resolve(true);
      };
      const timer = setTimeout(finish, DUR[kind] + 250);
      running.set(el, { finish });
    });
  }

  // Remembers where every visible card is, so the grid can glide shut after a card is removed.
  function rememberGrid() {
    flipFrom = new Map();
    for (const c of document.querySelectorAll('.mcard')) { if (!visible(c) || c.classList.contains('lc-gone')) continue; const b = c.querySelector('.mname[data-n]'); if (b) flipFrom.set(key(b.dataset.n), c.getBoundingClientRect()); }
  }
  function closeGap() {
    const from = flipFrom; flipFrom = null;
    if (!from || still() || !Element.prototype.animate) return;
    for (const c of document.querySelectorAll('.mcard')) {
      const b = c.querySelector('.mname[data-n]'); const old = b && from.get(key(b.dataset.n)); if (!old || !visible(c)) continue;
      const now = c.getBoundingClientRect(); const dx = old.left - now.left, dy = old.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2, 0, 0, 1)' });
    }
  }

  // Called by the manager after a job succeeded, before the machine list is refreshed: a destroyed
  // machine cracks apart while its card is still on screen. Resolves when it may be removed.
  function beforeRefresh(op, params) {
    const kind = OPS[op]; const name = params && params.name;
    if (kind !== 'destroy' || !name) return Promise.resolve();
    const els = targets(name); if (!els.length || still()) return Promise.resolve();
    return Promise.all(els.map((el) => play(el, 'destroy'))).then(() => { rememberGrid(); }, () => {});
  }
  // Called after the refreshed list is drawn: every other moment plays on the fresh card; after a
  // destroy the remaining cards glide into the gap.
  function afterRefresh(op, params) {
    const kind = OPS[op]; const name = params && params.name;
    if (!kind) return Promise.resolve();
    if (kind === 'destroy') { closeGap(); return Promise.resolve(); }
    if (!name) return Promise.resolve();
    return Promise.all(targets(name).map((el) => play(el, kind))).catch(() => {});
  }

  window.MVLLifecycle = { play, cardFor, heroFor, targets, beforeRefresh, afterRefresh, still, kinds: KINDS, ops: Object.assign({}, OPS) };
})();
