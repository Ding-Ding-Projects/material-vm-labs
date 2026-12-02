'use strict';

const fields = {
  min_y: [-2032, 2016, 16],
  height: [16, 4064, 16],
  logical_height: [0, 4064, 1],
  ambient_light: [0, 1, null],
  coordinate_scale: [0.00001, 30000000, null],
  has_skylight: 'boolean',
  has_ceiling: 'boolean',
  natural: 'boolean',
  ultrawarm: 'boolean'
};

function sourceId(id) {
  if (typeof id !== 'string' || !/^minecraft:[a-z0-9_]+$/.test(id)) return null;
  return id.slice(10);
}

// readJson is bound to the exact selected server JAR.
function discoverSettings(extracted, readJson) {
  const dimensionDefaults = {};
  const noiseDefaults = {};
  const flatStarters = {};
  for (const id of extracted.presets) {
    const key = sourceId(id);
    if (!key) continue;
    const preset = readJson('data/minecraft/worldgen/world_preset/' + key + '.json');
    const overworld = preset?.dimensions?.['minecraft:overworld'];
    const dimension = sourceId(overworld?.type);
    const noise = sourceId(overworld?.generator?.settings);
    if (dimension) {
      const source = readJson('data/minecraft/dimension_type/' + dimension + '.json');
      if (source) dimensionDefaults[id] = Object.fromEntries(Object.keys(fields).filter(k => Object.hasOwn(source, k)).map(k => [k, source[k]]));
    }
    if (noise) {
      const source = readJson('data/minecraft/worldgen/noise_settings/' + noise + '.json');
      if (source) noiseDefaults[id] = {block: source.default_block?.Name, fluid: source.default_fluid?.Name};
    }
  }
  for (const id of extracted.flatPresets) {
    const key = sourceId(id);
    if (!key) continue;
    const settings = readJson('data/minecraft/worldgen/flat_level_generator_preset/' + key + '.json')?.settings;
    if (Array.isArray(settings?.layers)) flatStarters[id] = settings;
  }
  return { dimensionDefaults, noiseDefaults, flatStarters };
}

function buildVersionPack(core, request, extracted, readJson) {
  const key = sourceId(request.preset);
  if (!key) throw new Error('Invalid world preset.');
  const preset = readJson('data/minecraft/worldgen/world_preset/' + key + '.json');
  const ow = preset?.dimensions?.['minecraft:overworld'];
  const noiseKey = sourceId(ow?.generator?.settings);
  const dimensionKey = sourceId(ow?.type);
  const noise = noiseKey && readJson('data/minecraft/worldgen/noise_settings/' + noiseKey + '.json');
  const pack = core.buildWorldPack({...request, packFormat: extracted.packFormat, vanillaPreset: preset, vanillaNoise: noise});
  if (!request.dimension && !request.materials) return pack;
  if (!extracted.dataDriven || !preset || !extracted.packFormat) throw new Error('Custom dimensions require a data-driven world preset.');
  const base = 'data/materialvmlabs/';
  const presetPath = base + 'worldgen/world_preset/generated.json';
  const result = pack.files[presetPath] ? JSON.parse(pack.files[presetPath]) : structuredClone(preset);
  const target = result.dimensions['minecraft:overworld'];
  if (request.dimension) {
    const dim = dimensionKey && readJson('data/minecraft/dimension_type/' + dimensionKey + '.json');
    if (!dim || typeof request.dimension !== 'object' || Array.isArray(request.dimension)) throw new Error('The selected preset has no editable dimension type.');
    const custom = {...dim};
    for (const [key, val] of Object.entries(request.dimension)) {
      if (!Object.hasOwn(fields, key) || !Object.hasOwn(dim, key)) throw new Error('Unsupported dimension setting.');
      const spec = fields[key];
      if (spec === 'boolean' ? typeof val !== 'boolean' : !Number.isFinite(val) || val < spec[0] || val > spec[1] || (spec[2] && val % spec[2] !== 0)) throw new Error('Invalid dimension setting: ' + key);
      custom[key] = val;
    }
    if (custom.logical_height > custom.height || custom.min_y + custom.height > 2032) throw new Error('Dimension height bounds are inconsistent.');
    pack.files[base + 'dimension_type/generated.json'] = JSON.stringify(custom);
    target.type = 'materialvmlabs:generated';
  }
  if (request.materials) {
    if (!noise || target.generator.type !== 'minecraft:noise') throw new Error('This preset has no editable noise materials.');
    const dest = base + 'worldgen/noise_settings/generated.json';
    const changed = pack.files[dest] ? JSON.parse(pack.files[dest]) : structuredClone(noise);
    for (const [key, id] of Object.entries(request.materials)) {
      if (!['block','fluid'].includes(key) || !extracted.blocks.includes(id)) throw new Error('Pick a noise material from this version.');
      const field = key === 'block' ? 'default_block' : 'default_fluid';
      if (changed[field]?.Name !== id) changed[field] = {Name:id};
    }
    pack.files[dest] = JSON.stringify(changed);
    target.generator.settings = 'materialvmlabs:generated';
  }
  pack.files[presetPath] = JSON.stringify(result);
  if (!pack.files['pack.mcmeta']) {
    const fmt = extracted.packFormat;
    const meta = {description:'Custom world settings', pack_format:fmt.major};
    if (fmt.major >= 82 || fmt.minor) meta.min_format = meta.max_format = [fmt.major,fmt.minor];
    pack.files['pack.mcmeta'] = JSON.stringify({pack:meta});
  }
  return {...pack,levelType:'materialvmlabs:generated'};
}

module.exports = { discoverSettings, buildVersionPack };
