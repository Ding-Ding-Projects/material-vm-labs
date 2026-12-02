'use strict';
(() => {
  const host = document.querySelector('[data-public-status]');
  if (!host) return;
  const initial = JSON.parse(document.getElementById('public-status-data').textContent);
  window.MVLPublicStatus.mount(host, {initial, async read() {
    const response = await fetch(new URL('assets/public-status.json', location.href), {cache:'no-store', credentials:'omit', redirect:'error'});
    if (!response.ok) throw new Error('Snapshot unavailable');
    return response.json();
  }});
})();
