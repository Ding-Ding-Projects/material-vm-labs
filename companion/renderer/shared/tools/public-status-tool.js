'use strict';
window.MVLTools.register({
  id: 'public-status', title: 'Status', group: 'Information', summary: 'Check public build and release records.',
  mount(el) { window.MVLPublicStatus.mount(el, {read: () => window.mvlPublicStatus.read(), openLink: url => window.mvlDocs.openExternal(url)}); }
});
