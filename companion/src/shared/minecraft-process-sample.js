'use strict';
const fs = require('node:fs/promises');

async function sampleProcess(processId, run, platform = process.platform) {
  if (!Number.isSafeInteger(processId) || processId <= 0) throw new Error('No active managed process.');
  if (platform === 'win32') {
    const script = '$p=Get-Process -Id ' + processId + ' -ErrorAction Stop; [pscustomobject]@{workingSet=[string]$p.WorkingSet64;cpuMs=[string][long]$p.TotalProcessorTime.TotalMilliseconds}|ConvertTo-Json -Compress';
    const result = await run('powershell.exe', ['-NoProfile','-NonInteractive','-Command',script], { timeout: 5000 });
    if (result.code !== 0) throw new Error('The host could not read this process.');
    const sample = JSON.parse(result.out);
    const memoryBytes = Number(sample.workingSet), cpuMs = Number(sample.cpuMs);
    if (!Number.isSafeInteger(memoryBytes) || !Number.isSafeInteger(cpuMs) || memoryBytes < 0 || cpuMs < 0) throw new Error('Invalid process measurement.');
    return { memoryBytes, cpuMs };
  }
  if (platform === 'linux') {
    const status = await fs.readFile('/proc/' + processId + '/status', 'utf8');
    const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(status);
    if (!match) throw new Error('No resident memory reading is available.');
    return { memoryBytes: Number(match[1]) * 1024 };
  }
  throw new Error('Process measurement is unavailable on this platform.');
}
module.exports = { sampleProcess };
