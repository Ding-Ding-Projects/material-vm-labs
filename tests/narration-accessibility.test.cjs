const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const path = require('node:path');

test('assistive technology silences samples and queued speech without changing voice preferences', async () => {
  let signal, reply;
  const calls = [];
  const voices = [{ lang: 'en-GB', voiceURI: 'en', localService: true }, { lang: 'zh-HK', voiceURI: 'hk', localService: true }];
  const window = {
    mvlSpeechAccess: {
      onChange(handler) { signal = handler; },
      active() { return new Promise(resolve => { reply = resolve; }); }
    },
    speechSynthesis: { getVoices: () => voices, speak: u => calls.push(u), cancel() {}, addEventListener() {} },
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } }
  };
  const source = fs.readFileSync(path.join(__dirname, '../companion/renderer/shared/narrator.js'), 'utf8');
  vm.runInNewContext(source, { window, document: { readyState: 'loading', addEventListener() {} }, setTimeout, clearTimeout });
  const narrator = window.MVLNarrator;
  narrator.timing(0, 0);
  assert.equal(narrator.say('info', 'Sample', { force: true }), false);
  signal(true);
  reply(false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(narrator.say('info', 'Sample', { force: true }), false);
  signal(false);
  narrator.setVoice('yue', 'en');
  assert.equal(narrator.resolve('yue').voiceURI, 'hk');
  narrator.setLang('yue');
  assert.equal(narrator.say('info', 'Hello'), false);
  assert.equal(narrator.say('info', 'Sample', { force: true }), true);
  assert.equal(calls[0].voice.voiceURI, 'hk');
  narrator.setOn(true);
  narrator.say('error', 'Pending');
  signal(true);
  assert.equal(narrator.pending().length, 0);
  assert.equal(narrator.enabled(), true);
});
