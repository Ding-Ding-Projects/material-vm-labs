'use strict';

const topics = ['_general', 'building', 'extensions', 'features', 'getting-started', 'reference', 'runners'];
const pages = {manager:['machines','runner','receipts','media','build','docs','settings'], build:['actions','phases','output']};

function boundedList(value, allowed) {
  if (!Array.isArray(value) || value.length > allowed.length || value.some(item => !allowed.includes(item))) throw new Error('Invalid portable preference list.');
  return [...new Set(value)];
}
function validate(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid portable preferences.');
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'language' && ['en','yue','bi'].includes(item)) out.language = item;
    else if (key === 'seed' && typeof item === 'string' && (['Lagoon','Violet','Blue','Teal','Green','Amber','Rose'].includes(item) || item === 'mvl:rainbow' || /^#[0-9A-F]{6}$/.test(item))) out.seed = item;
    else if (['sounds','takeovers'].includes(key) && typeof item === 'boolean') out[key] = item;
    else if (key === 'topics') out.topics = boundedList(item, topics);
    else if (key === 'workspace' && item && typeof item.role === 'string' && Object.hasOwn(pages,item.role) && typeof item.scope === 'string' && /^[a-f0-9]{64}$/.test(item.scope)) {
      const open = boundedList(item.open,pages[item.role]);
      out.workspace = {role:item.role, scope:item.scope, open, active:open.includes(item.active) ? item.active : ''};
    } else throw new Error('Unknown or invalid portable preference.');
  }
  return out;
}
module.exports = {validate};
