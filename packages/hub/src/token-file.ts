import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { writeKeptFromRunsAsYou } from '@deepbuild/supervisor';

export function writeToken(file: string, keptFromRunsAsYou = false): string {
  const token = randomBytes(32).toString('base64url');
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  if (keptFromRunsAsYou && process.platform === 'win32') {
    writeKeptFromRunsAsYou(file, `${token}\n`);
    return token;
  }
  const tmp = `${file}.${process.pid}`;
  writeFileSync(tmp, `${token}\n`, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
  return token;
}
