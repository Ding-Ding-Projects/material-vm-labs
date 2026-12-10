'use strict';
// Ollama Model Store: the official catalogue and every tag, plus GPU detection for hardware fit.
//  - Models: every /library/<name> link on https://ollama.com/library (one page holds the whole
//    library; the response's SHA-256 is recorded as its revision).
//  - Tags: the official registry's OCI tags list, https://registry.ollama.ai/v2/library/<name>/tags/list,
//    following every Link page.
//  - Variant metadata: the tag's manifest (exact download size of every layer) and its config blob
//    (family, parameter count and quantization as published), fetched per model on demand.
// Nothing is curated: a model or tag that could not be read is listed with its reason, and the
// catalogue is only called complete when every model's tags were read.
const crypto = require('node:crypto');
const os = require('node:os');
const { execFile } = require('node:child_process');

const LIBRARY = 'https://ollama.com/library';
const REGISTRY = 'https://registry.ollama.ai/v2/library/';
const NAME = /^[a-z0-9][a-z0-9._-]{0,99}$/;
const TAG = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const MANIFEST_TYPES = 'application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.manifest.v1+json';

// Reads the library page: each model's name, and the summary, capabilities and sizes the page shows.
function parseLibrary(html) {
  const text = String(html);
  const names = [];
  const seen = new Set();
  for (const m of text.matchAll(/href="\/library\/([a-z0-9][a-z0-9._-]*)"/g)) if (!seen.has(m[1]) && NAME.test(m[1])) { seen.add(m[1]); names.push(m[1]); }
  const blocks = new Map();
  // A model's block runs from its link to the next model's link.
  const idx = names.map((n) => text.indexOf(`href="/library/${n}"`));
  names.forEach((n, i) => blocks.set(n, text.slice(idx[i], i + 1 < names.length ? idx[i + 1] : idx[i] + 6000)));
  const clean = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  return names.map((name) => {
    const b = blocks.get(name) || '';
    const desc = /<p[^>]*>([\s\S]*?)<\/p>/.exec(b);
    return {
      name,
      description: desc ? clean(desc[1]).slice(0, 400) : '',
      capabilities: [...b.matchAll(/x-test-capability[^>]*>([^<]+)</g)].map((m) => clean(m[1]).toLowerCase()).filter(Boolean),
      sizes: [...b.matchAll(/x-test-size[^>]*>([^<]+)</g)].map((m) => clean(m[1])).filter(Boolean)
    };
  });
}
function nextLink(header) { const m = /<([^>]+)>;\s*rel="?next"?/.exec(String(header || '')); return m ? m[1] : null; }
// Reads a config blob into published facts; never guesses from the model's name.
function configFacts(cfg) {
  const c = cfg || {};
  return { family: c.model_family || (Array.isArray(c.model_families) ? c.model_families[0] : null) || null, parameterSize: c.model_type || null, quantization: c.file_type || null, format: c.model_format || null };
}
function manifestFacts(man) {
  const layers = Array.isArray(man && man.layers) ? man.layers : [];
  const model = layers.find((l) => /vnd\.ollama\.image\.model/.test(l.mediaType || ''));
  return {
    download: layers.reduce((n, l) => n + (Number(l.size) || 0), 0) + (Number(man && man.config && man.config.size) || 0),
    modelBlob: model ? Number(model.size) || null : null,
    projector: layers.some((l) => /vnd\.ollama\.image\.projector/.test(l.mediaType || '')),
    configDigest: man && man.config && man.config.digest || null,
    digest: null
  };
}

// fetcher(url, { accept }) → { status, headers, text } . Injected so tests run without the network.
async function refreshCatalog({ fetcher, previous, concurrency = 6, onProgress, signal }) {
  const lib = await fetcher(LIBRARY, { accept: 'text/html' });
  if (lib.status !== 200) throw new Error(`ollama.com answered ${lib.status} for the library page.`);
  const models = parseLibrary(lib.text);
  if (!models.length) throw new Error('The library page held no models; its layout may have changed, so the last catalogue is kept.');
  const revision = 'sha256:' + crypto.createHash('sha256').update(lib.text).digest('hex');
  let done = 0, pages = 1;
  const queue = models.slice();
  const work = async () => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      if (signal && signal.aborted) throw new Error('Cancelled.');
      const tags = []; let url = REGISTRY + m.name + '/tags/list?n=1000'; let hops = 0;
      try {
        while (url && hops++ < 50) {
          const r = await fetcher(url, { accept: 'application/json' }); pages++;
          if (r.status !== 200) throw new Error(`the registry answered ${r.status}`);
          const j = JSON.parse(r.text); for (const t of j.tags || []) if (TAG.test(t)) tags.push(t);
          const n = nextLink(r.headers && (r.headers.link || r.headers.Link)); url = n ? new URL(n, REGISTRY).href : null;
        }
        m.tags = [...new Set(tags)]; m.tagsError = null;
      } catch (e) {
        const old = previous && previous.models && previous.models.find((x) => x.name === m.name);
        m.tags = old ? old.tags : []; m.tagsError = 'Tags could not be read: ' + e.message + (old ? '; the last verified tags are shown.' : '.');
      }
      const old = previous && previous.models && previous.models.find((x) => x.name === m.name);
      m.variants = old && old.variants ? old.variants : {};
      done++; if (onProgress) onProgress({ done, total: models.length });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(12, concurrency)) }, work));
  const failed = models.filter((m) => m.tagsError);
  return { revision, fetchedAt: new Date().toISOString(), pages, modelCount: models.length, tagCount: models.reduce((n, m) => n + m.tags.length, 0), complete: failed.length === 0, failed: failed.map((m) => m.name), models };
}
// Manifest and config for every tag of one model (exact sizes, published parameters and quantization).
async function readVariants({ fetcher, model, concurrency = 4 }) {
  const out = {}; const queue = (model.tags || []).slice();
  const work = async () => {
    for (let tag = queue.shift(); tag; tag = queue.shift()) {
      try {
        const r = await fetcher(REGISTRY + model.name + '/manifests/' + tag, { accept: MANIFEST_TYPES });
        if (r.status !== 200) throw new Error(`the registry answered ${r.status}`);
        const f = manifestFacts(JSON.parse(r.text));
        f.digest = (r.headers && (r.headers['docker-content-digest'] || r.headers['Docker-Content-Digest'])) || null;
        if (f.configDigest) {
          const c = await fetcher(REGISTRY + model.name + '/blobs/' + f.configDigest, { accept: 'application/json' });
          if (c.status === 200) { try { Object.assign(f, configFacts(JSON.parse(c.text))); } catch { f.configError = 'The config blob was not JSON.'; } } else f.configError = `The config blob answered ${c.status}.`;
        }
        out[tag] = Object.assign(f, { readAt: new Date().toISOString() });
      } catch (e) { out[tag] = { error: e.message, readAt: new Date().toISOString() }; }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, concurrency)) }, work));
  return out;
}

// ---------- GPU detection ----------
// Fixed commands, fixed arguments, short timeouts. Every source that cannot be read says why.
function run(cmd, args, timeout = 8000) {
  return new Promise((resolve) => { execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => resolve(err ? { error: err.code === 'ENOENT' ? cmd + ' is not installed' : err.message.split('\n')[0] } : { out: String(stdout) })); });
}
function parseNvidiaSmi(text) {
  return String(text).trim().split(/\r?\n/).filter(Boolean).map((l) => { const [name, total, used, driver] = l.split(',').map((x) => x.trim()); return { name, vram: Number(total) * 1024 * 1024, used: Number(used) * 1024 * 1024, driver, backend: 'CUDA', source: 'nvidia-smi' }; }).filter((g) => g.name && Number.isFinite(g.vram) && g.vram > 0);
}
function parseRocmSmi(text) {
  let j; try { j = JSON.parse(text); } catch { return []; }
  return Object.entries(j).filter(([k]) => /^card/.test(k)).map(([k, v]) => ({ name: v['Card series'] || v['Card SKU'] || k, vram: Number(v['VRAM Total Memory (B)']) || 0, used: Number(v['VRAM Total Used Memory (B)']) || 0, driver: v['Driver version'] || null, backend: 'ROCm', source: 'rocm-smi' })).filter((g) => g.vram > 0);
}
function parseWinVideo(text) {
  let j; try { j = JSON.parse(text); } catch { return []; }
  return [].concat(j || []).map((v) => ({ name: v.Name, vram: Number(v.Bytes) || 0, driver: v.DriverVersion || null, backend: /nvidia/i.test(v.Name) ? 'CUDA' : /amd|radeon/i.test(v.Name) ? 'ROCm or Vulkan' : 'Vulkan', source: v.FromRegistry ? 'Windows display registry' : 'Win32_VideoController (capped at 4 GB by Windows)' })).filter((g) => g.name);
}
async function detectGpus(opts = {}) {
  const runner = opts.run || run; const platform = opts.platform || process.platform; const arch = opts.arch || process.arch;
  const notes = []; let gpus = [];
  const nv = await runner('nvidia-smi', ['--query-gpu=name,memory.total,memory.used,driver_version', '--format=csv,noheader,nounits']);
  if (nv.out) gpus = parseNvidiaSmi(nv.out); else notes.push('NVIDIA: ' + nv.error + '.');
  if (!gpus.length && platform === 'linux') { const r = await runner('rocm-smi', ['--showproductname', '--showmeminfo', 'vram', '--showdriverversion', '--json']); if (r.out) gpus = parseRocmSmi(r.out); else notes.push('AMD: ' + r.error + '.'); }
  if (!gpus.length && platform === 'win32') {
    // The registry's 64-bit memory size is exact; Win32_VideoController's AdapterRAM stops at 4 GB.
    const ps = "$ErrorActionPreference='SilentlyContinue'; $r=@(); Get-ItemProperty 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' | ForEach-Object { if ($_.'HardwareInformation.qwMemorySize') { $r += [pscustomobject]@{ Name=$_.DriverDesc; Bytes=[int64]$_.'HardwareInformation.qwMemorySize'; DriverVersion=$_.DriverVersion; FromRegistry=$true } } }; if (-not $r) { Get-CimInstance Win32_VideoController | ForEach-Object { $r += [pscustomobject]@{ Name=$_.Name; Bytes=[int64]$_.AdapterRAM; DriverVersion=$_.DriverVersion; FromRegistry=$false } } }; $r | ConvertTo-Json -Compress";
    const r = await runner('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]);
    if (r.out) gpus = parseWinVideo(r.out); else notes.push('Windows display adapters: ' + r.error + '.');
  }
  if (!gpus.length && platform === 'darwin' && arch === 'arm64') {
    // Apple silicon shares memory; Metal can use about two thirds of it by default.
    gpus = [{ name: 'Apple silicon GPU (unified memory)', vram: Math.floor((opts.totalRam || os.totalmem()) * 2 / 3), driver: null, backend: 'Metal', source: 'two thirds of unified memory, Metal\'s default working-set limit' }];
  }
  const best = gpus.slice().sort((a, b) => b.vram - a.vram)[0] || null;
  return { gpus, vram: best ? best.vram : null, backend: best ? best.backend : null, notes, at: new Date().toISOString() };
}

module.exports = { LIBRARY, REGISTRY, parseLibrary, nextLink, configFacts, manifestFacts, refreshCatalog, readVariants, detectGpus, parseNvidiaSmi, parseRocmSmi, parseWinVideo };
