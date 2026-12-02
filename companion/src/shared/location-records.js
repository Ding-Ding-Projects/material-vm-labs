'use strict';

// These records contain only display choices. Browser stores, arbitrary documents, and protected
// application files are never inputs, even if they happen to sit beside a display record.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const filenames = { profile: 'appearance.json', save: 'appearance-export.json' };
const themes = new Set(['dark', 'light', 'system']);

function canonicalAppearance(record) {
  if (!record || record.version !== 1 || !themes.has(record.theme) || typeof record.reduceMotion !== 'boolean') {
    throw new Error('The saved appearance record is invalid.');
  }
  const output = { version: 1, theme: record.theme, reduceMotion: record.reduceMotion };
  if (record.preferences) output.preferences = require('./portable-preferences').validate(record.preferences);
  return JSON.stringify(output, null, 2) + '\n';
}

function read(directory, kind) {
  const file = path.join(directory, filenames[kind]);
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 4096) throw new Error('The appearance record is not a small regular file.');
    const bytes = fs.readFileSync(file, 'utf8');
    const value = canonicalAppearance(JSON.parse(bytes));
    if (value !== bytes) throw new Error('The appearance record has unexpected content.');
    return value;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function write(directory, kind, record, replace) {
  const bytes = canonicalAppearance(record);
  const file = path.join(directory, filenames[kind]);
  const previous = read(directory, kind);
  if (previous === bytes) return file;
  if (previous !== null && !replace) throw new Error('The destination already contains different settings.');
  const temporary = path.join(directory, '.writing-' + crypto.randomUUID());
  fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 });
  try {
    if (previous === null) fs.linkSync(temporary, file);
    else fs.renameSync(temporary, file);
  } finally { fs.rmSync(temporary, { force: true }); }
  if (read(directory, kind) !== bytes) throw new Error('The saved appearance could not be verified.');
  return file;
}

module.exports = { canonicalAppearance, read, write, filenames };
