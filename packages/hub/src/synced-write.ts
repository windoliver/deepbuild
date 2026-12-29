import { closeSync, fsyncSync, openSync, renameSync, statSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';

export const FLUSH_NEEDS_WRITE = process.platform === 'win32';

export function writeSynced(path: string, bytes: Uint8Array): void {
  const tmp = `${path}.tmp`;
  const fd = openSync(tmp, 'w', 0o600);
  try {
    writeSync(fd, bytes);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, path);
  syncPath(dirname(path));
}

export function syncPath(path: string): void {
  if (FLUSH_NEEDS_WRITE && statSync(path).isDirectory()) return;
  const fd = openSync(path, FLUSH_NEEDS_WRITE ? 'r+' : 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
