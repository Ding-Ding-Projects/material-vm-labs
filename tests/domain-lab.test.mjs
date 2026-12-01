// Domain lab bridge: every operation is an allow-listed argument array, and passwords never become arguments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { buildArgs } = require('../companion/src/shared/mvl-cli.js');

const refuses = (op, p) => assert.throws(() => buildArgs(op, p), undefined, `${op} should refuse ${JSON.stringify(p)}`);

test('dc builds a fixed argument array and sends the password on standard input', () => {
  const a = buildArgs('dc', { name: 'dc-1', domain: 'corp.lab.test', secret: 'Lab-Pass-2026' });
  assert.deepEqual(a, ['dc', 'dc-1', '--domain', 'corp.lab.test', '--edition', 'desktop', '--password-stdin']);
  assert.ok(!a.includes('Lab-Pass-2026'));
  assert.deepEqual(buildArgs('dc', { name: 'dc-1', domain: 'lab.test', randomPassword: true }).slice(-1), ['--random-password']);
});

test('dc refuses names the forest check would refuse, and a missing password', () => {
  for (const domain of ['local', 'lab.123', '-a.test', 'a..test', 'corp.lab.test;calc', 'a b.test']) refuses('dc', { name: 'dc-1', domain, secret: 'x' });
  refuses('dc', { name: 'dc-1', domain: 'lab.test' });
  refuses('dc', { name: 'dc-1', domain: 'lab.test', secret: 'x', netbios: 'ABCDEFGHIJKLMNOP' });
  refuses('dc', { name: 'dc-1', domain: 'lab.test', secret: 'x', ip: '1.2.3.4/8' });
});

test('member joins a named domain controller and refuses odd names', () => {
  assert.deepEqual(buildArgs('member', { parent: 'dc-1', name: 'ws-01', user: 'alice' }), ['member', 'dc-1', 'ws-01', '--user', 'alice']);
  assert.ok(buildArgs('dc', { name: 'dc-1', domain: 'corp.lab.test', randomPassword: true, golden: true }).includes('--golden'));
  refuses('dc', { name: 'dc-1', domain: 'corp.lab.test', randomPassword: true, golden: true, iso: 'C:\\x.iso' });
  assert.ok(!buildArgs('dc', { name: 'dc-1', domain: 'corp.lab.test', randomPassword: true }).includes('--golden'));
  assert.deepEqual(buildArgs('client', { name: 'ws-01' }), ['client', 'ws-01']);
  refuses('client', { name: 'ws-01; del' });
  refuses('member', { parent: 'dc-1', name: 'ws 01' });
  refuses('member', { parent: 'dc-1', name: 'ws-01', user: 'CORP\\alice' });
});

test('user operations need a password for add and reset, and never put it in the arguments', () => {
  const a = buildArgs('user-add', { name: 'dc-1', sam: 'alice', first: 'Alice', last: 'Ng', groups: ['Domain Admins'], mustChange: true, secret: 'Lab-Pass-2026' });
  assert.deepEqual(a, ['user-add', 'dc-1', '--sam', 'alice', '--first', 'Alice', '--last', 'Ng', '--groups', 'Domain Admins', '--must-change']);
  assert.ok(!a.includes('Lab-Pass-2026'));
  refuses('user-add', { name: 'dc-1', sam: 'alice' });
  refuses('user-reset', { name: 'dc-1', sam: 'alice' });
  assert.deepEqual(buildArgs('user-disable', { name: 'dc-1', sam: 'alice' }), ['user-disable', 'dc-1', '--sam', 'alice']);
  refuses('user-add', { name: 'dc-1', sam: 'alice', first: 'Al;ice', secret: 'x' });
  refuses('user-add', { name: 'dc-1', sam: 'a/b', secret: 'x' });
  refuses('user-add', { name: 'dc-1', sam: 'alice', groups: ['Admins;calc'], secret: 'x' });
});
