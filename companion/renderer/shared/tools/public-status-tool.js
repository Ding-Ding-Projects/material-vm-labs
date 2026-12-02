'use strict';
window.MVLTools.register({
  id: 'public-status',
  title: 'Status',
  group: 'Information',
  summary: 'Check public build and release records.',
  mount(el) {
    this.panel = el.closest('[data-tools-panel]');
    this.panel?.setAttribute('aria-live', 'off');
    const publicSection = document.createElement('div');
    el.append(publicSection);
    window.MVLPublicStatus.mount(publicSection, {
      read: () => window.mvlPublicStatus.read(),
      openLink: (url) => window.mvlDocs.openExternal(url),
    });
    if (window.MVLReporting) el.append(window.MVLReporting.controls());
  },
  unmount() {
    this.panel?.setAttribute('aria-live', 'polite');
    this.panel = null;
  },
});
