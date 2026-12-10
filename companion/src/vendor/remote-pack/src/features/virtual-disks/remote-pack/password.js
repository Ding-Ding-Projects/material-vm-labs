// The per-job password. A random 32-byte seed lives only in the operating system's credential store (Electron safeStorage,
// DPAPI on Windows); each job's password is HMAC-SHA256(seed, job id). The password is never shown, logged, written to disk
// in the clear or passed on a command line. It reaches the runner only as an Actions secret set through standard input.
import { createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const JOB_ID = /^rqp-[a-z0-9]{20}$/;
export const newJobId = () => 'rqp-' + randomBytes(15).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '0').slice(0, 20);

export function createPasswordSource({ directory, safeStorage }) {
  const file = path.join(directory, 'remote-pack-seed.bin');
  const ready = () => { if (!safeStorage?.isEncryptionAvailable?.()) throw new Error('The operating system’s protected storage is unavailable, so a job password cannot be made.'); };
  async function seed() {
    ready();
    try { return Buffer.from(safeStorage.decryptString(await fs.readFile(file)), 'base64'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw new Error('The protected seed could not be read, so no job password was made.');
      const fresh = randomBytes(32);
      await fs.mkdir(directory, { recursive: true });
      await fs.writeFile(file, safeStorage.encryptString(fresh.toString('base64')), { flag: 'wx', mode: 0o600 }).catch(async writeError => {
        if (writeError.code !== 'EEXIST') throw writeError;
      });
      return Buffer.from(safeStorage.decryptString(await fs.readFile(file)), 'base64');
    }
  }
  return {
    async passwordFor(jobId) {
      if (!JOB_ID.test(jobId)) throw new Error('Unknown job.');
      return createHmac('sha256', await seed()).update(jobId).digest('base64url');
    }
  };
}
