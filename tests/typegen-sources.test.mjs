// The type generator reads JSON Schema, TypeScript and GraphQL as typed sources and writes every
// one of its nine languages from them. Engine tests in Node, then the panel in a browser.
// Run: node --test tests/typegen-sources.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = require('../companion/renderer/shared/tools/dev-tools-typegen.js');
let playwright;
for (const name of ['playwright', 'playwright-core']) { try { playwright = require(name); break; } catch { /* next */ } }

const SCHEMA = JSON.stringify({ title: 'Machine', type: 'object', required: ['name', 'memoryGb'], properties: {
  name: { type: 'string' }, hypervisor: { enum: ['vmware', 'virtualbox'] }, memoryGb: { type: 'integer' }, created: { type: 'string', format: 'date-time' },
  tags: { type: 'array', items: { type: 'string' } }, owner: { $ref: '#/$defs/Person' }, meta: { type: 'object', additionalProperties: { type: 'number' } },
  note: { type: ['string', 'null'] }, size: { anyOf: [{ type: 'integer' }, { type: 'string' }] } }, $defs: { Person: { type: 'object', required: ['login'], properties: { login: { type: 'string' } } } } });
const TS = 'export interface Machine extends Base {\n  name: string;\n  hypervisor: "vmware" | "virtualbox";\n  memoryGb: number;\n  tags?: string[];\n  owner: Person | null;\n  meta: Record<string, number>;\n  os: Os;\n}\ninterface Base { id: string }\ninterface Person { login: string }\nenum Os { Windows = "windows", Ubuntu = "ubuntu" }\n';
const GQL = 'type Machine {\n  name: String!\n  memoryGb: Int!\n  tags: [String!]\n  os: Os!\n  owner: Person\n}\ntype Person { login: ID! }\nenum Os { WINDOWS UBUNTU }\ntype Query { machine(id: ID!): Machine }\n';
const props = (ir, cls) => Object.fromEntries(ir.classes.find((c) => c.name === cls).props.map((p) => [p.key, p]));

test('JSON Schema: required, enums, formats, $ref, maps, nullable and unions', () => {
  const r = T.fromJsonSchema(SCHEMA); assert.ok(r.ok);
  assert.deepEqual(r.ir.classes.map((c) => c.name), ['Machine', 'Person']);
  const p = props(r.ir, 'Machine');
  assert.equal(p.name.optional, false); assert.equal(p.tags.optional, true);
  assert.deepEqual([p.memoryGb.type.k, p.created.type.format, p.owner.type.ref, p.meta.type.k, p.meta.type.values.k], ['int', 'date-time', 'Person', 'map', 'float']);
  assert.equal(p.note.type.nullable, true); assert.equal(p.size.type.k, 'union');
  assert.deepEqual(r.ir.enums, [{ name: 'Hypervisor', values: ['vmware', 'virtualbox'] }]);
});

test('TypeScript: extends, optional members, string unions, enums, Record and nullable references', () => {
  const r = T.fromTypeScript(TS); assert.ok(r.ok);
  const p = props(r.ir, 'Machine');
  assert.deepEqual(Object.keys(p), ['id', 'name', 'hypervisor', 'memoryGb', 'tags', 'owner', 'meta', 'os']);
  assert.equal(p.tags.optional, true); assert.equal(p.owner.type.nullable, true); assert.equal(p.meta.type.k, 'map');
  assert.deepEqual(r.ir.enums.map((e) => [e.name, e.values]), [['Hypervisor', ['vmware', 'virtualbox']], ['Os', ['windows', 'ubuntu']]]);
});

test('GraphQL: non-null, lists, enums, and Query skipped', () => {
  const r = T.fromGraphQL(GQL); assert.ok(r.ok);
  assert.deepEqual(r.ir.classes.map((c) => c.name), ['Machine', 'Person']);
  const p = props(r.ir, 'Machine');
  assert.equal(p.name.type.nullable, false); assert.equal(p.tags.type.nullable, true); assert.equal(p.tags.type.items.nullable, false);
  assert.equal(p.owner.type.nullable, true); assert.equal(p.memoryGb.type.k, 'int');
});

test('every source writes every language, and the header names the source', () => {
  for (const [kind, src, name] of [['schema', SCHEMA, 'JSON Schema'], ['typescript', TS, 'TypeScript declaration'], ['graphql', GQL, 'GraphQL schema']]) {
    for (const l of T.LANGUAGES) { const r = T.run({ kind, samples: [src], lang: l.id }); assert.ok(r.ok, kind + ' ' + l.id); assert.ok(r.code.length > 40); }
    assert.match(T.run({ kind, samples: [src], lang: 'typescript' }).code, new RegExp('from a ' + name));
  }
  assert.match(T.run({ samples: ['{"a":1}'], lang: 'typescript' }).code, /from 1 JSON sample\./, 'JSON samples keep their wording');
});

test('errors give a line and column and never throw', () => {
  for (const [kind, src, re] of [['typescript', 'interface X {\n  a string\n}', /Expected ":"/], ['graphql', 'type X { a String }', /Expected ":"/], ['schema', '{"type":', /Expected a value/], ['schema', '{"$ref":"http://x/y"}', /Only local references/], ['typescript', 'const a = 1', /Expected interface, type or enum/]]) {
    const r = T.run({ kind, samples: [src] }); assert.equal(r.ok, false, kind);
    assert.match(r.errors[0].message, re); assert.ok(r.errors[0].line >= 1 && r.errors[0].col >= 1);
  }
  assert.equal(T.run({ kind: 'graphql', samples: [' '] }).empty, true);
});

const MOCK = `(function(){const ok=(d)=>Promise.resolve(d);
window.mvl={settings:()=>ok({stateRoot:'',theme:'light',reduceMotion:false,repo:'bundled'}),setSettings:(p)=>ok(p),recovered:()=>ok([]),dismissRecovered:()=>ok(true),cancel:()=>ok(true),receipts:()=>ok({receipts:[],dir:''}),metas:()=>ok({}),mediaInfo:()=>ok({dir:'',receipts:[],files:[]}),copy:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},ghStatus:()=>ok({ok:false}),runnerLive:()=>ok({}),ghRepos:()=>ok({ok:true,repos:[]}),run:(op)=>ok(op==='ls'?{ok:true,data:[]}:{ok:true,data:{}})};
window.mvlDocs={load:()=>ok({version:'0.1.0',docs:[]}),openExternal:()=>ok(true)};
window.mvlBuild={info:()=>ok({repo:'',running:null}),start:()=>ok({ok:true}),cancel:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},onState:()=>{}};
window.mvlDimsum={pick:()=>ok(null)};
try{localStorage.setItem('mvl.onboarding.manager','{"v":1,"done":true,"step":0,"results":{},"data":{}}')}catch{}})();`;

test('the panel switches source kind, generates from it and shows errors with a line', { skip: !playwright, timeout: 180000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.addInitScript(MOCK);
    await p.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
    await p.waitForFunction(() => !!window.MVLTools, null, { timeout: 30000 });
    // Only errors from the generator count: the manager's own bridges are mocked thinly here.
    errors.length = 0;
    await p.evaluate(() => window.MVLTools.open('type-generator'));
    const host = p.locator('dialog.tools-host');
    await host.locator('[data-dt-kind]').waitFor();
    assert.deepEqual(await host.locator('[data-dt-kind] option').evaluateAll((os) => os.map((o) => [o.value, o.disabled])), [['json', false], ['schema', false], ['typescript', false], ['graphql', false]]);
    await host.locator('[data-dt-kind]').selectOption('graphql');
    await host.locator('[data-dt-typed]').waitFor({ state: 'visible' });
    assert.equal(await host.locator('[data-dt-json-only]').isHidden(), true);
    await host.locator('[data-dt-lang]').selectOption('csharp');
    await p.waitForFunction(() => /public class Machine/.test(document.querySelector('dialog.tools-host [data-dt-code]').textContent));
    assert.match(await host.locator('[data-dt-insp]').textContent(), /Read from the GraphQL source/);
    await host.locator('[data-dt-src]').fill('type X { a String }');
    await p.waitForFunction(() => /Line 1, column \d+: Expected ":"/.test(document.querySelector('dialog.tools-host [data-dt-src-err]').textContent));
    await host.locator('[data-dt-starter]').click();
    await p.waitForFunction(() => /public class Machine/.test(document.querySelector('dialog.tools-host [data-dt-code]').textContent));
    await p.waitForTimeout(400);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('mvl.devtools.typegen') || 'null'));
    assert.equal(saved && saved.kind, 'graphql', 'the chosen source kind is remembered');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
