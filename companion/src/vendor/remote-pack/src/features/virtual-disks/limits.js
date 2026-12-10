/** Format limits and request validation for the virtual disk manager. Pure functions: nothing here touches the host. */
export const MIB = 1024 ** 2;
export const GIB = 1024 ** 3;
export const TIB = 1024 ** 4;
export const MIN_SIZE = 3 * MIB;
export const VHD_MAX = 2040 * GIB;
export const VHDX_MAX = 64 * TIB;
export const VHDX_BLOCK_SIZES = Object.freeze([1, 2, 4, 8, 16, 32, 64, 128, 256].map(value => value * MIB));
export const SECTOR_SIZES = Object.freeze([512, 4096]);
export const DISK_FORMATS = Object.freeze(['vhd', 'vhdx']);
export const DISK_TYPES = Object.freeze(['dynamic', 'fixed']);
export const COMPACT_MODES = Object.freeze(['Full', 'Quick', 'Retrim', 'Pretrimmed', 'Prezeroed']);
export const FILE_SYSTEMS = Object.freeze(['NTFS', 'ReFS', 'exFAT', 'FAT32']);
export const DISK_EXTENSIONS = Object.freeze(['.vhd', '.vhdx', '.avhd', '.avhdx', '.vhds']);
export const DROPPABLE_EXTENSIONS = Object.freeze([...DISK_EXTENSIONS, '.iso']);

const UNITS = {b: 1, kb: 1024, k: 1024, mb: MIB, m: MIB, gb: GIB, g: GIB, tb: TIB, t: TIB};

/** Parse "40 GB", "512MB", "1.5 TB" or a plain byte count. Returns an integer or throws. */
export function parseSize(text) {
  if (typeof text === 'number' && Number.isSafeInteger(text) && text > 0) return text;
  const match = /^\s*(\d+(?:\.\d+)?)\s*([a-z]{0,10})\s*$/i.exec(String(text ?? ''));
  if (!match) throw new Error('Enter a size such as 40 GB.');
  const unit = match[2].toLowerCase() || 'b';
  if (!Object.hasOwn(UNITS, unit)) throw new Error('Unknown size unit. Use KB, MB, GB or TB.');
  const bytes = Math.round(Number(match[1]) * UNITS[unit]);
  if (!Number.isSafeInteger(bytes) || bytes <= 0) throw new Error('The size is out of range.');
  return bytes;
}

export function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  const steps = [[TIB, 'TB'], [GIB, 'GB'], [MIB, 'MB'], [1024, 'KB']];
  for (const [size, label] of steps) if (bytes >= size) return (Math.round(bytes / size * 100) / 100) + ' ' + label;
  return bytes + ' B';
}

export function extensionOf(path) {
  const match = /\.[A-Za-z0-9]+$/.exec(String(path));
  return match ? match[0].toLowerCase() : '';
}

/** A usable local absolute Windows path. Network and device paths are refused because the host cannot host a disk there. */
export function validateWindowsPath(path, {purpose = 'disk'} = {}) {
  if (typeof path !== 'string' || !path || path.length > 259) throw new Error('A full file path of at most 259 characters is required.');
  if (/[\x00-\x1f<>"|?*]/.test(path)) throw new Error('The path contains characters Windows does not allow.');
  if (/^\\\\/.test(path)) throw new Error('A network or device path cannot hold a virtual disk. Choose a local drive.');
  if (!/^[A-Za-z]:\\/.test(path)) throw new Error('Use an absolute path that starts with a drive letter.');
  if (/(^|\\)\.\.?(\\|$)/.test(path)) throw new Error('The path must not contain dot segments.');
  const extension = extensionOf(path);
  if (purpose === 'disk' && !DISK_EXTENSIONS.includes(extension)) throw new Error('A virtual disk file ends in .vhd, .vhdx or .vhds.');
  if (purpose === 'any' && !DROPPABLE_EXTENSIONS.includes(extension)) throw new Error('Choose a .vhd, .vhdx, .vhds, .avhd, .avhdx or .iso file.');
  if (purpose === 'image' && !['.wim', '.esd', '.swm'].includes(extension)) throw new Error('A Windows image ends in .wim, .esd or .swm.');
  if (purpose === 'backup' && extension !== '.bcd') throw new Error('A boot store backup ends in .bcd.');
  if (purpose === 'iso' && extension !== '.iso') throw new Error('An image file ends in .iso.');
  return path;
}

export function formatForPath(path) {
  const extension = extensionOf(path);
  return extension === '.vhd' || extension === '.avhd' ? 'vhd' : extension === '.vhds' ? 'vhdset' : 'vhdx';
}

export function maxSizeFor(format) { return format === 'vhd' ? VHD_MAX : VHDX_MAX; }


/** Validate and normalize a create request. Returns the normalized request or throws with the first problem. */
export function validateCreate(request) {
  if (request === null || typeof request !== 'object') throw new Error('A create request is required.');
  const path = validateWindowsPath(request.path);
  const format = formatForPath(path);
  if (request.format !== undefined && request.format !== format) throw new Error('The file extension must match the chosen format.');
  const type = request.type ?? 'dynamic';
  if (!DISK_TYPES.includes(type)) throw new Error('Choose a fixed or dynamic disk.');
  const sizeBytes = parseSize(request.sizeBytes ?? request.size);
  if (sizeBytes < MIN_SIZE) throw new Error('A virtual disk must be at least 3 MB.');
  if (sizeBytes > maxSizeFor(format)) throw new Error(format === 'vhd' ? 'A VHD holds at most 2,040 GB. Use VHDX for larger disks.' : 'A VHDX holds at most 64 TB.');
  if (sizeBytes % MIB !== 0) throw new Error('Use a size that is a whole number of megabytes.');
  const result = {path, format, type, sizeBytes};
  if (request.blockSizeBytes !== undefined) {
    if (format === 'vhd') throw new Error('Block size applies to VHDX only.');
    if (!VHDX_BLOCK_SIZES.includes(request.blockSizeBytes)) throw new Error('The VHDX block size is a power of two from 1 MB to 256 MB.');
    result.blockSizeBytes = request.blockSizeBytes;
  }
  for (const key of ['logicalSectorSize', 'physicalSectorSize']) {
    if (request[key] !== undefined) {
      if (format === 'vhd') throw new Error('Sector sizes apply to VHDX only.');
      if (!SECTOR_SIZES.includes(request[key])) throw new Error('Sector size is 512 or 4096.');
      result[key] = request[key];
    }
  }
  if (request.sddl !== undefined && request.sddl !== '') result.sddl = validateSddl(request.sddl);
  if (request.format_volume !== undefined || request.initialize !== undefined) {
    const spec = request.initialize ?? {};
    if (!['GPT', 'MBR'].includes(spec.partitionStyle ?? 'GPT')) throw new Error('Partition style is GPT or MBR.');
    if (!FILE_SYSTEMS.includes(spec.fileSystem ?? 'NTFS')) throw new Error('Choose NTFS, ReFS, exFAT or FAT32.');
    const label = String(spec.label ?? '');
    if (label.length > 32 || /[\x00-\x1f"\\/:*?<>|]/.test(label)) throw new Error('The volume label is too long or has characters Windows does not allow.');
    result.initialize = {partitionStyle: spec.partitionStyle ?? 'GPT', fileSystem: spec.fileSystem ?? 'NTFS', label};
  }
  return result;
}

/** Resize rules: shrinking needs the disk's minimum size, and a VHD can never pass its limit. */
export function validateResize({path, sizeBytes, currentBytes, minimumBytes}) {
  validateWindowsPath(path);
  const target = parseSize(sizeBytes);
  const format = formatForPath(path);
  if (target < MIN_SIZE) throw new Error('A virtual disk must be at least 3 MB.');
  if (target > maxSizeFor(format)) throw new Error('That size is beyond the limit of this format.');
  if (target % MIB !== 0) throw new Error('Use a size that is a whole number of megabytes.');
  if (Number.isFinite(currentBytes) && target === currentBytes) throw new Error('The disk already has that size.');
  const shrinking = Number.isFinite(currentBytes) && target < currentBytes;
  if (shrinking) {
    if (format !== 'vhdx') throw new Error('Only a VHDX can shrink.');
    if (!Number.isFinite(minimumBytes)) throw new Error('The smallest safe size is unknown. Inspect the disk first.');
    if (target < minimumBytes) throw new Error('The disk cannot shrink below ' + formatSize(minimumBytes) + '.');
  }
  return {path, sizeBytes: target, shrinking};
}

/** Convert rules: the target must hold the source. */
export function validateConvert({path, destination, type = 'dynamic', sizeBytes}) {
  validateWindowsPath(path);
  validateWindowsPath(destination);
  if (path.toLowerCase() === destination.toLowerCase()) throw new Error('Choose a different destination file.');
  if (!DISK_TYPES.includes(type)) throw new Error('Choose a fixed or dynamic disk.');
  const target = formatForPath(destination);
  if (Number.isFinite(sizeBytes) && sizeBytes > maxSizeFor(target)) throw new Error('The destination format cannot hold a disk of ' + formatSize(sizeBytes) + '.');
  return {path, destination, type, format: target};
}

export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_METADATA_BYTES = 64 * 1024;
export const DEV_DRIVE_MIN = 50 * GIB;
export const DEV_DRIVE_BUILD = Object.freeze([10, 0, 22621, 2338]);

/** "10.0.22631.4317" compared part by part. */
export function buildAtLeast(build, minimum = DEV_DRIVE_BUILD) {
  const parts = String(build ?? '').split('.').map(Number);
  for (let i = 0; i < minimum.length; i++) {
    const value = Number.isFinite(parts[i]) ? parts[i] : 0;
    if (value !== minimum[i]) return value > minimum[i];
  }
  return true;
}

/** A differencing child: same format family as its parent, never the parent itself, never an ISO. */
export function validateDifferencing({path, parentPath}) {
  validateWindowsPath(path);
  validateWindowsPath(parentPath);
  if (path.toLowerCase() === parentPath.toLowerCase()) throw new Error('A child disk cannot be its own parent.');
  const child = formatForPath(path), parent = formatForPath(parentPath);
  if (child === 'vhdset' || parent === 'vhdset') throw new Error('A VHD Set keeps its own checkpoint chain. Take a checkpoint instead.');
  if (child !== parent) throw new Error("A differencing disk takes its parent's format: use ." + parent + ' for this child.');
  return {path, parentPath, format: child};
}

/**
 * Merge: the leaf is depth 1. Merging into an ancestor at targetDepth invalidates every intermediate disk and every other
 * child of the disks that change. chain: [{path, depth}], children: {parentPath: [childPath]}.
 */
export function planMerge({chain, targetDepth, children = {}}) {
  if (!Array.isArray(chain) || chain.length < 2) throw new Error('Only a differencing disk with a parent can be merged.');
  if (!Number.isInteger(targetDepth) || targetDepth < 2 || targetDepth > chain.length) throw new Error('Choose the parent or an older ancestor in the chain.');
  const leaf = chain[0].path, target = chain[targetDepth - 1].path;
  const intermediates = chain.slice(1, targetDepth - 1).map(item => item.path);
  const changed = new Set([target, ...intermediates].map(item => item.toLowerCase()));
  const chainPaths = new Set(chain.map(item => item.path.toLowerCase()));
  const siblings = [];
  for (const [parent, kids] of Object.entries(children)) if (changed.has(parent.toLowerCase())) for (const kid of kids) if (!chainPaths.has(kid.toLowerCase())) siblings.push(kid);
  return {leaf, target, targetDepth, invalidated: [leaf, ...intermediates], siblings};
}

/** Custom VHDX metadata: a GUID item and at most 64 KB of bytes given as base64. */
export function validateMetadata({path, id, base64}) {
  validateWindowsPath(path);
  if (formatForPath(path) !== 'vhdx') throw new Error('Custom metadata is a VHDX feature.');
  if (typeof id !== 'string' || !GUID.test(id)) throw new Error('A metadata item is named by a GUID.');
  if (base64 !== undefined) {
    if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) throw new Error('Metadata bytes travel as Base64.');
    if (Math.floor(base64.length * 3 / 4) > MAX_METADATA_BYTES) throw new Error('A metadata item holds at most 64 KB here.');
  }
  return {path, id: id.toLowerCase(), base64};
}

/** Dev Drive requirements from Microsoft's documentation, checked before anything is written. */
export function checkDevDrive({build, sizeBytes, format = 'vhdx', type = 'dynamic', hostRemovable = false, hostLetter = '', memoryBytes}) {
  const problems = [];
  if (!buildAtLeast(build)) problems.push('Dev Drive needs Windows 11 build 10.0.22621.2338 or later. This computer runs ' + (build || 'an unknown build') + '.');
  if (!(sizeBytes >= DEV_DRIVE_MIN)) problems.push('A Dev Drive is at least 50 GB.');
  if (!['vhd', 'vhdx'].includes(format)) problems.push('A Dev Drive goes on a new VHD or VHDX.');
  if (format === 'vhd' && sizeBytes > VHD_MAX) problems.push('A VHD holds at most 2,040 GB.');
  if (hostRemovable) problems.push('Removable and hot-pluggable disks, and virtual disks on them, cannot hold a Dev Drive.');
  if (/^c$/i.test(String(hostLetter))) problems.push('The Dev Drive volume itself can never be C:.');
  const warnings = [];
  if (Number.isFinite(memoryBytes) && memoryBytes < 8 * GIB) warnings.push('Microsoft lists 8 GB of memory as the minimum and 16 GB as recommended.');
  if (type === 'dynamic') warnings.push('A dynamic disk does not reserve its maximum size on the drive that holds it.');
  return {ok: problems.length === 0, problems, warnings};
}

/** Filters for "fsutil devdrv setfiltersallowed": minifilter names separated by commas, no quotes. */
export function normalizeFilters(text) {
  const items = String(text ?? '').split(/[,\s]+/).map(item => item.trim()).filter(Boolean);
  for (const item of items) if (!/^[A-Za-z0-9_.-]{1,64}$/.test(item)) throw new Error('A filter name uses letters, digits, dots, dashes and underscores only: ' + item);
  if (items.length > 32) throw new Error('Allow at most 32 filters at once.');
  return [...new Set(items)].join(',');
}

/** Native boot limits, checked before the image is applied or the boot store changes. */
export function checkNativeBoot(info) {
  const problems = [], warnings = [], remedies = [];
  if (info.format !== 'vhdx') problems.push('Windows 10 and later boot natively from VHDX files only.');
  if (info.network) problems.push('Native boot does not work from a network location.');
  if (info.zoneIdentifier) { problems.push('The file carries the mark of the web (Zone.Identifier), which blocks native boot since the November 2022 updates.'); remedies.push('removeZone'); }
  if (info.hostDiskBasic === false) problems.push('The drive holding the VHDX must be on a basic disk.');
  const pageFile = Number(info.memoryBytes) || 0;
  const expansion = info.type === 'fixed' ? 0 : Math.max(0, (Number(info.sizeBytes) || 0) - (Number(info.fileBytes) || 0));
  const needed = expansion + pageFile;
  if (Number.isFinite(info.hostFreeBytes) && info.hostFreeBytes < needed) problems.push('The drive needs room for the disk to expand fully plus the page file: ' + formatSize(needed - info.hostFreeBytes) + ' more.');
  if (info.bitlocker && /on/i.test(info.bitlocker)) problems.push('BitLocker cannot protect the volume that holds a natively booted VHDX.');
  if (info.hibernation) warnings.push('Hibernation is not available when Windows runs from a VHDX; sleep still works.');
  if (info.type !== 'fixed') warnings.push('Microsoft recommends fixed disks for daily use; dynamic and differencing disks are for development and testing.');
  return {ok: problems.length === 0, problems, warnings, remedies, neededBytes: needed};
}

/** An SDDL access filter such as D:P(A;;GR;;;AU). Only the SDDL alphabet is accepted. */
export function validateSddl(text) {
  if (typeof text !== 'string' || text.length > 1024 || !/^(O:[A-Za-z0-9-]+)?(G:[A-Za-z0-9-]+)?D:[A-Z]*(\([A-Za-z0-9;:\-]*\))+$/.test(text)) throw new Error('Enter an SDDL access filter such as D:P(A;;GR;;;AU).');
  return text;
}
