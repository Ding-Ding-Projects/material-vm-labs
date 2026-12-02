import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../companion/renderer/shared/notify.js', import.meta.url), 'utf8');
function setup(prefs = {}) {
  class Element {
    children = [];
    listeners = {};
    append(...nodes) { nodes.forEach(n => { n.parentElement = this; this.children.push(n); }); }
    remove() { this.parentElement.children = this.parentElement.children.filter(n => n !== this); }
    contains() { return false; }
    matches() { return false; }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
  }
  const body = new Element();
  const storage = new Map([['mvl-notify-prefs', JSON.stringify(prefs)]]);
  const timers = new Set();
  const context = { window: {}, document: { body, createElement: () => new Element(), querySelectorAll: () => [] },
    MutationObserver: class { observe() {} }, localStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) },
    setTimeout: fn => { timers.add(fn); return fn; }, clearTimeout: fn => timers.delete(fn) };
  vm.runInNewContext(source, context);
  return { notify: context.window.MVLNotify, body, timers, storage };
}

test('warning and error persist while informational banners expire and FIFO backlog advances', () => {
  const { notify, body, timers } = setup();
  for (const kind of ['warning', 'error', 'info', 'success']) notify.push({ title: kind, kind, silent: true });
  const tray = body.children[0];
  assert.deepEqual(tray.children.map(c => c.children[0].textContent), ['warning','error','info']);
  assert.equal(timers.size, 1);
  [...timers][0]();
  assert.deepEqual(tray.children.map(c => c.children[0].textContent), ['warning','error','success']);
  tray.children[0].children[1].listeners.click();
  assert.equal(notify.list().length, 4);
});
test('history-only delivery and persisted banner switch remain reviewable without creating a tray', () => {
  for (const [prefs, historyOnly] of [[{banners:false},false],[{},true]]) {
    const { notify, body, storage } = setup(prefs);
    for (let i = 0; i < 205; i++) notify.push({ title: String(i), silent: true, historyOnly });
    assert.equal(body.children.length, 0);
    assert.equal(notify.list().length, 200);
    assert.equal(JSON.parse(storage.get('mvl-notify'))[0].title, '204');
  }
});
