import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../companion/src/shared/minecraft-core.js';
import settings from '../companion/src/shared/minecraft-world-settings.js';

test('dimension and material edits preserve the selected preset noise graph and dimension defaults', () => {
  const data = {
    'worldgen/world_preset/amplified': {dimensions:{'minecraft:overworld':{type:'minecraft:overworld', generator:{type:'minecraft:noise', settings:'minecraft:amplified'}}}},
    'worldgen/noise_settings/amplified': {default_block:{Name:'minecraft:stone'},default_fluid:{Name:'minecraft:water'},noise_router:{sentinel:1}},
    'dimension_type/overworld': {min_y:-64,height:384,logical_height:384,ambient_light:0,ultrawarm:false},
    'worldgen/flat_level_generator_preset/one': {settings:{layers:[{block:'minecraft:stone',height:2}]}}
  };
  const read = path => data[path.slice('data/minecraft/'.length,-5)];
  const ex = {presets:['minecraft:amplified'],flatPresets:['minecraft:one'],dataDriven:true,packFormat:{major:48,minor:0},blocks:['minecraft:stone','minecraft:water','minecraft:air']};
  const lists = settings.discoverSettings(ex,read);
  assert.equal(lists.flatStarters['minecraft:one'].layers[0].height,2);
  assert.equal(lists.dimensionDefaults['minecraft:amplified'].min_y,-64);
  const req = {preset:'minecraft:amplified',dimension:{ambient_light:0.5},materials:{block:'minecraft:air'}};
  const pack = settings.buildVersionPack(core,req,ex,read);
  const json = path => JSON.parse(pack.files['data/materialvmlabs/'+path+'.json']);
  assert.equal(json('dimension_type/generated').height,384);
  assert.equal(json('dimension_type/generated').ambient_light,0.5);
  assert.equal(json('worldgen/noise_settings/generated').noise_router.sentinel,1);
  assert.equal(json('worldgen/noise_settings/generated').default_block.Name,'minecraft:air');
  assert.throws(()=>settings.buildVersionPack(core,{...req,dimension:{height:32}},ex,read), /height bounds/);
  assert.throws(()=>settings.buildVersionPack(core,{...req,materials:{fluid:'minecraft:absent'}},ex,read), /this version/);
});
