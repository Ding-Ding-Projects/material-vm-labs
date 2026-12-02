const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const shell = fs.readFileSync(path.join(__dirname, 'assets/app.js'), 'utf8');
const preferences = shell.slice(0, shell.indexOf('  const themeBtn =')) + '\n})();';
const store = new Map();
function element() {
  return {
    children: [], dataset: {}, style: {}, handlers: {},
    replaceChildren() { this.children = []; },
    append(child) { this.children.push(child); },
    addEventListener(name, handler) { this.handlers[name] = handler; },
    setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; }
  };
}
function open() {
  const list = element(), html = element();
  const document = {
    documentElement: html, body: element(), createElement: element, querySelectorAll: () => [],
    querySelector: selector => selector === '#preference-history' ? list : null
  };
  const window = { addEventListener() {} };
  vm.runInNewContext(preferences, {window, document, navigator: {}, matchMedia: () => element(),
    localStorage: {getItem: k => store.get(k), setItem: (k,v) => store.set(k,v)}});
  return {list, html, set: window.MVLSettings.set};
}
const first = open();
first.set('theme', 'dark');
assert.equal(first.html['data-theme'], 'dark');
const second = open();
assert.equal(second.html['data-theme'], 'dark');
const old = first.list.children[0].children[0];
second.set('theme', 'light');
old.handlers.click();
assert.equal(first.html['data-theme'], 'light');
first.list.children[0].children[0].handlers.click();
assert.equal(open().html['data-theme'], 'dark');
first.list.children[0].children[0].handlers.click();
assert.equal(open().html['data-theme'], 'light');
for (let i = 0; i < 102; i++) first.set('motion', i % 2 ? 'reduced' : 'full');
first.set('arbitrary-input', 'forbidden-value');
first.set('theme', 'forbidden-value');
assert.equal(open().list.children.length, 100);
assert.ok(!store.get('mvl-site-settings').includes('forbidden-value'));
console.log('Preference history: restart, stale restore, reversible restore, limit and allowlist passed.');
