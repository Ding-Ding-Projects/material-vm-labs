'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const maximumBytes = 32 * 1024 ** 3;

async function readImage(input) {
  const { arch, userData, version } = input;
  if (!['amd64', 'arm64'].includes(arch)) throw Error('Select amd64 or arm64.');
  if (!path.isAbsolute(userData) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(version)) {
    throw Error('Invalid image directory or version.');
  }
  const directory = path.join(userData, 'minecraft-appliances', version, arch);
  const manifest = JSON.parse(await fs.readFile(path.join(directory, 'image.json'), 'utf8'));
  if (manifest.arch !== arch || manifest.version !== version || manifest.format !== 'raw'
      || !Number.isSafeInteger(manifest.bytes) || manifest.bytes < 1024 || manifest.bytes > maximumBytes
      || manifest.bytes % 512 || !/^[a-f0-9]{64}$/.test(manifest.sha256)) {
    throw Error('The image receipt does not match this version, architecture or raw disk format.');
  }
  const filename = path.join(directory, 'server.img');
  if (!(await fs.lstat(filename)).isFile()) throw Error('Expected a regular image file.');
  const file = await fs.open(filename, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size !== manifest.bytes) throw Error('Image length differs from its receipt.');
    const sector = Buffer.alloc(512);
    const { bytesRead } = await file.read(sector, 0, 512, 0);
    const partition = [446, 462, 478, 494].some(offset => {
      const start = sector.readUInt32LE(offset + 8);
      const sectors = sector.readUInt32LE(offset + 12);
      return sector[offset + 4] && start && sectors && (start + sectors) * 512 <= stat.size;
    });
    if (bytesRead !== 512 || sector.readUInt16LE(510) !== 0xaa55 || !partition) {
      throw Error('No valid partition table was found on the raw image.');
    }
    return { file, manifest, arch };
  } catch (error) {
    await file.close();
    throw error;
  }
}

async function verify(file, receipt, destination) {
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  let offset = 0;
  while (offset < receipt.bytes) {
    const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, receipt.bytes - offset), offset);
    if (!bytesRead) throw Error('Image ended before its recorded length.');
    const data = buffer.subarray(0, bytesRead);
    hash.update(data);
    if (destination) await destination.writeFile(data);
    offset += bytesRead;
  }
  if ((await file.stat()).size !== offset || hash.digest('hex') !== receipt.sha256) {
    throw Error('Image verification failed. Check its recorded length and SHA-256.');
  }
}

async function inspectAppliance(input) {
  let image;
  try {
    image = await readImage(input);
    await verify(image.file, image.manifest);
    return { ok: true, state: 'image-verified', health: 'unverified' };
  } catch (error) {
    return { ok: false, state: 'unavailable', error: error.message };
  } finally {
    await image?.file.close();
  }
}

async function exportAppliance(input) {
  let image, staging, temporary;
  try {
    const output = input.outputPath;
    if (typeof output !== 'string' || !path.isAbsolute(output) || path.extname(output).toLowerCase() !== '.img'
        || /^(?:\\\\[?.]\\|\\\\)/.test(output) || /:/.test(output.slice(path.parse(output).root.length))) {
      throw Error('Choose a local absolute .img file path.');
    }
    image = await readImage(input);
    const tempName = path.join(path.dirname(output), '.mvl-' + randomUUID() + '.tmp');
    staging = await fs.open(tempName, 'wx+', 0o600);
    temporary = tempName;
    await verify(image.file, image.manifest, staging);
    await staging.sync();
    await verify(staging, image.manifest);
    await staging.close();
    staging = null;
    await fs.link(temporary, output);
    return { ok: true, state: 'exported', health: 'unverified', outputs: [{
      kind: 'disk-image', arch: image.arch, format: 'raw', name: path.basename(output),
      bytes: image.manifest.bytes, sha256: image.manifest.sha256
    }] };
  } catch (error) {
    return { ok: false, state: 'unavailable', error: error.message };
  } finally {
    await staging?.close();
    if (temporary) await fs.unlink(temporary);
    await image?.file.close();
  }
}

// The two short files travel only on the private host instance's FAT12 setup disk.
function setupDisk(version) {
  const disk = Buffer.alloc(1440 * 1024);
  disk.set([0xeb, 0x3c, 0x90]);
  disk.write('MSDOS5.0', 3);
  disk.writeUInt16LE(512, 11);
  disk[13] = 1;
  disk.writeUInt16LE(1, 14);
  disk[16] = 2;
  disk.writeUInt16LE(224, 17);
  disk.writeUInt16LE(2880, 19);
  disk[21] = 0xf0;
  disk.writeUInt16LE(9, 22);
  disk.writeUInt16LE(18, 24);
  disk.writeUInt16LE(2, 26);
  disk[38] = 0x29;
  disk.write('MVLSETUP   FAT12   ', 43);
  disk.writeUInt16LE(0xaa55, 510);
  for (const offset of [512, 5120]) disk.set([0xf0, 0xff, 0xff, 0xff, 0xff, 0xff], offset);
  const root = 19 * 512;
  disk.write('MVLSETUP   ', root);
  disk[root + 11] = 8;
  for (const [index, [name, content]] of [['EULA    TXT', 'eula=true\n'], ['VERSION TXT', version]].entries()) {
    const entry = root + (index + 1) * 32;
    disk.write(name, entry);
    disk[entry + 11] = 0x20;
    disk.writeUInt16LE(index + 2, entry + 26);
    disk.writeUInt32LE(content.length, entry + 28);
    disk.write(content, (33 + index) * 512);
  }
  return disk;
}

const net = require('node:net');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const delay = promisify(setTimeout);
const active = new Map();

async function vbox(args, timeout = 30000) {
  const binary = process.platform === 'win32'
    ? path.join(process.env.ProgramFiles, 'Oracle', 'VirtualBox', 'VBoxManage.exe')
    : 'VBoxManage';
  const { stdout } = await execFile(binary, args, { timeout, maxBuffer: 1024 * 1024, windowsHide: true });
  return stdout;
}

function privateV4(address) {
  return net.isIPv4(address) && (/^10\./.test(address) || /^192\.168\./.test(address) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(address));
}

async function listApplianceBindings() {
  const bindings = [{ address: '127.0.0.1', name: 'This computer only', scope: 'loopback' }];
  try {
    const interfaces = require('node:os').networkInterfaces();
    let physical;
    if (process.platform === 'win32') {
      // HardwareInterface excludes VPN and host-only adapters. Require a private network profile.
      const script = [
        '$ErrorActionPreference="Stop"',
        '@(Get-NetAdapter -Physical | Where-Object { $_.Status -eq "Up" -and $_.HardwareInterface } | ForEach-Object {',
        '$nic=$_; $profiles=@(Get-NetConnectionProfile -InterfaceIndex $nic.ifIndex -ErrorAction SilentlyContinue);',
        'if ($profiles.NetworkCategory -contains "Private") { $nic.Name }',
        '}) | ConvertTo-Json -Compress'
      ].join('\n');
      const binary = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const result = await execFile(binary, ['-NoProfile', '-NonInteractive', '-Command', script],
        { timeout: 20000, maxBuffer: 65536, windowsHide: true });
      const names = JSON.parse(result.stdout.trim() || '[]');
      physical = new Set(Array.isArray(names) ? names : [names]);
    } else if (process.platform === 'linux') {
      physical = new Set();
      for (const name of Object.keys(interfaces)) {
        const device = path.join('/sys/class/net', name, 'device');
        if (await fs.realpath(device).catch(() => null)) physical.add(name);
      }
    } else {
      return { ok: true, bindings };
    }
    for (const name of physical) {
      for (const entry of interfaces[name] || []) {
        if (!entry.internal && privateV4(entry.address) && !bindings.some(b => b.address === entry.address)) {
          bindings.push({ address: entry.address, name, scope: 'lan' });
        }
      }
    }
    return { ok: true, bindings };
  } catch {
    return { ok: true, bindings, warning: 'Physical private network interfaces could not be enumerated.' };
  }
}

function freePort(address) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, address, () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function varint(bytes, at) {
  let value = 0;
  for (let i = 0; i < 5; i++) {
    if (at + i >= bytes.length) return null;
    const byte = bytes[at + i];
    value += (byte & 127) * (2 ** (7 * i));
    if (!(byte & 128)) return { value, next: at + i + 1 };
  }
  throw Error('Invalid server status frame');
}

function serverHealth(address, port, version) {
  return new Promise(resolve => {
    const socket = net.connect(port, address);
    const timer = setTimeout(() => finish(false), 1800);
    const chunks = [];
    let length = 0;
    function finish(result) { clearTimeout(timer); socket.destroy(); resolve(result); }
    socket.once('error', () => finish(false));
    socket.once('end', () => finish(false));
    socket.once('connect', () => {
      const host = Buffer.from(address);
      const info = Buffer.from([0, 0xff, 0xff, 0xff, 0xff, 0x0f, host.length]);
      const handshake = Buffer.concat([info, host, Buffer.from([port >> 8, port & 255, 1])]);
      socket.write(Buffer.concat([Buffer.from([handshake.length]), handshake, Buffer.from([1, 0])]));
    });
    socket.on('data', chunk => {
      length += chunk.length;
      if (length > 1024 * 1024) return finish(false);
      chunks.push(chunk);
      try {
        const data = Buffer.concat(chunks, length);
        const packet = varint(data, 0);
        if (!packet || data.length < packet.next + packet.value) return;
        if (data[packet.next] !== 0) return finish(false);
        const string = varint(data, packet.next + 1);
        if (!string || string.next + string.value !== packet.next + packet.value) return finish(false);
        const status = JSON.parse(data.toString('utf8', string.next, string.next + string.value));
        finish(status.version?.name === version && Number.isInteger(status.players?.max));
      } catch { finish(false); }
    });
  });
}

async function healthResult(instance, version, reportProgress, waitMs) {
  const end = Date.now() + waitMs;
  do {
    const bindAddress = instance.bindAddress || '127.0.0.1';
    if (await serverHealth(bindAddress, instance.port, version)) {
      return { ok: true, state: 'running', address: bindAddress + ':' + instance.port, bindAddress,
        verificationOrigin: 'hosting-computer', lanPeerVerified: false,
        health: 'minecraft-status-verified', instanceId: instance.uuid };
    }
    if (Date.now() >= end) break;
    reportProgress?.({ state: 'starting', message: 'Waiting for the selected Minecraft version to answer.' });
    await delay(4000);
  } while (Date.now() <= end);
  return { ok: false, state: 'starting', health: 'unverified', instanceId: instance.uuid,
    error: 'The VM started. Its selected Minecraft version has not answered a status request. Retry to check this instance.' };
}

async function attachOwnedDisks(dir, uuid, machineInfo) {
  const lines = machineInfo.split(/\r?\n/);
  if (!lines.some(line => /^storagecontrollername\d+="Appliance SATA"$/.test(line))) {
    throw Error('The appliance storage controller is missing. Inspect the retained instance.');
  }
  const missing = [];
  for (const [slot, name] of ['system.vdi', 'setup.vdi'].entries()) {
    const file = path.join(dir, name);
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size < 512) throw Error('The retained appliance disk is not a private regular file.');
    // A packaged desktop process and the hypervisor may see different paths for the same file.
    const physical = await fs.realpath(file);
    const prefix = '"Appliance SATA-' + slot + '-0"="';
    const row = lines.find(line => line.startsWith(prefix) && line.endsWith('"'));
    if (!row) throw Error('The retained appliance disk slot could not be verified.');
    const medium = row.slice(prefix.length, -1).replaceAll('\\\\', '\\');
    if (medium === 'none' || medium === 'emptydrive') missing.push({ slot, physical });
    else if (await fs.realpath(path.normalize(medium)) !== physical) throw Error('The appliance contains a different disk.');
  }
  for (const { slot, physical } of missing) {
    await vbox(['storageattach', uuid, '--storagectl', 'Appliance SATA', '--port', String(slot), '--device', '0', '--type', 'hdd', '--medium', physical]);
  }
}

async function launch(input) {
  const { userData, id, version, arch, serverDirectory, reportProgress } = input;
  if (arch !== 'amd64') throw Error('Use the exported Raspberry Pi image on a compatible Raspberry Pi.');
  if (!path.isAbsolute(userData) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id) ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(version)) throw Error('Invalid server identity or version.');
  const expected = path.join(userData, 'minecraft', 'servers', id);
  if (path.resolve(serverDirectory) !== expected || path.relative(await fs.realpath(path.join(userData, 'minecraft', 'servers')), await fs.realpath(serverDirectory)) !== id) {
    throw Error('The requested server is outside its managed directory.');
  }
  const metadata = JSON.parse(await fs.readFile(path.join(expected, 'mvl-server.json'), 'utf8'));
  if (metadata.id !== id || metadata.version !== version || metadata.flavour !== 'vanilla' || metadata.javaMajor !== 21) {
    throw Error('This appliance requires a managed vanilla server whose metadata specifies Java 21.');
  }
  const eula = await fs.readFile(path.join(expected, 'eula.txt'), 'utf8').catch(() => '');
  const decisions = eula.split(/\r?\n/).filter(line => /^\s*eula\s*=/i.test(line));
  if (decisions.length !== 1 || !/^\s*eula\s*=\s*true\s*$/i.test(decisions[0])) throw Error('Accept the Minecraft EULA for this server before hosting it.');
  const bindAddress = input.bindAddress || '127.0.0.1';
  if (bindAddress !== '127.0.0.1') {
    const { bindings } = await listApplianceBindings();
    if (!bindings.some(item => item.address === bindAddress && item.scope === 'lan')) {
      throw Error('Select an available private IPv4 address on a physical LAN interface.');
    }
  }
  await vbox(['--version']);
  const parent = path.join(userData, 'minecraft-appliance-instances');
  await fs.mkdir(parent, { recursive: true, mode: 0o700 });
  const dir = path.join(parent, id);
  const receipt = path.join(dir, 'instance.json');
  try {
    // Hash once during the verified transfer below. A retained VM can be checked after its source cache is removed.
    if (!await fs.stat(dir).then(() => true, error => {
      if (error.code === 'ENOENT') return false;
      throw error;
    })) {
      const candidate = await readImage(input);
      await candidate.file.close();
    }
    await fs.mkdir(dir, { mode: 0o700 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (path.relative(await fs.realpath(parent), await fs.realpath(dir)) !== id) {
      throw Error('The instance directory is outside the owned instance root.');
    }
    const previous = JSON.parse(await fs.readFile(receipt, 'utf8').catch(() => {
      throw Error('A previous setup is incomplete. Inspect its retained instance directory.');
    }));
    if (previous.id !== id || !/^[a-f0-9-]{36}$/.test(previous.uuid) ||
        !Number.isInteger(previous.port) || previous.port < 1 || previous.port > 65535) {
      throw Error('The saved instance receipt is invalid.');
    }
    const info = await vbox(['showvminfo', previous.uuid, '--machinereadable']);
    const lines = info.split(/\r?\n/);
    const configLine = lines.find(line => line.startsWith('CfgFile="') && line.endsWith('"')) || '';
    const config = path.normalize(configLine.slice(9, -1).replaceAll('\\\\', '\\'));
    const ownedName = 'mvl-minecraft-' + previous.uuid;
    if (config !== path.join(dir, ownedName, ownedName + '.vbox') || !lines.includes('UUID="' + previous.uuid + '"') || !lines.includes('name="mvl-minecraft-' + previous.uuid + '"') ||
        !lines.some(line => /^Forwarding\(\d+\)=/.test(line) &&
          line.endsWith('"minecraft,tcp,' + bindAddress + ',' + previous.port + ',,25565"'))) {
      throw Error('The retained VM identity or forwarding rule changed. Inspect it in VirtualBox.');
    }
    if ((previous.bindAddress || '127.0.0.1') !== bindAddress) throw Error('The existing instance uses another interface. Select its original address.');
    if (previous.version === version && lines.includes('VMState="poweroff"')) {
      await attachOwnedDisks(dir, previous.uuid, info);
      await vbox(['startvm', previous.uuid, '--type', 'headless'], 90000);
      return healthResult(previous, version, reportProgress, 120000);
    }
    if (previous.version !== version || !lines.includes('VMState="running"')) {
      throw Error('The retained instance is stopped, changed or incomplete. Inspect it in VirtualBox before retrying.');
    }
    return healthResult(previous, version, reportProgress, 0);
  }

  const uuid = randomUUID();
  const disk = path.join(dir, 'server.img');
  const osDrive = path.join(dir, 'system.vdi');
  const seed = path.join(dir, 'setup.img');
  const setupDrive = path.join(dir, 'setup.vdi');
  const port = await freePort(bindAddress);
  const instance = { uuid, version, id, port, bindAddress };
  await fs.writeFile(receipt, JSON.stringify(instance), { flag: 'wx', mode: 0o600 });
  reportProgress?.({ state: 'preparing', message: 'Verifying the private instance disk.' });
  const exported = await exportAppliance({ ...input, outputPath: disk });
  if (!exported.ok) {
    // No VM or permanent disk exists yet. Remove only this request's initial ownership receipt.
    await fs.unlink(receipt);
    await fs.rmdir(dir);
    throw Error(exported.error);
  }
  await fs.writeFile(seed, setupDisk(version), { flag: 'wx', mode: 0o600 });
  await vbox(['convertfromraw', disk, osDrive, '--format', 'VDI'], 600000);
  await vbox(['convertfromraw', seed, setupDrive, '--format', 'VDI']);
  await fs.unlink(disk);
  await fs.unlink(seed);
  await vbox(['createvm', '--name', 'mvl-minecraft-' + uuid, '--uuid', uuid, '--ostype', 'Ubuntu_64',
    '--basefolder', dir, '--register']);
  await vbox(['modifyvm', uuid, '--memory', '4096', '--cpus', '2', '--firmware', 'efi', '--nic1', 'nat',
    '--natpf1', 'minecraft,tcp,' + bindAddress + ',' + port + ',,25565']);
  await vbox(['storagectl', uuid, '--name', 'Appliance SATA', '--add', 'sata', '--controller', 'IntelAhci']);
  await attachOwnedDisks(dir, uuid, await vbox(['showvminfo', uuid, '--machinereadable']));
  await vbox(['startvm', uuid, '--type', 'headless'], 90000);
  return healthResult(instance, version, reportProgress, 120000);
}

async function hostAppliance(input) {
  const key = JSON.stringify([input?.userData, input?.id]);
  const existing = active.get(key);
  const address = input?.bindAddress || '127.0.0.1';
  if (existing) {
    if (existing.address === address && existing.version === input?.version) return existing.job;
    return { ok: false, state: 'busy', health: 'unverified', error: 'This server already has an active host request with different settings.' };
  }
  const job = launch(input).catch(error => ({ ok: false, error: error.message, state: 'unavailable', health: 'unverified' }));
  active.set(key, { job, address, version: input?.version });
  try { return await job; } finally { active.delete(key); }
}

module.exports = { inspectAppliance, exportAppliance, hostAppliance, listApplianceBindings };
