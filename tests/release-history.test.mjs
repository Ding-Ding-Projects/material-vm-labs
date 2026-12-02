import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('release entries retain their date and a traceable source in offline copies', () => {
  const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  const sections = changelog.split(/^## /m).slice(1).filter(section => !section.split('\n')[0].includes('(unreleased)'));
  const versions = new Set();
  assert.ok(sections.length >= 19);
  for (const section of sections) {
    const heading = /^(\S+) \((\d{4}-\d{2}-\d{2})\)/.exec(section);
    assert.ok(heading, 'Release headings carry the published UTC date');
    assert.ok(!versions.has(heading[1]), 'Release versions are unique');
    versions.add(heading[1]);
    assert.match(section, /\[([a-f0-9]{40})\]\(https:\/\/github\.com\/Ding-Ding-Projects\/material-vm-labs\/commit\/\1\)/);
  }
});
