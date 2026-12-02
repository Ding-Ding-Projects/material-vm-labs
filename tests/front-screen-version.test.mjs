import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('each desktop entry loads the first-screen version consumer', () => {
  for (const role of ['manager', 'build', 'docs']) {
    assert.match(read('companion/renderer/' + role + '/index.html'), /shared\/tools-host\.js/);
  }
  assert.match(read('companion/renderer/shared/tools-host.js'), /tools\/records-provenance\.js/);
});

test('version line reads packaged source time and shows seconds with a timezone', async () => {
  const input = {version: '2.1.0', commitUtc: '2026-01-15T23:42:19Z', generatedUtc: '2026-02-20T00:00:00Z'};
  const window = {mvlDocs: {load: async () => input}};
  const document = {readyState: 'loading', addEventListener() {}};
  vm.runInNewContext(read('companion/renderer/shared/tools/records-provenance.js'), {window, document});
  const info = await window.MVLProvenance.load();
  assert.equal(info.updatedUtc, input.commitUtc);
  assert.match(window.MVLProvenance.text(info), /2\.1\.0.*Updated.*:\d{2}:19 UTC[+-]\d{2}:\d{2}/);
  assert.match(window.MVLProvenance.text({}), /unavailable/);
});

test('guest setup first screen reads both embedded build properties', () => {
  const project = read('guest-setup/MaterialVmLabsSetup.csproj');
  const code = read('guest-setup/MainWindow.xaml.cs');
  for (const key of ['LabVersion', 'SourceUpdated']) {
    assert.ok(project.includes('Include="' + key + '" Value="$(' + key + ')"'));
    assert.ok(code.includes('Value("' + key + '")'));
    assert.ok(read('scripts/build.ps1').includes('-p:' + key + '='));
  }
  assert.match(read('guest-setup/MainWindow.xaml'), /TextBlock x:Name="BuildDetails"/);
  assert.match(code, /BuildDetails\.Text =/);
});
