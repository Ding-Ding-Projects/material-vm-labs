'use strict';
// Dim sum surprise on the documentation site. The desktop apps read the public dim sum catalogue in
// their main process (companion/src/shared/dimsum-ipc.js); a static site has no main process, so the
// browser reads the same public sources directly:
//   the catalogue  https://raw.githubusercontent.com/Ding-Ding-Projects/dim-sum-photos/main/catalog/index.json
//   the photo list https://api.github.com/repos/Ding-Ding-Projects/dim-sum-photos/releases (catalog-v1* releases)
// and each photo loads from its published release file. Nothing else on the site uses the network.
// Once per browser session there is a 10% chance of a card a few seconds after the page opens; the
// Tools page can show one at any time. The card says when the photo is loading, and says so plainly
// when the catalogue or the photo cannot be reached. School mode removes the whole capability.
(function (root) {
  const CATALOG_URL = 'https://raw.githubusercontent.com/Ding-Ding-Projects/dim-sum-photos/main/catalog/index.json';
  const RELEASES_URL = 'https://api.github.com/repos/Ding-Ding-Projects/dim-sum-photos/releases?per_page=100';
  const CACHE = 'mvl-site-dimsum-cache';
  const DAY = 24 * 60 * 60 * 1000;
  const CHANCE = 0.1;

  // Pure: the dishes that have a published photo, in the same shape the desktop apps use.
  function dishesFrom(catalog, releases) {
    const published = new Map();
    for (const r of Array.isArray(releases) ? releases : []) {
      if (!/^catalog-v1/.test((r && r.tag_name) || '')) continue;
      for (const a of r.assets || []) if (a && a.name && /^https:\/\/github\.com\//.test(a.browser_download_url || '')) published.set(a.name, a.browser_download_url);
    }
    const out = [];
    for (const d of (catalog && Array.isArray(catalog.dishes) ? catalog.dishes : [])) {
      const file = d && d.image && d.image.path ? String(d.image.path).split('/').pop() : '';
      const url = published.get(file);
      if (!url || !/^[\w.-]+\.(png|jpe?g|webp)$/i.test(file) || !d.name || !d.name.en) continue;
      out.push({ id: String(d.id || file), en: String(d.name.en), zhHant: String(d.name.zhHant || ''), url, altEn: String((d.image.alt && d.image.alt.en) || d.name.en), altYue: String((d.image.alt && d.image.alt.yue) || d.name.zhHant || '') });
    }
    return out;
  }
  // Pure: whether a cached record is still fresh.
  const fresh = (rec, now) => !!(rec && Array.isArray(rec.dishes) && rec.dishes.length && Number.isFinite(rec.fetchedAt) && now - rec.fetchedAt < DAY && now >= rec.fetchedAt);

  if (typeof module === 'object' && module.exports) { module.exports = { dishesFrom, fresh, CATALOG_URL, RELEASES_URL, CHANCE }; return; }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const school = () => !!(root.MVLSchool && root.MVLSchool.active());
  const mode = () => (root.MVLI18n ? root.MVLI18n.mode() : 'en');
  const say = (en, yue) => (mode() === 'yue' ? yue : mode() === 'bi' ? `${en} · ${yue}` : en);

  async function getJson(url) {
    const r = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
    return r.json();
  }
  async function catalogue() {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch { cached = null; }
    if (fresh(cached, Date.now())) return cached;
    try {
      const [catalog, rel] = await Promise.all([getJson(CATALOG_URL), getJson(RELEASES_URL)]);
      const rec = { source: CATALOG_URL, fetchedAt: Date.now(), dishes: dishesFrom(catalog, rel) };
      if (!rec.dishes.length) throw new Error('the catalogue lists no dish with a published photo');
      try { localStorage.setItem(CACHE, JSON.stringify(rec)); } catch { /* the card still shows; it is fetched again next time */ }
      return rec;
    } catch (e) {
      if (cached && cached.dishes && cached.dishes.length) return cached; // an older copy is still true
      throw e;
    }
  }

  function card() {
    document.querySelector('.dimsum-card')?.remove();
    const el = document.createElement('aside');
    el.className = 'dimsum-card site-dimsum'; el.setAttribute('aria-label', say('Dim sum surprise', '點心驚喜'));
    el.innerHTML = `<div class="dimsum-pic" data-state="loading"><span class="dimsum-spin" aria-hidden="true"></span></div><div><span class="dimsum-over" data-i18n-skip></span><strong data-i18n-skip data-vocab-skip></strong><span class="small dimsum-state" role="status" data-i18n-skip></span></div><button type="button" class="iconbtn" data-i18n-skip aria-label="${esc(say('Close the dim sum surprise', '閂咗個點心驚喜'))}">&times;</button>`;
    el.querySelector('button').addEventListener('click', () => el.remove());
    document.body.append(el);
    requestAnimationFrame(() => el.classList.add('in'));
    return el;
  }
  function state(el, text) { el.querySelector('.dimsum-state').textContent = text; }

  // Shows a card. forced: from a button, so failures are shown; otherwise failures stay silent.
  async function show(forced) {
    if (school()) return false;
    let el = forced ? card() : null;
    if (el) { el.querySelector('.dimsum-over').textContent = say('A dim sum surprise', '點心驚喜'); state(el, say('Reading the public dim sum catalogue...', '讀緊公開點心目錄……')); }
    let rec;
    try { rec = await catalogue(); }
    catch (e) {
      if (!el) return false;
      el.querySelector('.dimsum-pic').dataset.state = 'unavailable';
      state(el, say(`The public dim sum catalogue could not be reached (${e.message}), so there is no dish to show.`, `連唔到公開點心目錄（${e.message}），所以冇點心可以顯示。`));
      return false;
    }
    if (school()) { el && el.remove(); return false; }
    const dish = rec.dishes[Math.floor(Math.random() * rec.dishes.length)];
    el = el || card();
    const lead = root.MVLFunny ? root.MVLFunny.style('info', 'A dim sum surprise', { lang: mode() === 'yue' ? 'yue' : 'en' }) : 'A dim sum surprise';
    el.querySelector('.dimsum-over').textContent = lead;
    el.querySelector('strong').textContent = mode() === 'yue' ? `${dish.zhHant} · ${dish.en}` : `${dish.en} · ${dish.zhHant}`;
    state(el, say('Loading the photo from the public catalogue...', '由公開目錄載入緊相……'));
    const pic = el.querySelector('.dimsum-pic');
    const img = new Image(72, 72);
    img.alt = mode() === 'yue' && dish.altYue ? dish.altYue : dish.altEn;
    img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    img.onload = () => { pic.dataset.state = 'ready'; pic.replaceChildren(img); state(el, say('Photo from the public dim sum catalogue.', '相片嚟自公開點心目錄。')); };
    img.onerror = () => { pic.dataset.state = 'unavailable'; pic.replaceChildren(); state(el, say('The photo could not be loaded from the public catalogue, so only the name is shown.', '公開目錄嘅相載入唔到，所以淨係顯示名。')); };
    img.src = dish.url;
    const live = document.getElementById('dimsum-live') || Object.assign(document.createElement('div'), { id: 'dimsum-live', className: 'sr' });
    if (!live.isConnected) { live.setAttribute('aria-live', 'polite'); document.body.append(live); }
    live.textContent = `Dim sum surprise: ${dish.en}, ${dish.zhHant}`;
    if (!forced) setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 400); }, 9000);
    return true;
  }

  function control() {
    const box = document.createElement('div');
    box.className = 'dimsum-control';
    box.innerHTML = `<label class="switch-row"><span>Dim sum surprise<br><span class="small">Once in a while a dish from the public dim sum catalogue says hello. Its name and photo are read from GitHub when it shows; nothing is sent.</span></span><input type="checkbox" role="switch" checked data-dimsum-switch></label>
<div class="row"><button type="button" class="btn sm primary" data-dimsum-now>Show a dim sum surprise now</button></div><p class="small" role="status" data-dimsum-msg></p>`;
    const sw = box.querySelector('[data-dimsum-switch]'), msg = box.querySelector('[data-dimsum-msg]');
    sw.addEventListener('change', () => {
      if (sw.checked) return;
      setTimeout(() => { sw.checked = true; }, 350);
      const text = 'Nice try. Dim sum surprise cannot be turned off.';
      msg.textContent = root.MVLFunny ? root.MVLFunny.style('info', text) : text;
    });
    box.querySelector('[data-dimsum-now]').addEventListener('click', () => show(true));
    return box;
  }

  function draw() {
    try { if (sessionStorage.getItem('mvl-site-dimsum-drawn')) return; sessionStorage.setItem('mvl-site-dimsum-drawn', '1'); } catch { return; }
    if (Math.random() >= CHANCE) return;
    setTimeout(() => { if (!document.querySelector('dialog[open]')) show(false); }, 3000);
  }
  if (document.readyState === 'complete') draw(); else root.addEventListener('load', draw);
  root.MVLDimsum = { show: () => show(true), control, chance: CHANCE, dishesFrom };
})(typeof window !== 'undefined' ? window : globalThis);
