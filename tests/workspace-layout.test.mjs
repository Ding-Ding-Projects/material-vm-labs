import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const {decode, reconcileCompact} = createRequire(import.meta.url)('../companion/renderer/shared/workspace-layout.js');
const destinations = new Map([['article', {title: 'Local article'}], ['build', {title: 'Build'}]]);
function saved(views = ['article', 'build']) {
  return {version: 1, layout: {grid: {width: 1280, height: 720, orientation: 'HORIZONTAL',
    root: {type: 'branch', data: [{type: 'leaf', size: 640, data: {id: 'group', views, activeView: views[0]}}]}},
    activeGroup: 'group', panels: {}}, pinned: ['build'], locked: []};
}

test('portable layouts retain orientation and pins and list unavailable destinations', () => {
  const result = decode(saved(['article','foreign','build']), destinations);
  assert.deepEqual(result.missing, ['foreign']);
  assert.deepEqual(result.layout.grid.root.data[0].data.views, ['article','build']);
  assert.equal(result.layout.grid.root.data[0].size, 640);
  assert.deepEqual(result.pinned, ['build']);
});

test('restore rebuilds locally-owned panels without URLs, component parameters or drafts', () => {
  const input = saved();
  input.layout.panels.article = { id: 'article', title: 'Wrong', contentComponent: 'untrusted', params: {draft: 'private text'} };
  input.layout.popoutGroups = [{ url: 'https://example.invalid/' }];
  const out = decode(input, destinations);
  assert.equal(out.layout.panels.article.title, 'Local article');
  assert.equal(out.layout.panels.article.contentComponent, 'destination');
  assert.equal(out.layout.panels.article.params, undefined);
  assert.equal(out.layout.popoutGroups, undefined);
});

test('malformed, duplicate, unknown-only and oversized layouts are rejected', () => {
  for (const input of [null, {}, saved(['article','article']), saved(['foreign']), saved(['__proto__']), saved(Array(1300).fill('article'))]) {
    assert.throws(() => decode(input, destinations));
  }
  const tooDeep = saved(); let node = tooDeep.layout.grid.root;
  for (let i = 0; i < 32; i++) { node.data = [{type: 'branch', data: []}]; node = node.data[0]; }
  assert.throws(() => decode(tooDeep, destinations));
});

test('a legacy project migrates once and newly offered tabs open without reviving closed tabs', () => {
  const data = new Map();
  const localStorage = {getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,v)};
  const context = vm.createContext({window: {}, localStorage});
  vm.runInContext(readFileSync(new URL('../companion/renderer/shared/tabs.js', import.meta.url),'utf8'), context);
  const {store} = context.window.MVLTabs;
  const legacy = store('manager', ['inventory','settings']);
  legacy.close('settings');
  const owner = store('manager:first', ['inventory','settings'], 'manager');
  assert.equal(owner.isOpen('settings'), false);
  const added = store('manager:first', ['inventory','settings','updates'], 'manager');
  assert.deepEqual([...added.openPages()], ['inventory','updates']);
  const independent = store('manager:second', ['inventory','settings','updates'], 'manager');
  assert.equal(independent.isOpen('settings'), true);
});

test('closing a compact tab retains both surviving wide groups; reopening restores its group and empty groups disappear', () => {
  const leaf=(id,views)=>({type:'leaf',size:400,data:{id,views,activeView:views[0]}});
  const wide={grid:{width:1200,height:720,orientation:'HORIZONTAL',root:{type:'branch',data:[leaf('left',['a','b']),leaf('right',['c','d'])]}},
    panels:Object.fromEntries(['a','b','c','d'].map(id=>[id,{id}])),activeGroup:'right'};
  const compact=ids=>({grid:{...wide.grid,root:{type:'branch',data:[leaf('folded',ids)]}},panels:Object.fromEntries(ids.map(id=>[id,{id}]))});
  const groups=layout=>layout.grid.root.data.map(node=>[node.data.id,node.data.views]);
  assert.deepEqual(groups(reconcileCompact(wide,compact(['a','c','d']),'d')),[['left',['a']],['right',['c','d']]]);
  assert.deepEqual(groups(reconcileCompact(wide,compact(['a','c','d','b']),'b')),[['left',['a','b']],['right',['c','d']]]);
  assert.deepEqual(groups(reconcileCompact(wide,compact(['c','d']),'c')),[['right',['c','d']]]);
  assert.deepEqual(groups(reconcileCompact(wide,compact(['a','c','x']),'c')),[['left',['a']],['right',['c','x']]]);
  assert.deepEqual(reconcileCompact(wide,compact([]),null).panels,{});
  assert.equal(wide.grid.root.data[0].data.views.length,2);
});
