import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { Jobs } from '../src/jobs.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

export function jobsOn(host: object, given: Partial<ConstructorParameters<typeof Jobs>[0]> = {}): { jobs: Jobs; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'deep-jobs-'));
  dirs.push(root);
  const jobs = new Jobs({
    root, now: Date.now, triple: 'arm64-darwin', host: () => host as never, keep: async (b: Uint8Array) => Buffer.from(b).toString('utf8'), has: async () => true,
    licenseOf: async () => undefined, read: async () => new Uint8Array(), adopt: async () => {}, send: async () => { throw Error('nothing is sent'); }, raise: async () => 'ask:none',
    row: () => {}, reserve: async () => { throw Error('nothing is reserved'); }, charge: async () => {}, approve: async () => undefined,
    files: { keep: async (file) => readFileSync(file, 'utf8'), stored: async () => { throw Error('no file is stored'); }, given: async () => { throw Error('no file is stored'); } }, ...given,
  });
  return { jobs, root };
}
