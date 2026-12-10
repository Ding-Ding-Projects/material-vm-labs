// What a hosted Windows runner can take, beside what this job needs. The job needs, at the same time on the runner's work
// drive: the encrypted input, the unpacked files, the VHDX and the encrypted VHDX. Every refusal names the exact limit.
import { PART_BYTES } from './parts.js';

export const RUNNER_LIMITS = Object.freeze({
  // GitHub-hosted windows-latest: about 14 GB is guaranteed free on the work drive; the job measures the real figure first.
  workDriveBytes: 14 * 1024 ** 3,
  jobMinutes: 360,
  releaseAssetBytes: 2 * 1024 ** 3,
  releaseAssets: 1000
});
const HUISRC_OVERHEAD = (bytes, chunk = 1024 * 1024) => 36 + Math.ceil(Math.max(bytes, 1) / chunk) * 20;

export function remotePackNeeds({ inputBytes, vhdxBytes }) {
  if (!Number.isSafeInteger(inputBytes) || inputBytes < 0 || !Number.isSafeInteger(vhdxBytes) || vhdxBytes <= 0) throw new Error('The pack size is unknown.');
  // The zip adds a small header per file; allow 1% plus 1 MiB rather than guessing low.
  const zipped = Math.ceil(inputBytes * 1.01) + 1024 * 1024;
  const encryptedInput = zipped + HUISRC_OVERHEAD(zipped);
  const encryptedOutput = vhdxBytes + HUISRC_OVERHEAD(vhdxBytes);
  return {
    encryptedInput, encryptedOutput, vhdxBytes,
    runnerPeak: encryptedInput + inputBytes + vhdxBytes + encryptedOutput,
    inputParts: Math.ceil(encryptedInput / PART_BYTES), outputParts: Math.ceil(encryptedOutput / PART_BYTES)
  };
}

/** Returns the checks shown in the plan; `ok` is false with the reasons when a limit would be crossed. */
export function checkRunnerLimits(needs, { limits = RUNNER_LIMITS, localFreeBytes = Infinity } = {}) {
  const checks = [
    { id: 'work-drive', need: needs.runnerPeak, limit: limits.workDriveBytes, en: 'Runner work drive', yue: '執行器工作磁碟' },
    { id: 'parts', need: needs.inputParts + needs.outputParts, limit: limits.releaseAssets, en: 'Release files', yue: '發行檔案數量' },
    { id: 'part-size', need: PART_BYTES, limit: limits.releaseAssetBytes, en: 'Largest release file', yue: '最大發行檔案' },
    // This PC holds the encrypted input and its parts while uploading; on the way back the parts, the rejoined file and the VHDX.
    { id: 'this-pc', need: Math.max(needs.encryptedInput * 2, needs.encryptedOutput * 2 + needs.vhdxBytes), limit: localFreeBytes, en: 'Free space on this PC', yue: '呢部電腦嘅可用空間' }
  ].map(check => ({ ...check, ok: check.need <= check.limit }));
  return { ok: checks.every(check => check.ok), checks, jobMinutes: limits.jobMinutes };
}
