import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../companion/renderer/shared/onboarding.js', import.meta.url), 'utf8');

function environment() {
  class Element {
    elements = new Map();
    events = {};
    classList = { add() {}, remove() {} };
    style = {};
    get firstElementChild() { return this.querySelector('first'); }
    querySelector(key) {
      if (!this.elements.has(key)) this.elements.set(key, new Element());
      return this.elements.get(key);
    }
    querySelectorAll() { return []; }
    addEventListener(key, fn) { this.events[key] = fn; }
    setAttribute() {}
    focus() {}
    remove() {}
  }
  const storage = new Map();
  let dialog;
  const context = { window: {}, localStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) },
    document: { createElement: () => new Element(), documentElement: new Element(), body: { append(el) { dialog = el; } } } };
  runInNewContext(source, context);
  return { create: context.window.MVLOnboarding.create, click: key => dialog.querySelector('[data-' + key + ']').events.click() };
}

test('required checks block completion, optional steps skip, and Settings resumes an unfinished run', async () => {
  const env = environment();
  let check, finished = 0;
  const options = { id: 'one', steps: [
    { id: 'welcome', info: true }, { id: 'check', render(_, ctx) { check = ctx; } }, { id: 'optional', optional: true }
  ], onFinish() { finished++; } };
  let wizard = env.create(options);
  wizard.startIfNeeded();
  await env.click('next');
  check.setResult('fail', 'Unavailable');
  await env.click('next');
  assert.equal(wizard.state().step, 1);
  await env.click('later');
  wizard = env.create(options);
  wizard.start(true);
  assert.equal(wizard.state().step, 1);
  check.setResult('ok', 'Verified');
  await env.click('next');
  await env.click('back');
  assert.equal(wizard.state().step, 1);
  await env.click('next');
  await env.click('skip');
  assert.equal(wizard.state().results.optional.status, 'skip');
  await env.click('next');
  assert.equal(finished, 1);
  assert.equal(wizard.isDone(), true);
});
