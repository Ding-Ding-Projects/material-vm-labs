import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cli = fileURLToPath(new URL('../scripts/regex-cli.cjs', import.meta.url));
function run(input, args = []) {
  const result = spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8', timeout: 6000, windowsHide: true });
  assert.ifError(result.error);
  return { status: result.status, body: JSON.parse(result.stdout) };
}
test('structured match includes actual engine version and whole-input offsets', () => {
  const { status, body } = run(JSON.stringify({ op: 'match', pattern: '^b', subject: 'a\r\nb', scope: 'line' }));
  assert.equal(status, 0); assert.equal(body.v8, process.versions.v8); assert.equal(body.result.matches[0].index, 3);
});
test('structured preview supports split, replace, explanation and empty results', () => {
  for (const [job, key, expected] of [
    [{ op: 'split', pattern: ',', subject: 'a,b' }, 'parts', ['a','b']],
    [{ op: 'replace', pattern: 'b', subject: 'abc', replacement: '$&!' }, 'result', 'ab!c'],
    [{ op: 'match', pattern: 'z', subject: 'abc' }, 'matches', []]
  ]) { const r = run(JSON.stringify(job)); assert.equal(r.status, 0); assert.deepEqual(r.body.result[key], expected); }
  assert.equal(run('{"op":"explain","pattern":"abc"}').body.result.tree.raw, 'abc');
});
test('invalid JSON, unknown fields, invalid flags and positional arguments have exit 2', () => {
  for (const [input,args] of [['{',[]],['{"op":"match","pattern":"a","subject":"abc","path":"ignored"}',[]],['{"op":"match","pattern":"a","subject":"abc","flags":"ii"}',[]],['',['extra']]]) {
    const r = run(input,args); assert.equal(r.status,2); assert.equal(r.body.ok,false);
  }
});
test('input, matches and result caps report resource exit 3', () => {
  const cases = [' '.repeat(16385), JSON.stringify({ op:'match',pattern:'.', flags:'g',subject:'x'.repeat(129) }),
    JSON.stringify({op:'replace',pattern:'x',flags:'g',subject:'x'.repeat(128)+'y'.repeat(1800),replacement:"$'"})];
  for (const input of cases) { const r=run(input);assert.equal(r.status,3);assert.equal(r.body.ok,false); }
});
