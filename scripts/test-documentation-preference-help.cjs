const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const path = require('node:path');
const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const inventory = ['theme', 'textSize', 'motion'];

test('the documentation colour, text and motion preferences explain their real storage state', () => {
  const html = source('site/pages/settings.html');
  const dictionary = source('companion/renderer/shared/i18n-zh-hk.js');
  const storage = new Map();
  let unavailable = false;
  const notes = inventory.map(settingSource => ({
    dataset: { settingSource },
    replaceChildren(first, space, second) { this.text = first.textContent + space + second.textContent; }
  }));
  const buttons = inventory.map(resetSetting => ({
    dataset: { resetSetting },
    addEventListener(type, fn) { this.click = fn; }
  }));
  const doc = {
    body: { dataset: {} }, documentElement: { style: {}, setAttribute() {}, removeAttribute() {} },
    querySelector() { return null; },
    querySelectorAll(s) { return s === '[data-setting-source]' ? notes : s === '[data-reset-setting]' ? buttons : []; },
    createElement() { return {}; }
  };
  const ctx = { window: {}, document: doc, matchMedia: () => ({ addEventListener() {} }),
    localStorage: { getItem: k => storage.get(k), setItem(k, v) { if (unavailable) throw Error(); storage.set(k,v); } } };
  const boot = source('site/assets/app.js').split('// ---------- tabs ----------')[0] + '})();';
  vm.runInNewContext(boot, ctx);
  for (const [i, key] of inventory.entries()) {
    assert.ok(html.includes('data-setting-source="' + key + '"'));
    assert.ok(html.includes('data-reset-setting="' + key + '"'));
    const explanation = html.split('data-setting="' + key + '"')[1].match(/<details><summary>How this works<\/summary><p>(.*?)<\/p>/)[1];
    assert.ok(dictionary.includes(JSON.stringify(explanation)));
    assert.match(notes[i].text, /Using the built-in choice/);
  }
  ctx.window.MVLSettings.set('theme', 'dark', true);
  assert.match(notes[0].text, /saved in this browser/);
  assert.match(notes[1].text, /built-in choice/);
  vm.runInNewContext(boot, ctx);
  assert.equal(ctx.window.MVLSettings.get().theme, 'dark');
  buttons[0].click();
  assert.equal(ctx.window.MVLSettings.get().theme, 'system');
  assert.deepEqual(JSON.parse(storage.get('mvl-site-settings')), {});
  unavailable = true;
  ctx.window.MVLSettings.set('motion', 'reduced', true);
  assert.match(notes[2].text, /storage unavailable/);
});
