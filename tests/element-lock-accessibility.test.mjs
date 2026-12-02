import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../companion/renderer/shared/tools/safety-tools-locks.js', import.meta.url), 'utf8');

test('persisted layout lock restores keyboard access and preserves the original accessible description', () => {
  const attributes = new Map([['aria-description', 'Current display scale'], ['aria-disabled', 'false'], ['tabindex', '-1']]);
  const element = {
    tabIndex: -1, dataset: {}, closest: () => null,
    getAttribute: name => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: name => attributes.delete(name)
  };
  let mounted = true;
  const safety = { store: { get: () => [{ id: 'scale', selector: '#scale', policy: 'pin' }] } };
  const document = {
    documentElement: {}, addEventListener() {},
    querySelectorAll(selector) {
      if (selector === '#scale') return mounted ? [element] : [];
      return element.dataset.mvlLocked ? [element] : [];
    }
  };
  vm.runInNewContext(source, {
    window: { MVLSafety: safety, MVLSafetyCore: {}, MVLTools: { register() {} } },
    document, MutationObserver: class { observe() {} }, setInterval() {}
  });
  assert.equal(element.dataset.mvlLocked, 'scale');
  assert.equal(attributes.get('tabindex'), '0');
  assert.equal(attributes.get('aria-disabled'), 'true');
  safety.locks.apply();
  assert.equal(attributes.get('aria-description'), 'Current display scale Locked with a toy lock. Activate to unlock.');
  mounted = false;
  safety.locks.apply();
  assert.equal(attributes.get('tabindex'), '-1');
  assert.equal(attributes.get('aria-disabled'), 'false');
  assert.equal(attributes.get('aria-description'), 'Current display scale');
  assert.equal(element.dataset.mvlLocked, undefined);
});
