import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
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
export function listenAt(dir: string): { host: string; port: number } {
  let at: unknown;
  try { at = (JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')) as { hub?: { listen?: unknown } }).hub?.listen; } catch { at = undefined; }
  const m = typeof at === 'string' ? /^(.*):(\d{1,5})$/.exec(at) : null;
  return m ? { host: m[1]!.replace(/^\[|\]$/g, '') || '0.0.0.0', port: Number(m[2]) } : { host: '0.0.0.0', port: 7433 };
}
export function setGatesOff(root: Root, off: boolean): void {
  const file = join(root.dir, 'gates.json');
  writeFileSync(`${file}.tmp`, `${JSON.stringify({ off, since: Date.now() })}\n`, { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}
