import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const A = require('../companion/renderer/shared/actions-disabled.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('a disabled repository, organization and user each reveal the right account and scope', () => {
  const repo = A.detect('HTTP 422: Actions is disabled for this repository.', 'gh api repos/octo-lab/widgets/actions/runners/registration-token');
  assert.equal(repo.scope, 'Repository'); assert.equal(repo.account, 'octo-lab/widgets'); assert.equal(repo.status, 422);
  assert.equal(repo.settingsUrl, 'https://github.com/octo-lab/widgets/settings/actions');
  const org = A.detect('GitHub Actions is disabled for this organization', 'Register runner for octo-org/api');
  assert.equal(org.scope, 'Organization'); assert.equal(org.account, 'octo-org');
  assert.equal(org.settingsUrl, 'https://github.com/organizations/octo-org/settings/actions');
  const user = A.detect('422 Unprocessable Entity: Actions has been disabled for this user.');
  assert.equal(user.scope, 'User account'); assert.equal(user.account, 'Your GitHub account');
  assert.equal(user.settingsUrl, 'https://github.com/settings/actions');
});

test('a bad-input 422 and other errors stay ordinary', () => {
  assert.equal(A.detect('HTTP 422: Validation Failed: name already exists on this account'), null);
  assert.equal(A.detect('HTTP 422: Unprocessable Entity'), null);
  assert.equal(A.detect('Actions is enabled for this repository'), null);
  assert.equal(A.detect(''), null);
});

test('no token or secret ever reaches the reveal', () => {
  const m = A.detect('Actions is disabled for this repository. Authorization: Bearer ghp_abcdefghijklmnopqrstuvwxyz0123456789 token github_pat_11ABCDEFG0123456789_abcdefghijklmnop', 'octo/r');
  assert.ok(m); assert.doesNotMatch(m.message, /ghp_|github_pat_|abcdefghijklmnopqrstuvwxyz0123456789/);
  assert.doesNotMatch(A.redact('use ghp_0123456789abcdefghij0123456789abcd now'), /ghp_/);
});

test('motion stopped goes straight to the card; the card stays until dismissed', () => {
  const css = read('companion/renderer/shared/actions-disabled.css');
  for (const g of [':not([data-motion="off"])', ':not([data-reduce-motion="true"])', ':not([data-adhd-low-stimulation="on"])']) assert.ok(css.includes(g));
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  const js = read('companion/renderer/shared/actions-disabled.js');
  assert.match(js, /if \(still\(\)\) reveal\(\); else/);
  assert.doesNotMatch(js, /setTimeout\(close/, 'nothing closes the card by itself');
});

test('every app loads it and errors from notifications and toasts reach it', () => {
  for (const app of ['manager', 'build', 'docs']) {
    const html = read(`companion/renderer/${app}/index.html`);
    assert.ok(html.indexOf('../shared/actions-disabled.js') > 0 && html.indexOf('../shared/actions-disabled.js') < html.indexOf('../shared/notify.js'), app);
    assert.match(html, /actions-disabled\.css/);
  }
  assert.match(read('companion/renderer/shared/notify.js'), /MVLActionsDisabled\.check/);
  assert.match(read('companion/renderer/shared/common.js'), /MVLActionsDisabled\.check/);
  const ctx = { window: {} };
  vm.runInNewContext(read('companion/renderer/shared/i18n-zh-hk.js'), ctx);
  const P = ctx.window.MVLI18nZhHK.phrases;
  for (const p of ['GitHub Actions is disabled', 'Open the Actions settings', 'Copy the address', 'What was being done', 'Scope', 'Checking what GitHub said']) assert.ok(P[p], p);
});
