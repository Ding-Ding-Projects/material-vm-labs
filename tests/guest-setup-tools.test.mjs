// The guest tools installer and the guest Setup app: honest per-tool reasons, network wait, fallback
// routes, retry of only what did not install, and the owner's personal wording carried host -> guest.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const { buildArgs } = require('../companion/src/shared/mvl-cli.js');
const { normalizeGuestWording } = require('../companion/src/shared/guest-wording.js');

const tools = read('src/MaterialVmLabs/Guest/guest-tools.ps1');

test('a failed tool records its real reason, never only a pointer to the log', () => {
  assert.doesNotMatch(tools, /see \$log/i);
  assert.doesNotMatch(tools, /detail = "[^"]*see [^"]*\$log/i);
  assert.match(tools, /\$it\.detail = Format-MvlReason \$script:trail/);
  assert.match(tools, /\$it\.exitCode = \$script:code/);
  assert.match(tools, /\$it\.output = \(@\(Get-MvlMeaningfulLines \$script:out 12 300\) -join/);
  // Output is redacted before it is stored.
  assert.match(tools, /\$l = Protect-MvlLine \$l/);
});

test('the installer waits for the real download hosts with a bounded backoff before installing', () => {
  for (const host of ['community.chocolatey.org', 'github.com', 'registry.npmjs.org']) assert.ok(tools.includes(`'${host}'`), host);
  assert.match(tools, /function Wait-Network\(\[int\]\$Minutes = 10\)/);
  assert.match(tools, /\$network\.status = 'waiting'/);
  assert.match(tools, /'waiting for the network'/);
  assert.match(tools, /Start-Sleep -Seconds \(Get-MvlNetworkBackoff \$attempt\)/);
  // The wait comes before the first install.
  assert.ok(tools.indexOf('$netOk = Wait-Network') < tools.indexOf("Step 'choco'"));
});

test('git, Node.js and the GitHub CLI fall back to winget and then the vendors own signed installers', () => {
  for (const s of [
    "Install-WithWinget 'Git.Git'", "Install-WithWinget 'OpenJS.NodeJS.LTS'", "Install-WithWinget 'GitHub.cli'",
    'https://api.github.com/repos/git-for-windows/git/releases/latest',
    'https://nodejs.org/dist/index.json', 'SHASUMS256.txt',
    'https://api.github.com/repos/cli/cli/releases/latest',
    "$s.Status -ne 'Valid'", '/VERYSILENT', '/qn /norestart',
  ]) assert.ok(tools.includes(s), s);
  assert.match(tools, /Install-Chain 'git' @\(\{ Install-WithChoco 'git' \}, \{ Install-WithWinget 'Git\.Git' \}, \{ Install-GitFromVendor \}\)/);
  // Every downloaded vendor installer is signature-checked before it runs.
  for (const fn of ['Install-GitFromVendor', 'Install-NodeFromVendor', 'Install-GhFromVendor']) {
    const body = tools.slice(tools.indexOf(`function ${fn}`), tools.indexOf('\n}\n', tools.indexOf(`function ${fn}`)));
    assert.ok(body.indexOf('Test-Signed') > 0 && body.indexOf('Test-Signed') < body.indexOf('Invoke-Installer'), fn);
  }
});

test('a tool installed but not yet on this session PATH is found in its install folder', () => {
  for (const p of ['Git\\cmd\\git.exe', 'nodejs\\node.exe', 'GitHub CLI\\gh.exe', 'chocolatey\\bin\\choco.exe']) assert.ok(tools.includes(p), p);
  assert.match(tools, /\[Environment\]::GetEnvironmentVariable\('Path', 'Machine'\)/);
  assert.match(tools, /foreach \(\$p in Get-MvlKnownToolPaths \$Key\)/);
});

test('a dependent tool is blocked by its failed prerequisite and a retry only works on what did not install', () => {
  assert.match(tools, /\$script:Needs = @\{ cli = @\('node'\) \}/);
  assert.match(tools, /\$it\.status = 'blocked'; \$it\.detail = "blocked: needs/);
  // Present tools are recorded as done and skipped before any install runs.
  const step = tools.slice(tools.indexOf('function Step('));
  assert.ok(step.indexOf("$it.status = 'done'") < step.indexOf("$it.status = 'running'"));
  assert.match(tools, /status -in @\('failed', 'blocked'\)/);
});

test('the installer can be loaded for tests without running anything, and stays Windows PowerShell 5.1', () => {
  assert.match(tools, /\[switch\]\$DefineOnly/);
  assert.ok(tools.indexOf('if ($DefineOnly) { return }') < tools.indexOf('Start-Transcript'));
  assert.doesNotMatch(tools, /\?\?|\?\.|&&|\|\|/); // no PowerShell 7 operators
  assert.doesNotMatch(tools, /auth\.json|hosts\.yml|GH_TOKEN|OPENAI_API_KEY|--with-token|password/i);
});

// ---------------------------------------------------------------- personal wording, host side

function loadVocab() {
  const window = {};
  const store = new Map();
  const ctx = vm.createContext({ window, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, console });
  vm.runInContext(read('companion/renderer/shared/vocab.js'), ctx);
  return { v: window.MVLVocab, store, window };
}

test('a lowercase word is never replaced in capitals because the file also has a capitalised form', () => {
  const { v } = loadVocab();
  v._activate({ Refused: 'Declined', REFUSED: 'DECLINED' });
  assert.equal(v.translate('Vocabulary file refused: bad'), 'Vocabulary file declined: bad');
  assert.equal(v.translate('Refused, nothing changed'), 'Declined, nothing changed');
  assert.equal(v.translate('REFUSED'), 'DECLINED');
  v._activate({ REFUSED: 'DECLINED', VM: 'lab box' });
  assert.equal(v.translate('file refused. vm VM'), 'file declined. lab box lab box');
  v._activate({ refused: 'declined' });
  assert.equal(v.translate('Refused and refused'), 'Declined and declined');
});

test('the applied wording is offered to a new machine only as validated JSON', () => {
  const { v, store, window } = loadVocab();
  assert.equal(v.forGuest(), null);
  store.set('mvl-personal-vocabulary', JSON.stringify({ schemaVersion: 1, entries: { machine: 'box' }, name: 'w.json', at: '2026-12-03T00:00:00Z' }));
  assert.equal(v.forGuest(), '{"schemaVersion":1,"entries":{"machine":"box"}}');
  window.MVLSchool = { active: () => true };
  assert.equal(v.forGuest(), null, 'School mode suspends personal wording, so none is sent');
});

test('mvl new carries the wording on standard input only, for a Windows machine made for you', () => {
  const wording = JSON.stringify({ schemaVersion: 1, entries: { machine: 'box' } });
  const a = buildArgs('new', { name: 'w1', for: 'you', os: 'windows', wording });
  assert.equal(a.at(-1), '--wording-stdin');
  assert.ok(!a.some((x) => x.includes('box')), 'the wording never appears in the arguments');
  assert.ok(!buildArgs('new', { name: 'w1', for: 'you' }).includes('--wording-stdin'));
  assert.throws(() => buildArgs('new', { name: 'w1', for: 'agent', wording }));
  assert.throws(() => buildArgs('new', { name: 'w1', for: 'you', os: 'ubuntu', wording }));
  assert.throws(() => buildArgs('new', { name: 'w1', for: 'you', wording: '{"schemaVersion":2,"entries":{"a":"b"}}' }));
});

test('guest wording follows the same validation as the apps', () => {
  assert.equal(normalizeGuestWording('{"entries":{"a":"b"},"schemaVersion":1,"name":"x"}'), '{"schemaVersion":1,"entries":{"a":"b"}}');
  for (const bad of ['[]', 'nope', '{"schemaVersion":1}', '{"schemaVersion":1,"entries":{}}', '{"schemaVersion":1,"entries":{"a":1}}',
    '{"schemaVersion":1,"entries":{" ":"b"}}', '{"schemaVersion":1,"entries":{"a":"b\\u0007"}}', 'x'.repeat(2 * 1024 * 1024 + 1)]) {
    assert.throws(() => normalizeGuestWording(bad), undefined, bad.slice(0, 40));
  }
});

test('the seed carries the wording as one string, written as UTF-8, and never into the machine state', () => {
  const unattend = read('src/MaterialVmLabs/Private/Unattend.ps1');
  assert.match(unattend, /if \(\$WordingJson -and \$owner -eq 'you'\) \{ \$seedData\['wording'\] = \$WordingJson \}/);
  assert.match(unattend, /mvl\\seed\.json'\) -Encoding UTF8/);
  assert.doesNotMatch(unattend, /seed\.json'\) -Encoding ASCII/);
  const machines = read('src/MaterialVmLabs/Private/Machines.ps1');
  assert.doesNotMatch(machines.slice(machines.indexOf('$state = [pscustomobject]@{'), machines.indexOf('Save-MvlState $state')), /wording/i);
  const mvl = read('src/mvl.ps1');
  assert.match(mvl, /Has-Flag 'wording-stdin'\) \{ \$wording = \[Console\]::In\.ReadLine\(\)/);
  const firstlogon = read('src/MaterialVmLabs/Guest/firstlogon.ps1');
  assert.match(firstlogon, /if \(\$seed\.tools -or \$seed\.owner -eq 'you'\)/);
  assert.doesNotMatch(firstlogon, /Write-Output[^\n]*wording/i);
});

// ---------------------------------------------------------------- the guest Setup app

test('the Setup app applies the seed wording to every visible string and shows each reason in full', () => {
  const lang = read('guest-setup/Localization/SetupLanguage.cs');
  assert.match(lang, /public static string Text\(string english\) => Wording\.Apply\(Localize\(english\)\);/);
  assert.match(lang, /Wording\.Apply\(string\.Format\(/);
  assert.match(read('guest-setup/App.xaml.cs'), /Wording\.LoadFromSeed\(\);/);
  const vmSrc = read('guest-setup/ViewModels/MainViewModel.cs');
  assert.doesNotMatch(vmSrc, /Trim\(Text\("failed"\)/, 'a failure reason is never cut to 60 characters');
  assert.match(vmSrc, /Detail = FailureText\(it\)/);
  const xaml = read('guest-setup/MainWindow.xaml');
  assert.match(xaml, /Text="\{Binding Detail, Mode=OneWay\}"/);
  assert.match(xaml, /Style="\{StaticResource SelectableText\}"/);
  assert.match(read('guest-setup/App.xaml'), /<Setter Property="IsReadOnly" Value="True"\/>[\s\S]*<Setter Property="TextWrapping" Value="Wrap"\/>/);
  for (const icon of ['Done', 'Failed', 'Blocked', 'Running', 'Network', 'Waiting']) assert.match(read('guest-setup/ViewModels/Basics.cs'), new RegExp(`public static readonly Geometry ${icon} =`));
});

test('the Setup app uses the soft glass Lagoon cyan look', () => {
  const app = read('guest-setup/App.xaml');
  assert.match(app, /x:Key="PrimaryContainer" Color="#0B7DA3"/);
  assert.doesNotMatch(app + read('guest-setup/ViewModels/Basics.cs'), /6750A4|CFBCFF/i);
  assert.match(read('guest-setup/MainWindow.xaml'), /x:Name="ColorField"/);
  assert.match(read('guest-setup/MainWindow.xaml.cs'), /if \(!Motion\.On\) return;/);
});

test('every new Setup string has a Cantonese translation', () => {
  const zh = JSON.parse(read('guest-setup/Localization/zh-HK.json').replace(/^﻿/, ''));
  for (const k of ['Blocked', 'blocked', 'blocked: needs {0}', 'Waiting for the network', 'waiting for the network', 'Network', 'not reachable',
    'Exit code {0}.', 'Installed with {0}.', 'Last lines of its output:', 'Retry what did not install',
    'Blocked: needs {0}, which did not install. Retry installs it first.']) assert.ok(zh[k], k);
  const src = read('guest-setup/ViewModels/MainViewModel.cs') + read('guest-setup/ViewModels/Basics.cs');
  for (const m of src.matchAll(/\b(?:Text|Format)\("((?:[^"\\]|\\.)+)"/g)) {
    const key = m[1].replace(/\\\\/g, '\\');
    if (/^[\s\\n]*$/.test(key)) continue;
    assert.ok(zh[key], `missing Cantonese for: ${key}`);
  }
});

const dotnet = spawnSync('dotnet', ['--version'], { encoding: 'utf8' });
test('the guest Setup wording rules match the host (C#, any OS)', { skip: dotnet.status !== 0 ? 'the .NET SDK is not installed' : false, timeout: 240000 }, () => {
  const r = spawnSync('dotnet', ['run', '--project', 'tests/guest-setup-wording'], { cwd: root, encoding: 'utf8', timeout: 230000 });
  assert.equal(r.status, 0, (r.stdout || '') + (r.stderr || ''));
  assert.match(r.stdout, /ALL PASS/);
});
