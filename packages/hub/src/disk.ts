// The machine's disk floor (#1017), apart from the product store, so `deep lease` reads it without loading the store's
// YAML parser or the record, and the bytes a folder holds, which the store and `deep doctor` read.
import { lstatSync, readdirSync, readFileSync, statfsSync } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The one disk floor per machine (#1017): 30 GB of free space, a proposal until the dogfood week measures it. */
export const DISK_FLOOR = 30e9;

/** Free bytes on the volume holding `path`, as statfs gives them to a program. */
export function freeBytes(path: string): number {
  const s = statfsSync(path);
  return s.bavail * s.bsize;
}

export async function sizeOf(dir: string): Promise<number> {
  let bytes = 0;
  const walk = async (at: string): Promise<void> => {
    let names: string[];
    try { names = await readdir(at); } catch { return; }
    await Promise.all(names.map(async (n) => {
      const st = await lstat(join(at, n)).catch(() => undefined);
      if (!st) return;
      if (st.isDirectory()) await walk(join(at, n));
      else bytes += st.size;
    }));
  };
  await walk(dir);
  return bytes;
}

export const RECORD_FLOOR = 2 ** 30;

export function recordRoom(root: string): number {
  const file = process.env.DEEP_HUB_TEST_DISK;
  if (!file) return freeBytes(root);
  const size = Number((JSON.parse(readFileSync(file, 'utf8')) as { size?: unknown }).size);
  let used = 0;
  const walk = (at: string): void => {
    let names: string[];
    try { names = readdirSync(at); } catch { return; }
    for (const n of names) {
      const s = lstatSync(join(at, n), { throwIfNoEntry: false });
      if (s?.isDirectory()) walk(join(at, n));
      else if (s?.isFile()) used += s.size;
    }
  };
  walk(process.env.HOME ?? homedir());
  return Math.max(0, size - used);
}

export const sized = (bytes: number): string => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1e3)} KB`);
