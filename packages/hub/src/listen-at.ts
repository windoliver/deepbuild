import net from 'node:net';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function listening(path: string): Promise<boolean> {
  return new Promise((done) => {
    const sock = net.connect(path);
    const timer = setTimeout(() => { sock.destroy(); done(true); }, 1000);
    sock.once('connect', () => { clearTimeout(timer); sock.destroy(); done(true); });
    sock.once('error', () => { clearTimeout(timer); done(false); });
  });
}

export function listenAt(dir: string): { host: string; port: number } {
  let at: unknown;
  try { at = (JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')) as { hub?: { listen?: unknown } }).hub?.listen; } catch { at = undefined; }
  const m = typeof at === 'string' ? /^(.*):(\d{1,5})$/.exec(at) : null;
  return m ? { host: m[1]!.replace(/^\[|\]$/g, '') || '0.0.0.0', port: Number(m[2]) } : { host: '0.0.0.0', port: 7433 };
}
