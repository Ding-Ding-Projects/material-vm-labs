const fs = require('node:fs');
const path = require('node:path');

function readReceipts(dir) {
  let unavailable = 0;
  const out = [];
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (error) {
    return { dir, receipts: [], error: error.code === 'ENOENT' ? null : error.message, unavailable };
  }
  for (const entry of names) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const n = entry.name;
    const f = path.join(dir, n, 'receipt.json');
    try {
      const j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''));
      // Installer receipts (mvl install) are their own kind: exit 0 is a pass, and they never
      // count as the last fresh build.
      const isInstall = /installer-receipt/.test(String(j.schema || ''));
      out.push({
        kind: isInstall ? 'install' : 'build',
        runId: j.runId || n,
        verdict: isInstall ? (j.exitCode === 0 ? 'passed' : 'failed') : j.verdict,
        repository: isInstall ? (j.installer && j.installer.file) : j.repository,
        commit: isInstall ? '' : j.commit, hostMinutes: j.hostMinutes, finishedUtc: j.finishedUtc,
        machine: j.machine ? { name: j.machine.name, project: j.machine.project, hypervisor: j.machine.hypervisor, memoryMB: j.machine.memoryMB, cpus: j.machine.cpus, network: j.machine.network, guestOs: j.machine.guestOs } : null,
        entrypoints: Array.isArray(j.entrypoints) ? j.entrypoints.map((e) => ({ name: e.entrypoint || e.name || '', result: e.result, exitCode: e.exitCode })) : [],
        dependencies: j.dependenciesAcquired ? (() => {
          const s = j.dependenciesAcquired;
          const count = (v) => Array.isArray(v) ? v.length : (v && typeof v === 'object' ? Object.keys(v).length : 0);
          const folders = Array.isArray(s.newFolders) ? s.newFolders : [];
          const mb = folders.reduce((t, f) => t + (Number(f.megabytes) || 0), 0);
          return { tools: count(s.newlyAvailableTools), programs: count(s.installedPrograms), choco: count(s.chocolateyPackages), folders: folders.length, megabytes: Math.round(mb) };
        })() : null,
        path: f
      });
    } catch (error) {
      if (error.code !== 'ENOENT') unavailable++;
    }
  }
  out.sort((a, b) => String(b.finishedUtc || b.runId).localeCompare(String(a.finishedUtc || a.runId)));
  return { dir, receipts: out, error: null, unavailable };
}

module.exports = readReceipts;
