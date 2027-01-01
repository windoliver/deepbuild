import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC = { 1: 'AC1 #6620.4854a988', 2: 'AC2 #6620.94b4abcc' } as const;
export const TIMEOUT = 5_400_000;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}

const folders: string[] = [];
afterAll(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });
export function tempFolder(tag: string): string {
  const folder = mkdtempSync(join(tmpdir(), `deep-6620-${tag}-`));
  folders.push(folder);
  return folder;
}
