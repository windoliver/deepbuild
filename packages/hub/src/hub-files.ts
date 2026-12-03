import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import type { Root } from './paths.js';

export function listening(path: string): Promise<boolean> {
  return new Promise((done) => {
    const sock = net.connect(path);
    const timer = setTimeout(() => { sock.destroy(); done(true); }, 1000);
    sock.once('connect', () => { clearTimeout(timer); sock.destroy(); done(true); });
    sock.once('error', () => { clearTimeout(timer); done(false); });
  });
}

export function testHeld(): string[] {
  const file = process.env.DEEP_HUB_TEST_HELD;
  if (!file) return [];
  try { return readFileSync(file, 'utf8').split('\n').map((v) => v.trim()).filter(Boolean); } catch { return []; }
}

export function setGatesOff(root: Root, off: boolean): void {
  const file = join(root.dir, 'gates.json');
  writeFileSync(`${file}.tmp`, `${JSON.stringify({ off, since: Date.now() })}\n`, { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

export function writeToken(file: string): string {
  const token = randomBytes(32).toString('base64url');
  const tmp = `${file}.${process.pid}`;
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(tmp, `${token}\n`, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
  return token;
}
