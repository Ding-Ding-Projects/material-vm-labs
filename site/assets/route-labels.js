'use strict';
// Titles come from reviewed headings in the generated route index. An absent
// translation is disclosed, including when navigating without a page reload.
(() => {
  let active;
  const mode = () => window.MVLI18n?.mode() || document.documentElement.dataset.lang || 'en';
  function label(en, yue, language = mode()) {
    if (language === 'en') return en;
    if (!yue) return en + '（英文）';
    if (language === 'yue' || en === yue) return yue;
    return en + ' · ' + yue;
  }
  function pageLabel(page) {
    let translation = page.yueTitle;
    if (!translation && page.kind === 'page') {
      // Hand-authored navigation can use an existing reviewed interface label.
      const entry = window.MVLI18nZhHK?.phrases?.[page.title];
      if (typeof entry === 'string' && entry !== page.title) translation = entry;
    }
    return label(page.title, translation);
  }
  function update() {
    if (!active) return;
    if (active.url === 'index.html' && mode() === 'en') {
      document.title = document.querySelector('meta[property="og:title"]').content;
    } else {
      document.title = pageLabel(active) + ' | Material VM Labs';
    }
  }
  function select(page) { active = page; update(); }
  window.MVLRouteLabels = { label, pageLabel, select, update };
})();
