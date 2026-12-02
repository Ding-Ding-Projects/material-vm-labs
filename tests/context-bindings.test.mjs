import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../companion/renderer/shared/contextmenu.js', import.meta.url), 'utf8');

for (const platform of ['Win32', 'MacIntel']) {
  test('menu displays and dispatches the same scoped binding on ' + platform, () => {
    let listener, rendered, calls = 0, duplicate = 0, editable = false;
    const window = { addEventListener(name, fn) { if (name === 'keydown') listener = fn; } };
    const target = { getAttribute() {}, closest(selector) {
      if (selector === '.scope' || selector === 'body *') return this;
      return editable && selector.includes('[role="textbox"]') ? this : null;
    } };
    const document = { addEventListener() {}, body: { append() {} }, createElement() {
      return rendered = { style: {}, setAttribute() {}, getBoundingClientRect: () => ({ width: 10, height: 20 }),
        querySelectorAll: () => [], addEventListener() {}, contains: () => false, remove() {} };
    } };
    vm.runInNewContext(source, { window, document, navigator: { platform }, innerWidth: 400, innerHeight: 400 });
    window.MVLContext.register('body *', () => [{ label: 'Generic', shortcut: 'Ctrl+E', run: () => duplicate++ }]);
    window.MVLContext.register('.scope', () => [{ label: 'Scoped', shortcut: 'Ctrl+E', run: () => calls++ }]);
    window.MVLContext.open(target, 10, 10);
    const apple = platform === 'MacIntel';
    assert.equal(rendered.innerHTML.split('aria-keyshortcuts="' + (apple ? 'Meta' : 'Control') + '+E"').length, 2);
    assert.ok(rendered.innerHTML.includes('aria-hidden="true">' + (apple ? '⌘E' : 'Ctrl+E')));
    const e = { target, key: 'e', ctrlKey: !apple, metaKey: apple, preventDefault() {}, stopImmediatePropagation() {} };
    listener(e);
    listener({ ...e, shiftKey: true });
    editable = true;
    listener(e);
    assert.equal(calls, 1);
    assert.equal(duplicate, 0);
  });
}
