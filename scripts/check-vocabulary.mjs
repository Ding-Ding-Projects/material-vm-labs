#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repository = realpathSync(fileURLToPath(new URL('..', import.meta.url)));

function insideRepository(path) {
  const location = relative(repository, path);
  return location === '' || (!isAbsolute(location) && location !== '..' && !location.startsWith('..' + sep));
}

function optionalFile(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw new Error('The lock could not be inspected.');
  }
}

function privateSource(path) {
  const selected = resolve(path);
  let actual;
  let content;
  try {
    actual = realpathSync(selected);
    if (insideRepository(selected) || insideRepository(actual)) {
      throw new Error('Location is inside the repository.');
    }
    if (!statSync(actual).isFile()) throw new Error('Source is not a file.');
    content = readFileSync(actual, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    throw new Error('The configured dictionary must be a readable external file.');
  }
  if (!content.trim()) throw new Error('The configured dictionary is empty.');
  return { actual, content };
}

function lockLocation(source, override) {
  const requested = resolve(override ?? source + '.lock');
  let parent;
  try {
    parent = realpathSync(dirname(requested));
  } catch {
    throw new Error('The lock must be stored in the dictionary directory.');
  }
  const lock = join(parent, basename(requested));
  if (relative(dirname(source), parent) !== '' || insideRepository(requested) || insideRepository(lock) || relative(source, lock) === '') {
    throw new Error('The lock must be a separate file beside the dictionary, outside the repository.');
  }
  const entry = optionalFile(lock);
  if (entry && (!entry.isFile() || entry.nlink !== 1)) {
    throw new Error('The lock must be a regular file with no additional links.');
  }
  return { lock, entry };
}

function writeLock(lock, digest) {
  const temporary = join(dirname(lock), '.' + randomUUID() + '.tmp');
  let created = false;
  try {
    writeFileSync(temporary, digest + '\n', { flag: 'wx', mode: 0o600 });
    created = true;
    renameSync(temporary, lock);
    created = false;
  } catch {
    throw new Error('The external lock could not be written.');
  } finally {
    if (created) {
      try { rmSync(temporary, { force: true }); } catch { /* Keep the original write failure. */ }
    }
  }
}

export function checkVocabulary({ source = process.env.VOCABULARY_SOURCE,
  override = process.env.VOCABULARY_LOCK, relock = false } = {}) {
  if (source === undefined && override === undefined && !relock) {
    console.log('Vocabulary lock skipped because no private dictionary was configured.');
    return;
  }
  if (!source?.trim()) throw new Error('Set VOCABULARY_SOURCE to the private dictionary file.');
  const { actual, content } = privateSource(source);
  const { lock, entry } = lockLocation(actual, override);
  const digest = createHash('sha256').update(content).digest('hex');
  let expected;
  if (entry) {
    try {
      expected = readFileSync(lock, 'utf8').trim();
    } catch {
      throw new Error('The external lock could not be read.');
    }
  }
  if (relock) {
    if (entry && !/^[a-f0-9]{64}$/.test(expected)) {
      throw new Error('The selected lock is not a SHA-256 record. Review the file before replacing it.');
    }
    writeLock(lock, digest);
    console.log('Vocabulary lock written beside the private dictionary.');
    return;
  }
  if (!entry) throw new Error('The dictionary has no lock. Review the dictionary, then run with --relock.');
  if (expected !== digest) {
    throw new Error('The lock is invalid or stale. Review the dictionary, then run with --relock.');
  }
  console.log('Vocabulary lock matches the configured dictionary. This check cannot verify its use in conversation.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    checkVocabulary({ relock: process.argv.includes('--relock') });
  } catch (error) {
    console.error('Vocabulary lock: ' + error.message);
    process.exitCode = 1;
  }
}
