import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TAG = '#331.18b679cd';
export const REPO = fileURLToPath(new URL('../../..', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const UP_ADDED_LIMIT_MS = 1000;
export const DOWN_LIMIT_MS = 5000;
export const ROUNDS = 5;

export interface Machine { [key: string]: unknown }
export interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; limit: number; runs: number[]; margin?: number; reason?: string }
export interface Benchmark {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; idle: (number | null)[] }): Verdict;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  validateBudgets(current: unknown, base: unknown): unknown;
}
export const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

export interface World { dir: string; app: string; root: string; env: NodeJS.ProcessEnv; hub: ChildProcess }

const SERVER = [
  "import { createServer } from 'node:http';",
  "createServer((q, s) => { s.writeHead(q.url === '/health' ? 200 : 404); s.end(); }).listen(Number(process.env.web), '127.0.0.1');",
  "process.on('SIGTERM', () => process.exit(0));",
  '',
].join('\n');

export async function openWorld(): Promise<World> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-331-ac8b-')));
  const env: NodeJS.ProcessEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEEP_') && !k.startsWith('CLAUDE'))), HOME: dir, LC_ALL: 'C' };
  const app = join(dir, 'app');
  mkdirSync(join(app, '.deepbuild'), { recursive: true });
  writeFileSync(join(app, 'server.mjs'), SERVER);
  writeFileSync(join(app, '.deepbuild', 'done.yaml'), `environment:\n  up: ${JSON.stringify(`${process.execPath} server.mjs`)}\n  ports: [web]\n  ready: { http: "http://127.0.0.1:\${web}/health", within: 20 }\n`);
  const root = join(dir, 'hub');
  const hub = spawn(process.execPath, [CLI, 'hub', 'run', '--root', root], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise<void>((resolve, reject) => {
    hub.stdout!.once('data', () => resolve());
    hub.once('exit', (code) => reject(Error(`the dev hub exited ${String(code)} before it started`)));
  });
  return { dir, app, root, env, hub };
}

export async function closeWorld(w: World): Promise<void> {
  if (w.hub.exitCode === null && w.hub.signalCode === null) {
    const exited = new Promise((resolve) => w.hub.once('exit', resolve));
    w.hub.kill('SIGTERM');
    await exited;
  }
  rmSync(w.dir, { recursive: true, force: true });
}

export interface EnvReply { ms: number; status: number | null; out: Record<string, unknown> }
export function deepEnv(w: World, command: 'up' | 'down'): EnvReply {
  const t0 = performance.now();
  const r = spawnSync(process.execPath, [CLI, 'env', command, '--root', w.root, '--json'], { cwd: w.app, env: w.env, encoding: 'utf8', timeout: 120_000 }); // deadline: a hung deep env call fails the round instead of the whole run
  const ms = performance.now() - t0;
  const last = r.stdout.trim().split('\n').pop() ?? '';
  let out: Record<string, unknown>;
  try { out = JSON.parse(last) as Record<string, unknown>; } catch { throw Error(`deep env ${command} printed no JSON line (exit ${String(r.status)}): ${r.stdout}${r.stderr}`); }
  return { ms, status: r.status, out };
}

const healthy = async (port: number): Promise<boolean> => {
  try { return (await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1000) })).status === 200; } catch { return false; } // deadline: one health probe answers within 1 s or counts as not yet
};

export async function repoOwnStart(w: World, port: number): Promise<number> {
  const t0 = performance.now();
  const child = spawn(process.execPath, ['server.mjs'], { cwd: w.app, env: { ...w.env, web: String(port) }, stdio: 'ignore' });
  try {
    for (;;) {
      if (await healthy(port)) break;
      if (child.exitCode !== null) throw Error(`the repo's own start exited ${child.exitCode} before its health route answered`);
      if (performance.now() - t0 > 20_000) throw Error(`the repo's own start did not answer on port ${port} within 20 s`); // deadline: the same 20 s the stack's ready check allows
    }
    return performance.now() - t0;
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
  }
}

export interface Round { up: EnvReply; down: EnvReply; bareMs: number; addedMs: number; idleUp: number | null; idleDown: number | null }
export async function round(w: World, b: Benchmark): Promise<Round> {
  const upMark = b.idleMark();
  const up = deepEnv(w, 'up');
  const idleUp = b.idleSince(upMark);
  if (up.status !== 0 || up.out.status !== 'ready') throw Error(`deep env up did not come up ready: exit ${String(up.status)} ${JSON.stringify(up.out)}`);
  const port = Number((up.out.ports as Record<string, unknown> | undefined)?.web);
  if (!Number.isInteger(port) || port <= 0) throw Error(`deep env up named no web port: ${JSON.stringify(up.out)}`);
  const downMark = b.idleMark();
  const down = deepEnv(w, 'down');
  const idleDown = b.idleSince(downMark);
  if (down.status !== 0) throw Error(`deep env down left something: exit ${String(down.status)} ${JSON.stringify(down.out)}`);
  const bareMs = await repoOwnStart(w, port);
  return { up, down, bareMs, addedMs: up.ms - bareMs, idleUp, idleDown };
}

export const shown = (v: Verdict): string => `${v.status}: ${v.runs.map((r) => r.toFixed(0)).join(', ')} ms against ${v.limit} ms${v.margin === undefined ? '' : ` (margin ${(v.margin * 100).toFixed(1)}%)`}${v.reason ? `; ${v.reason}` : ''}`;
