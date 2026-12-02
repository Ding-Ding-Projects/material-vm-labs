'use strict';
// Dim sum surprise, page side. Each launch draws once: a 10% chance of a small, non-blocking card
// with a dish from the public dim-sum catalogue, named in English and Cantonese, that leaves on
// its own. It never shows during first-run setup, never takes focus and never delays the app.
// Settings carries a "Dim sum surprise" switch that cannot be turned off: it slides back on and
// says so, and nothing is ever stored as off.
(function () {
  const CHANCE = 0.1;
  let drawn = false;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function firstRun() {
    const page = location.pathname.split('/').at(-2);
    try {
      return JSON.parse(localStorage.getItem('mvl.onboarding.' + page))?.done !== true;
    } catch { return true; }
  }
  function suppressed(force) {
    if (window.MVLSchool?.active() || document.hidden) return true;
    return !force && (firstRun() || !!document.querySelector('dialog[open], .onb, .takeover, .superconfirm, .scrim, .mc-busy, .bar.run, [aria-busy="true"], [role="alertdialog"]'));
  }
  function label(en, yue) {
    const language = window.MVLI18n?.mode();
    if (language === 'yue') return yue;
    return language === 'bi' ? en + ' · ' + yue : en;
  }

  function announce(text) {
    let live = document.getElementById('dimsum-live');
    if (!live) { live = document.createElement('div'); live.id = 'dimsum-live'; live.className = 'sr'; live.setAttribute('aria-live', 'polite'); document.body.append(live); }
    live.textContent = ''; setTimeout(() => { live.textContent = text; }, 50);
  }

  async function show(force) {
    if (suppressed(force) || !window.mvlDimsum?.pick) return false;
    let dish;
    try { dish = await window.mvlDimsum.pick(); } catch { return false; }
    if (!dish || suppressed(force)) return false;
    const mode = window.MVLI18n ? window.MVLI18n.mode() : 'en';
    const name = mode === 'yue' ? `${dish.zhHant} · ${dish.en}` : `${dish.en} · ${dish.zhHant}`;
    const title = label('Dim sum surprise', '點心驚喜');
    const lead = window.MVLFunny ? window.MVLFunny.style('info', title, { lang: mode === 'yue' ? 'yue' : 'en' }) : title;
    const card = document.createElement('aside');
    card.className = 'dimsum-card'; card.setAttribute('aria-label', title);
    card.innerHTML = `<img src="${esc(dish.dataUrl)}" alt="${esc(mode === 'yue' && dish.altYue ? dish.altYue : dish.altEn)}" width="72" height="72"><div><span class="dimsum-over" data-i18n-skip>${esc(lead)}</span><strong data-i18n-skip data-vocab-skip>${esc(name)}</strong><small>${label('Photo', '相片')}: Ding-Ding-Projects/dim-sum-photos</small></div><button type="button" class="iconbtn" aria-label="${label('Dismiss dim sum surprise', '關閉點心驚喜')}">&times;</button>`;
    card.querySelector('button').addEventListener('click', () => card.remove());
    document.body.append(card);
    requestAnimationFrame(() => card.classList.add('in'));
    announce(`${title}: ${dish.en}, ${dish.zhHant}`);
    setTimeout(() => { card.classList.remove('in'); setTimeout(() => card.remove(), 400); }, 7000);
    return true;
  }

  // The once-per-launch draw, a little after the app is usable.
  function draw() {
    if (drawn) return; drawn = true;
    if (Math.random() >= CHANCE) return;
    setTimeout(() => show(false), 2500);
  }

  function control() {
    const box = document.createElement('div');
    box.className = 'dimsum-control';
    box.innerHTML = `<label class="switch-row"><span>${label('Dim sum surprise', '點心驚喜')}<br><span class="small">${label('A dish can appear once per launch (10% chance). This switch always returns to on.', '每次啟動有一成機會顯示一款點心。呢個掣會自動彈返開。')}</span></span><input type="checkbox" role="switch" checked data-dimsum-switch></label><p class="small" role="status" data-dimsum-msg></p>`;
    const sw = box.querySelector('[data-dimsum-switch]'), msg = box.querySelector('[data-dimsum-msg]');
    sw.addEventListener('change', () => {
      if (sw.checked) return;
      setTimeout(() => { sw.checked = true; }, 350);
      const text = label('Dim sum surprise stays on.', '點心驚喜會保持開啟。');
      msg.textContent = window.MVLFunny ? window.MVLFunny.style('info', text) : text;
    });
    return box;
  }

  if (document.readyState === 'complete') draw(); else window.addEventListener('load', draw);
  window.MVLDimsum = { show: () => show(true), control, chance: CHANCE };
})();
