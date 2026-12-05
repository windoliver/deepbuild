import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;

export type Line = Record<string, unknown>;

const folders: string[] = [];
const running = new Set<ChildProcess>();
const ended = (child: ChildProcess): Promise<void> =>
  new Promise((resolve) => (child.exitCode !== null || child.signalCode !== null ? resolve() : child.once('exit', () => resolve())));

export function within<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error(`BLOCKED: ${what} did not happen within ${ms} ms`)), ms); }); // deadline: turns a hang into a failure
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export function tempFolder(): string {
  const dir = realpathSync(mkdtempSync('/tmp/d331a8-'));
  folders.push(dir);
  return dir;
}

export function cleanEnv(home: string): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && !key.startsWith('CLAUDE'));
  return { ...Object.fromEntries(kept), HOME: home, LC_ALL: 'C' };
}

export function writeStack(dir: string): string {
  const app = join(dir, 'app');
  mkdirSync(join(app, '.deepbuild'), { recursive: true });
  writeFileSync(join(app, 'server.mjs'), [
    "import { createServer } from 'node:http';",
    "const server = createServer((q, s) => { s.writeHead(q.url === '/health' ? 200 : 404); s.end(); });",
    "server.listen(Number(process.env.web), '127.0.0.1', () => process.stdout.write('listening\\n'));",
    "process.on('SIGTERM', () => process.exit(0));",
    '',
  ].join('\n'));
  writeFileSync(join(app, '.deepbuild', 'done.yaml'), [
    'environment:',
    `  up: ${JSON.stringify(`${NODE} server.mjs`)}`,
    '  ports: [web]',
    '  ready: { http: "http://127.0.0.1:${web}/health", within: 30 }',
    '',
  ].join('\n'));
  return app;
}

export async function startHub(root: string, env: NodeJS.ProcessEnv): Promise<ChildProcess> {
  mkdirSync(root, { recursive: true });
  const hub = spawn(NODE, [CLI, 'hub', 'run', '--root', root], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  running.add(hub);
  let out = '';
  let err = '';
  hub.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const first = new Promise<Line | undefined>((resolve) => {
    hub.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (!out.includes('\n')) return;
      try { resolve(JSON.parse(out.split('\n')[0]!) as Line); } catch { resolve(undefined); }
    });
    hub.once('exit', () => resolve(undefined));
  });
  const line = await within(first, 120_000, `the dev hub's ready line (deep hub run --root ${root})`); // deadline: a hub that never starts fails, not hangs
  if (line?.['ready'] !== true) throw Error(`BLOCKED: the dev hub didn't start (deep hub run --root ${root}): ${err.slice(0, 2000)}`);
  return hub;
}

export interface Ran { code: number | null; out: Line | undefined; ms: number; stderr: string }

export async function deepEnv(command: 'up' | 'down', app: string, root: string, env: NodeJS.ProcessEnv): Promise<Ran> {
  const t0 = performance.now();
  const child = spawn(NODE, [CLI, 'env', command, '--root', root, '--json'], { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe'] });
  running.add(child);
  let stdout = '';
  let stderr = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
  const code = await within(new Promise<number | null>((resolve) => child.once('close', resolve)), 120_000, `deep env ${command} to exit`); // deadline: a hung command fails, not hangs
  const ms = performance.now() - t0;
  running.delete(child);
  let out: Line | undefined;
  for (const line of stdout.trim().split('\n').reverse()) {
    try { out = JSON.parse(line) as Line; break; } catch { out = undefined; }
  }
  return { code, out, ms, stderr };
}

export async function answersHealth(port: number): Promise<boolean> {
  try { return (await fetch(`http://127.0.0.1:${port}/health`)).status === 200; } catch { return false; }
}

export async function bareStart(app: string, port: number, env: NodeJS.ProcessEnv): Promise<number> {
  const t0 = performance.now();
  const child = spawn(NODE, ['server.mjs'], { cwd: app, env: { ...env, web: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  running.add(child);
  let out = '';
  const listening = new Promise<boolean>((resolve) => {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; if (out.includes('listening\n')) resolve(true); });
    child.once('exit', () => resolve(false));
  });
  const up = await within(listening, 60_000, `the repo's own start of its server on port ${port}`); // deadline: a server that never listens fails, not hangs
  expect(up, `the repo's own start of its server listens on port ${port}`).toBe(true);
  expect(await answersHealth(port), `the repo's own start answers its health route on port ${port}`).toBe(true);
  const ms = performance.now() - t0;
  child.kill('SIGTERM');
  await within(ended(child), 30_000, `the bare server on port ${port} to exit`); // deadline: a server that ignores SIGTERM fails, not hangs
  running.delete(child);
  return ms;
}

export const load = (): number => loadavg()[0]!;

interface Bench {
  fingerprint: () => Line;
  judgeLimit: (o: unknown) => Line;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
}
export const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

afterAll(async () => {
  for (const child of running) {
    child.kill('SIGTERM');
    await within(ended(child), 30_000, `process ${String(child.pid)} to exit`).catch(() => child.kill('SIGKILL')); // deadline: a child that ignores SIGTERM is killed
  }
  for (const dir of folders) rmSync(dir, { recursive: true, force: true });
}, 120_000); // deadline: cleanup bounded
