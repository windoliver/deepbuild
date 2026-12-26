import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach } from 'vitest';
import { client } from './hub.js';

const MAIN = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
let dir = '';
let hub: ChildProcess | undefined;
afterEach(async () => {
  if (hub && hub.exitCode === null) {
    const gone = new Promise((done) => hub!.once('exit', done));
    hub.kill('SIGCONT');
    hub.kill('SIGTERM');
    await gone;
  }
  hub = undefined;
  rmSync(dir, { recursive: true, force: true });
});

export function folders(name: string, ...names: string[]): string[] {
  dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-hub-${name}-`)));
  const paths = names.map((n) => join(dir, n));
  for (const p of paths) mkdirSync(p);
  return paths;
}

export async function ownHub(root: string, home: string, env: Record<string, string> = {}) {
  const started = spawn(process.execPath, [MAIN, 'hub', 'run', '--root', root], { stdio: ['ignore', 'pipe', 'inherit'], env: { PATH: '/usr/bin:/bin', HOME: home, ...env } });
  hub = started;
  const ready = await new Promise<{ socket: string }>((done) => started.stdout.once('data', (d) => done(JSON.parse(String(d).split('\n')[0]!))));
  return { hub: started, call: await client(ready.socket, readFileSync(join(root, 'control.token'), 'utf8').trim()) };
}
