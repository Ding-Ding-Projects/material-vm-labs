// Shrinks each live design board preview on the Design canvas page to the width of its card.
(function () {
  'use strict';
  const fit = (frame) => {
    const box = frame.parentElement;
    const w = parseFloat(getComputedStyle(frame).getPropertyValue('--cv-w')) || 1440;
    frame.style.transform = 'scale(' + (box.clientWidth / w) + ')';
  };
  const frames = [...document.querySelectorAll('iframe.cv-live')];
  if (!frames.length) return;
  const ro = 'ResizeObserver' in window ? new ResizeObserver((list) => list.forEach((e) => { const f = e.target.querySelector('iframe.cv-live'); if (f) fit(f); })) : null;
  frames.forEach((f) => { fit(f); if (ro) ro.observe(f.parentElement); });
  if (!ro) window.addEventListener('resize', () => frames.forEach(fit));
})();
