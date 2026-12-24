// Runs one design board from design/canvases/ live in the browser, from the board file itself, so the
// documentation site shows the actual design and not a picture of it. A board is a template with
// {{name}} values, <sc-if value="{{x}}"> and <sc-for list="{{xs}}" as="x"> blocks, and an optional
// script whose Component class (extending DCLogic) returns those values from renderVals(). Buttons
// whose onClick names a function run it; setState() draws the board again.
(function () {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const get = (scope, expr) => expr.trim().split('.').reduce((v, k) => (v == null ? undefined : v[k]), scope);
  const expr = (s) => String(s || '').replace(/^\s*\{\{|\}\}\s*$/g, '');

  function blockEnd(src, tag, from) {
    const re = new RegExp('<' + tag + '\\b|</' + tag + '>', 'g');
    re.lastIndex = from;
    for (let depth = 0, m; (m = re.exec(src));) {
      depth += m[0][1] === '/' ? -1 : 1;
      if (!depth) return m.index;
    }
    throw new Error('The board has an unclosed <' + tag + '>.');
  }

  function fill(src, scope, handlers) {
    return src
      .replace(/(\s)([a-zA-Z][\w-]*)="\{\{([^}]+)\}\}"/g, (m, sp, attr, e) => {
        const v = get(scope, e);
        if (typeof v === 'function') { handlers.push(v); return sp + 'data-dc-' + attr.toLowerCase() + '="' + (handlers.length - 1) + '"'; }
        return v == null ? '' : sp + attr + '="' + esc(v) + '"';
      })
      .replace(/\{\{([^}]+)\}\}/g, (m, e) => { const v = get(scope, e); return v == null || typeof v === 'function' ? '' : esc(v); });
  }

  function render(src, scope, handlers) {
    let out = '', i = 0;
    for (;;) {
      const m = /<(sc-if|sc-for)\b([^>]*)>/.exec(src.slice(i));
      if (!m) return out + fill(src.slice(i), scope, handlers);
      const start = i + m.index, bodyStart = start + m[0].length, end = blockEnd(src, m[1], start);
      out += fill(src.slice(i, start), scope, handlers);
      const body = src.slice(bodyStart, end);
      const attr = (n) => (new RegExp('\\b' + n + '="([^"]*)"').exec(m[2]) || [])[1];
      if (m[1] === 'sc-if') { if (get(scope, expr(attr('value')))) out += render(body, scope, handlers); }
      else for (const item of get(scope, expr(attr('list'))) || []) out += render(body, Object.assign({}, scope, { [attr('as')]: item }), handlers);
      i = end + m[1].length + 3;
    }
  }

  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(update) {
      Object.assign(this.state, typeof update === 'function' ? update(this.state, this.props) : update);
      if (this._draw) this._draw();
    }
    renderVals() { return {}; }
  }

  function mount(root, template, logicSource, props) {
    let Component = DCLogic;
    if (logicSource && logicSource.trim()) Component = new Function('DCLogic', logicSource + '\n;return typeof Component === "function" ? Component : DCLogic;')(DCLogic);
    const logic = new Component(props || {});
    logic._draw = () => {
      const handlers = [];
      const focused = document.activeElement && root.contains(document.activeElement) ? [...root.querySelectorAll('button, a, input, select, textarea, [tabindex]')].indexOf(document.activeElement) : -1;
      root.innerHTML = render(template, Object.assign({}, logic.props, logic.renderVals()), handlers);
      for (const el of root.querySelectorAll('*')) {
        for (const a of [...el.attributes]) {
          const m = /^data-dc-on([a-z]+)$/.exec(a.name);
          if (m) el.addEventListener(m[1], (ev) => handlers[Number(a.value)].call(logic, ev));
        }
      }
      if (focused >= 0) { const again = root.querySelectorAll('button, a, input, select, textarea, [tabindex]')[focused]; if (again) again.focus(); }
    };
    logic._draw();
    if (typeof logic.componentDidMount === 'function') logic.componentDidMount();
    window.addEventListener('pagehide', () => { if (typeof logic.componentWillUnmount === 'function') logic.componentWillUnmount(); });
    return logic;
  }

  window.MVLDesignBoard = { mount, render, DCLogic };

  // Inside a preview on the Design canvas page, show the board alone.
  if (location.hash === '#preview') document.documentElement.classList.add('dh-preview');
  const root = document.getElementById('dc-root');
  const tpl = document.getElementById('dc-src');
  if (root && tpl) {
    const logic = document.getElementById('dc-logic');
    let props = {};
    try { props = JSON.parse((logic && logic.dataset.props) || '{}'); } catch (e) { props = {}; }
    delete props.$preview;
    try { mount(root, tpl.textContent, logic ? logic.textContent : '', props); }
    catch (e) { root.innerHTML = '<p class="dh-error" role="alert">This design could not be drawn: ' + esc(e.message) + '</p>'; }
  }
})();
