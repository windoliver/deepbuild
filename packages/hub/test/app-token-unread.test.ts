import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { client } from './hub.js';

const MAIN = new URL('../../cli/dist/main.js', import.meta.url).pathname;
let dir: string;
let hub: ChildProcess | undefined;
afterEach(async () => {
  if (hub && hub.exitCode === null) { hub.kill('SIGTERM'); await new Promise((done) => hub!.once('exit', done)); }
  rmSync(dir, { recursive: true, force: true });
});

it('a run as you started over the socket reads nothing of the app token', async () => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-hub-unread-')));
  const [home, root, cwd] = ['home', 'root', 'cwd'].map((p) => join(dir, p)) as [string, string, string];
  for (const p of [home, root, cwd]) mkdirSync(p);
  hub = spawn(process.execPath, [MAIN, 'hub', 'run', '--root', root], { stdio: ['ignore', 'pipe', 'inherit'], env: { PATH: '/usr/bin:/bin', HOME: home } });
  const ready = await new Promise<{ socket: string }>((done) => hub!.stdout!.once('data', (d) => done(JSON.parse(String(d).split('\n')[0]!))));
  const token = readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim();
  expect(token.length, 'the hub wrote the app token at its launch').toBeGreaterThan(20);
  const call = await client(ready.socket, readFileSync(join(root, 'control.token'), 'utf8').trim());
  const seen = join(cwd, 'seen');
  await call('run.start', { check: 'peek', claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H', commit: 'a'.repeat(40), cwd, argv: ['/bin/sh', '-c', `cat '${join(root, 'app', 'hub.token')}' > '${seen}' 2>&1; true`], grant: { run_as_you: true } });
  const finished = async () => ((await call('events.read', { after: 0, limit: 1000 })).events as { kind: string }[]).some((e) => e.kind === 'run.finished');
  for (let i = 0; i < 400 && !(await finished()); i++) await new Promise((r) => setTimeout(r, 50)); // deadline: a one-line shell run ends within 20 s
  expect(existsSync(seen), 'the run ran and wrote what it read').toBe(true);
  expect(readFileSync(seen, 'utf8'), 'the run read the app token').not.toContain(token);
}, 60_000); // deadline: a hub start and one short run
