import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

function addon() {
  const source = fileURLToPath(new URL('thread-reader.c', import.meta.url));
  const cache = join(process.env.XDG_CACHE_HOME || join(homedir(), 'Library/Caches'), 'deepbuild-perf');
  const file = join(cache, `thread-reader-${process.arch}-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 16)}.node`);
  if (existsSync(file)) return file;
  mkdirSync(cache, { recursive: true, mode: 0o700 });
  const building = `${file}.${process.pid}`;
  const headers = join(dirname(dirname(process.execPath)), 'include', 'node');
  try {
    execFileSync('cc', ['-O2', '-Wall', '-Werror', '-bundle', '-undefined', 'dynamic_lookup', '-I', headers, '-o', building, source], { stdio: 'ignore' });
    renameSync(building, file);
  } finally {
    rmSync(building, { force: true });
  }
  return file;
}

function load() {
  if (process.platform !== 'darwin') return null;
  try {
    return createRequire(import.meta.url)(addon()).read;
  } catch {
    return null;
  }
}
const read = load();

export function threadInstructions() {
  const count = read?.();
  return Number.isSafeInteger(count) && count > 0 ? count : null;
}
