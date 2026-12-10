/**
 * Quick pack planning. Pure functions: naming, never-overwrite, automatic sizing, automatic growth, progress and result
 * summaries. The copy itself runs in one administrator PowerShell process (see quick-pack-script.js) so the Windows prompt
 * appears once for a whole pack, including every automatic growth.
 */
import path from 'node:path';
import {MIB, GIB, TIB, VHDX_MAX, MIN_SIZE, formatSize} from './limits.js';

const win = path.win32;
export const PACK_FILE_SYSTEMS = Object.freeze(['NTFS', 'exFAT', 'ReFS']);
/** Bytes each file system spends per file or folder record, the volume's own metadata, and the smallest volume it accepts. */
export const FILE_SYSTEM_COSTS = Object.freeze({
  NTFS: {record: 1024, fixed: 80 * MIB, floor: 16 * MIB},
  exFAT: {record: 256, fixed: 8 * MIB, floor: 8 * MIB},
  ReFS: {record: 4096, fixed: 1 * GIB, floor: 2 * GIB}
});
/** GPT headers at both ends, the 1 MB alignment gap and the Microsoft reserved partition. */
export const PARTITION_OVERHEAD = 2 * MIB + 16 * MIB;
export const GROWTH = Object.freeze({ratio: 1.1, minimumStep: 256 * MIB, fraction: 0.25});
export const TIGHT_FIT_MARGIN = 64 * MIB;

const roundUp = (value, step) => Math.ceil(value / step) * step;

/** Cluster size Windows picks by default for a volume of this size. */
export function clusterSizeFor(fileSystem, volumeBytes) {
  if (fileSystem === 'exFAT') return volumeBytes <= 256 * MIB ? 4096 : volumeBytes <= 32 * GIB ? 32768 : 131072;
  if (fileSystem === 'NTFS' && volumeBytes > 16 * TIB) return volumeBytes > 32 * TIB ? 16384 : 8192;
  return 4096;
}

/** Name for the pack: the single item's name (folders whole, files without their extension), otherwise the shared folder. */
export function packBaseName(items) {
  if (!Array.isArray(items) || !items.length) throw new Error('Drop or pick at least one file or folder.');
  const first = items[0];
  if (items.length === 1) {
    const name = win.basename(first.path);
    const stem = first.kind === 'file' ? name.slice(0, name.length - win.extname(name).length) || name : name;
    return stem.replace(/[. ]+$/, '') || 'Quick pack';
  }
  const parent = win.basename(win.dirname(first.path));
  return (parent && !/^[A-Za-z]:$/.test(parent) ? parent : 'Quick pack').replace(/[. ]+$/, '') || 'Quick pack';
}

/** Where the VHDX goes: the first item's folder. Mixed folders (a search-results drop) are reported, never guessed around. */
export function packTarget(items, exists) {
  const folder = win.dirname(items[0].path);
  const mixed = items.some(item => win.dirname(item.path).toLowerCase() !== folder.toLowerCase());
  const base = packBaseName(items);
  const target = uniqueName(folder, base, '.vhdx', exists);
  return {folder, target, mixed, base};
}

/** First free name: "Photos.vhdx", then "Photos (1).vhdx", "Photos (2).vhdx". Nothing is ever overwritten. */
export function uniqueName(folder, base, extension, exists) {
  for (let n = 0; n < 10000; n++) {
    const candidate = win.join(folder, n ? `${base} (${n})${extension}` : base + extension);
    if (!exists(candidate)) return candidate;
  }
  throw new Error('No free file name was found beside the dropped items.');
}

/**
 * Size the new disk before it is created. totals: {bytes, files, folders, streamBytes, rounded?, fileSizes?}. rounded maps a
 * cluster size to the sum of every file rounded up to it (what scanPackItems collects), so the cluster rounding is exact;
 * without it every file is assumed to waste a whole cluster.
 */
export function estimatePackSize(totals, {fileSystem = 'NTFS'} = {}) {
  const costs = FILE_SYSTEM_COSTS[fileSystem];
  if (!costs) throw new Error('Choose NTFS, exFAT or ReFS for a pack.');
  const files = Math.max(0, totals.files | 0), folders = Math.max(0, totals.folders | 0), bytes = Math.max(0, Number(totals.bytes) || 0);
  let volume = bytes + PARTITION_OVERHEAD + costs.fixed;
  let data = 0;
  for (let pass = 0; pass < 3; pass++) {
    const cluster = clusterSizeFor(fileSystem, volume);
    data = Number.isFinite(totals.rounded?.[cluster]) ? totals.rounded[cluster] : Array.isArray(totals.fileSizes) ? totals.fileSizes.reduce((sum, size) => sum + roundUp(size, cluster), 0) : bytes + files * cluster;
    data += roundUp(Number(totals.streamBytes) || 0, cluster) + (files + folders) * costs.record + folders * cluster;
    const headroom = Math.max(64 * MIB, Math.ceil(data * 0.05));
    volume = Math.max(costs.floor, data + costs.fixed + headroom);
  }
  const sizeBytes = Math.max(MIN_SIZE, roundUp(volume + PARTITION_OVERHEAD, MIB));
  if (sizeBytes > VHDX_MAX) throw new Error('These items need ' + formatSize(sizeBytes) + ', more than the 64 TB a VHDX can hold.');
  return {sizeBytes, dataBytes: data, cluster: clusterSizeFor(fileSystem, volume)};
}

/**
 * The next size when the copy runs short of space. It always grows by enough for everything still to copy plus headroom, so
 * a pack never fails for being too small. hostFree is the free space on the drive holding the VHDX; when the growth cannot
 * fit there the pack stops with the exact shortfall.
 */
export function nextGrowth({currentBytes, remainingBytes, hostFreeBytes = Infinity, fixed = false}) {
  if (!(currentBytes > 0)) throw new Error('The current disk size is unknown.');
  const wanted = Math.max(Math.ceil((Number(remainingBytes) || 0) * GROWTH.ratio) + GROWTH.minimumStep, Math.ceil(currentBytes * GROWTH.fraction));
  const target = Math.min(VHDX_MAX, roundUp(currentBytes + wanted, MIB));
  if (target <= currentBytes) return {ok: false, reason: 'limit', shortfallBytes: Number(remainingBytes) || 0, message: 'The disk has reached the 64 TB VHDX limit.'};
  // A dynamic disk only takes space as data lands; a fixed disk takes the whole growth at once.
  const needed = fixed ? target - currentBytes : Math.min(target - currentBytes, Math.ceil((Number(remainingBytes) || 0) * GROWTH.ratio) + GROWTH.minimumStep);
  if (Number.isFinite(hostFreeBytes) && needed > hostFreeBytes) {
    const shortfallBytes = needed - hostFreeBytes;
    return {ok: false, reason: 'host-full', shortfallBytes, message: 'The drive holding the pack needs ' + formatSize(shortfallBytes) + ' more free space to grow it.'};
  }
  return {ok: true, from: currentBytes, to: target};
}

/** Smallest size for the finished pack: the volume's minimum plus a small margin, never below the format minimum. */
export function tightFitSize(minimumVolumeBytes) {
  return Math.max(MIN_SIZE, roundUp(minimumVolumeBytes + PARTITION_OVERHEAD + TIGHT_FIT_MARGIN, MIB));
}

/** Progress line from the pack process plus speed and time left from where the pack started. */
export function describeProgress(sample, startedAt, now = Date.now()) {
  const elapsed = Math.max(0.001, (now - startedAt) / 1000);
  const bytesPerSecond = sample.bytes / elapsed;
  const left = Math.max(0, (sample.totalBytes || 0) - sample.bytes);
  return {
    ...sample,
    percent: sample.totalBytes ? Math.min(100, Math.floor(sample.bytes / sample.totalBytes * 100)) : 0,
    bytesPerSecond: Math.round(bytesPerSecond),
    secondsLeft: bytesPerSecond > 0 && sample.state !== 'paused' ? Math.round(left / bytesPerSecond) : null
  };
}

/** A pack is complete only when every file was copied and verified; anything skipped makes it partial. */
export function summarizePack(result) {
  const skipped = Array.isArray(result.skipped) ? result.skipped : [];
  const verified = Number(result.verified) || 0, copied = Number(result.files) || 0;
  let status = result.status;
  if (status === 'done' && (skipped.length || verified !== copied)) status = 'partial';
  return {...result, status, skipped, growths: Array.isArray(result.growths) ? result.growths : []};
}

export const SCAN_CLUSTERS = Object.freeze([4096, 8192, 16384, 32768, 131072]);

/**
 * Walk the dropped items once, keeping only counters: no path list is held in memory. Links and junctions are not followed
 * and are reported. fs is node:fs/promises (injected for tests).
 */
export async function scanPackItems(items, fs, {signal, limit = 50_000_000} = {}) {
  const totals = {bytes: 0, files: 0, folders: 0, streamBytes: 0, links: 0, unreadable: 0, rounded: Object.fromEntries(SCAN_CLUSTERS.map(size => [size, 0]))};
  const addFile = size => { totals.files++; totals.bytes += size; for (const cluster of SCAN_CLUSTERS) totals.rounded[cluster] += roundUp(size, cluster); };
  const stack = [];
  for (const item of items) {
    const stat = await fs.lstat(item.path);
    if (stat.isSymbolicLink()) { totals.links++; continue; }
    if (stat.isDirectory()) { totals.folders++; stack.push(item.path); } else if (stat.isFile()) addFile(stat.size);
  }
  while (stack.length) {
    signal?.throwIfAborted?.();
    const folder = stack.pop();
    let directory;
    try { directory = await fs.opendir(folder); } catch { totals.unreadable++; continue; }
    for await (const entry of directory) {
      if (totals.files + totals.folders > limit) throw new Error('The dropped folders hold more items than one pack can count.');
      const full = win.join(folder, entry.name);
      if (entry.isSymbolicLink()) { totals.links++; continue; }
      if (entry.isDirectory()) { totals.folders++; stack.push(full); continue; }
      if (entry.isFile()) { try { addFile((await fs.lstat(full)).size); } catch { totals.unreadable++; } }
    }
  }
  return totals;
}

export const CONTROL_WORDS = Object.freeze(['run', 'pause', 'cancel']);
