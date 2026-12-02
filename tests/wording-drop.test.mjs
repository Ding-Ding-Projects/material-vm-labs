import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = fs.readFileSync(new URL('../companion/renderer/shared/vocab.js', import.meta.url), 'utf8');
test('file drops produce one outcome each and preserve the previous import on rejection', async () => {
  const handlers = {}, cues = [], notices = [], stored = new Map(), cards = [];
  function element() {
    return { nodeType: 1, append() {}, closest() {}, hasAttribute() { return false; },
      setAttribute() {}, classList: { add() {}, remove() {} }, querySelector() { return {}; } };
  }
  const body = element();
  body.append = node => { if (node.className === 'vocab-celebrate') cards.push(node); };
  const window = { addEventListener: (name, callback) => { handlers[name] = callback; },
    MVLNotify: { wordingCue: ok => cues.push(ok) }, MVL: { toast: message => notices.push(message) } };
  vm.runInNewContext(script, { window, document: { body, title: '', documentElement: element(),
    querySelectorAll: () => [], createElement: element, getElementById: () => null,
    createTreeWalker: () => ({ nextNode: () => null }) },
    localStorage: { getItem: k => stored.get(k), setItem: (k, v) => stored.set(k, v) },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 }, MutationObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame() {}, setTimeout() {} });
  window.MVLVocab.init();
  async function drop(files) {
    let prevented = false;
    await handlers.drop({ dataTransfer: { files }, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
  }
  const valid = { name: 'terms.json', text: async () => '{"schemaVersion":1,"entries":{"one":"two"}}' };
  await drop([valid]);
  const snapshot = [...stored.entries()];
  await drop([{ name: 'notes.txt' }]);
  await drop([{ name: 'bad.json', text: async () => 'invalid' }]);
  await drop([valid, valid]);
  assert.deepEqual([...stored.entries()], snapshot);
  await drop([valid]);
  assert.deepEqual(cues, [true, false, false, false, true]);
  assert.equal(notices.length, 3);
  assert.equal(cards.length, 2);
  assert.ok(cards.every(card => !card.innerHTML.includes('Level up')));
});
