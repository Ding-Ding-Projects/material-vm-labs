'use strict';
// Keep the source article readable offline and when scripting is disabled.
(() => {
  const article = document.querySelector('.article.changelog');
  if (!article || !window.MVLChangelog) return;
  const html = article.innerHTML;
  const viewer = document.createElement('section');
  viewer.setAttribute('aria-label', 'Release history');
  window.MVLChangelog.mount(viewer, { api: {
    load: () => ({ version: article.dataset.version, docs: [{ id: 'CHANGELOG.md', html }] }),
    openExternal: url => window.open(url, '_blank', 'noopener,noreferrer')
  } });
  article.before(viewer);
  article.hidden = true;
})();
