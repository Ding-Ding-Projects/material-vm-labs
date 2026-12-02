import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require('../companion/renderer/shared/tools/dev-tools-typegen.js');

test('generated JavaScript round trips nested data, field names and rejects an invalid edit', async () => {
  const text = '{"__proto__":{"ok":true},"items":[{"n":1}]}';
  const generated = engine.run({ samples:[text], lang:'javascript' });
  assert.equal(generated.ok, true);
  const model = await import('data:text/javascript;base64,' + Buffer.from(generated.code).toString('base64'));
  const parsed = model.fromJSON(text);
  assert.deepEqual(JSON.parse(model.toJSON(parsed)), JSON.parse(text));
  parsed.items[0].n = 'wrong';
  assert.throws(() => model.toJSON(parsed), /integer/);
  assert.throws(() => model.fromJSON('{}'), /Missing required/);
});

test('editor handles boolean schemas, compound constraints, numeric enums and bounded recursion', () => {
  const check = (text, schema) => engine.validate(engine.parse(text).node, schema);
  assert.deepEqual(check('1.0', {type:'integer', enum:[1]}), []);
  assert.equal(check('2', {anyOf:[true], enum:[1]}).length, 1);
  assert.deepEqual(check('{"b":1,"a":2}', {enum:[{a:2,b:1}]}), []);
  assert.deepEqual(check('{"x":1}', {properties:{x:false}})[0].path, ['x']);
  assert.match(check('1', {$ref:'#/$defs/X',$defs:{X:{$ref:'#/$defs/X'}}})[0].message,/limit/);
  assert.throws(() => engine.inspectSchema({properties:{unused:{pattern:'x'}}}), /Unsupported schema keyword/);
  assert.throws(() => engine.inspectSchema({$ref:'#/$defs/missing'}), /Unresolved/);
  assert.equal(engine.run({samples:Array(33).fill('1')}).ok, false);
});
