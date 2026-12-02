'use strict';

// Values come from the selected server's own registries and preset definitions.
globalThis.minecraftWorldControls = function (panel, extracted, applyStarter) {
  const area = panel.querySelector('[data-custombox]').parentElement;
  const box = document.createElement('fieldset');
  area.append(box);
  const legend = document.createElement('legend');
  legend.textContent = 'Version-specific world settings';
  box.append(legend);
  const inputs = new Map();
  const preset = panel.querySelector('[data-k="preset"]');
  function row(text, control) {
    const label = document.createElement('label');
    label.className = 'field sys-ctl';
    label.append(document.createTextNode(text), control);
    box.append(label);
  }
  function pick(items) {
    const select = document.createElement('select');
    for (const item of items) select.add(new Option(item, item));
    return select;
  }
  function draw() {
    box.replaceChildren(legend);
    inputs.clear();
    const starters = extracted.flatStarters || {};
    if (Object.keys(starters).length) {
      const select = pick(Object.keys(starters));
      row('Superflat starter', select);
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'btn sm';
      use.textContent = 'Apply starter';
      use.onclick = () => applyStarter(structuredClone(starters[select.value]));
      box.append(use);
    }
    const defaults = extracted.dimensionDefaults?.[preset.value] || {};
    for (const [key, value] of Object.entries(defaults)) {
      const input = document.createElement('input');
      input.type = typeof value === 'boolean' ? 'checkbox' : 'number';
      if (input.type === 'checkbox') input.checked = value;
      else {
        input.step = ['height','min_y'].includes(key) ? '16' : ['ambient_light','coordinate_scale'].includes(key) ? 'any' : '1';
        input.value = String(value);
      }
      row('Dimension ' + key.replaceAll('_', ' '), input);
      inputs.set(key, {input,value,group:'dimension'});
    }
    const materials = extracted.noiseDefaults?.[preset.value] || {};
    for (const [key,value] of Object.entries(materials)) {
      if (!extracted.blocks.includes(value)) continue;
      const select = pick(extracted.blocks);
      select.value = value;
      row('Default noise ' + key, select);
      inputs.set(key,{input:select,value,group:'materials'});
    }
  }
  preset.addEventListener('change', draw);
  draw();
  return function read() {
    const changed = {};
    for (const [key,{input,value,group}] of inputs) {
      const next = input.type === 'checkbox' ? input.checked : input.type === 'number' ? input.valueAsNumber : input.value;
      if (next !== value) (changed[group] ||= {})[key] = next;
    }
    return changed;
  };
};
