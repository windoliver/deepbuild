import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type TestContext } from 'vitest';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const AC8 = 'AC8 #331.18b679cd';
const UP_ADDS_MS = 1000;
const TEARDOWN_MS = 5000;
const RUNS = 5;
const UP = `exec '${process.execPath.replace(/'/g, `'\\''`)}' server.mjs`;
const SERVER = [
  "import { createServer } from 'node:http';",
  'process.stdout.on(\'error\', () => {});',
  "const server = createServer((request, response) => { response.writeHead(request.url === '/health' ? 200 : 404, { connection: 'close' }); response.end(); });",
  "server.listen(Number(process.env.web), '127.0.0.1', () => process.stdout.write('listening\\n'));",
  "process.on('SIGTERM', () => process.exit(0));",
  '',
].join('\n');
const DONE_YAML = `environment:\n  up: ${JSON.stringify(UP)}\n  ports: [web]\n  ready: { http: "http://127.0.0.1:\${web}/health", within: 20 }\n`;

type Status = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED';
type Machine = Record<string, unknown>;
type Obj = Record<string, unknown>;
interface Load { start: number; end: number }
interface Run { value: number; load: Load; idle: number | null }
interface Reading { what: string; limit: number; runs: Run[] }
interface Judged { status: Status; reason?: string }
interface Benchmark {
  validateBudgets(current: unknown, base: unknown): void;
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
}
interface BudgetTasks { budgetsText(file: string): string; budgetsTextAt(cwd: string, rev: string): string }
const benchmark = () => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
const budgetTasks = () => import(join(REPO, 'scripts/budget-tasks.mjs')) as Promise<BudgetTasks>;

interface World { app: string; hubRoot: string; env: NodeJS.ProcessEnv; hub: ChildProcess; exited: Promise<unknown> }
interface Ran { ms: number; code: number | null; out: Obj | undefined; said: string }

const withoutAgentVariables = (home: string): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && !key.startsWith('CLAUDE'))),
  HOME: home,
  LC_ALL: 'C',
});

function firstLineOf(child: ChildProcess): Promise<Obj | undefined> {
  return new Promise((resolve) => {
    let out = '';
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
      out += chunk;
      const end = out.indexOf('\n');
      if (end < 0) return;
      try { resolve(JSON.parse(out.slice(0, end)) as Obj); } catch { resolve(undefined); }
    });
    child.once('exit', () => resolve(undefined));
  });
}

async function startWorld(dir: string): Promise<World> {
  const app = join(dir, 'app');
  const home = join(dir, 'home');
  mkdirSync(join(app, '.deepbuild'), { recursive: true });
  mkdirSync(home);
  writeFileSync(join(app, 'server.mjs'), SERVER);
  writeFileSync(join(app, '.deepbuild', 'done.yaml'), DONE_YAML);
  const env = withoutAgentVariables(home);
  const hubRoot = join(dir, 'hub');
  const hub = spawn(process.execPath, [CLI, 'hub', 'run', '--root', hubRoot], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = new Promise((resolve) => hub.once('exit', resolve));
  let stderr = '';
  hub.stderr!.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
  const first = await firstLineOf(hub);
  const world = { app, hubRoot, env, hub, exited };
  if (!first?.['ready']) {
    await stopHub(world);
    throw Error(`BLOCKED: deep hub run --root printed no ready line (${JSON.stringify(first ?? null)}): ${stderr.slice(-1500)}`);
  }
  return world;
}

async function stopHub(world: World): Promise<void> {
  if (world.hub.exitCode !== null || world.hub.signalCode !== null) return;
  world.hub.kill('SIGTERM');
  // deadline: a hub that ignores SIGTERM for 10 s is killed by its own PID so nothing this suite started outlives it
  const late = setTimeout(() => world.hub.kill('SIGKILL'), 10_000);
  await world.exited;
  clearTimeout(late);
}

function deepEnv(world: World, command: 'up' | 'down'): Promise<Ran> {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(process.execPath, [CLI, 'env', command, '--root', world.hubRoot, '--json'], { cwd: world.app, env: world.env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 });
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr!.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.once('close', (code) => {
      const ms = performance.now() - started;
      let out: Obj | undefined;
      try { out = JSON.parse(stdout.trim().split('\n').pop() ?? '') as Obj; } catch { out = undefined; }
      resolve({ ms, code, out, said: `stdout ${stdout.trim()} stderr ${stderr.trim()}`.slice(-1500) });
    });
  });
}

async function healthOf(port: number): Promise<number | null> {
  try {
    return (await fetch(`http://127.0.0.1:${port}/health`)).status;
  } catch {
    return null;
  }
}

async function reposOwnStartMs(world: World, port: number): Promise<number> {
  const started = performance.now();
  const child = spawn('/bin/sh', ['-c', UP, 'own-start'], { cwd: world.app, env: { ...world.env, web: String(port) }, stdio: ['ignore', 'pipe', 'ignore'] });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const listening = await new Promise<boolean>((resolve) => {
    let out = '';
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
      out += chunk;
      if (out.includes('listening\n')) resolve(true);
    });
    child.once('exit', () => resolve(false));
  });
  const health = listening ? await healthOf(port) : null;
  const ms = performance.now() - started;
  child.kill('SIGTERM');
  await exited;
  if (health !== 200) throw Error(`BLOCKED: the repo's own start, ${UP} with web=${port}, ${listening ? `answered GET /health with ${String(health)}` : 'ended before it listened'}`);
  return ms;
}

async function measured(bench: Benchmark, work: () => Promise<number>): Promise<Run> {
  const start = loadavg()[0]!;
  const mark = bench.idleMark();
  const value = await work();
  const idle = bench.idleSince(mark);
  return { value, load: { start, end: loadavg()[0]! }, idle };
}

const fewerIdle = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : Math.min(a, b));

async function upDownAndOwnStart(bench: Benchmark, world: World): Promise<{ added: Run; teardown: Run }> {
  let port = 0;
  const up = await measured(bench, async () => {
    const ran = await deepEnv(world, 'up');
    const web = (ran.out?.['ports'] as Obj | undefined)?.['web'];
    if (ran.code !== 0 || ran.out?.['status'] !== 'ready' || !Number.isInteger(web)) throw Error(`BLOCKED: deep env up didn't report a ready stack with its web port (exit ${String(ran.code)}): ${ran.said}`);
    port = web as number;
    return ran.ms;
  });
  const teardown = await measured(bench, async () => {
    const ran = await deepEnv(world, 'down');
    if (ran.code !== 0) throw Error(`BLOCKED: deep env down didn't finish clean (exit ${String(ran.code)}): ${ran.said}`);
    return ran.ms;
  });
  const own = await measured(bench, () => reposOwnStartMs(world, port));
  return {
    added: { value: Math.max(0, up.value - own.value), load: { start: up.load.start, end: own.load.end }, idle: fewerIdle(up.idle, own.idle) },
    teardown,
  };
}

function verdict(bench: Benchmark, machine: Machine, readings: Reading[]): { status: Status; shown: string } {
  const judged = readings.map(({ what, limit, runs }) => {
    const result = bench.judgeLimit({ limit, runs: runs.map((r) => r.value), fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
    const loads = runs.map((r) => `${r.load.start.toFixed(2)}-${r.load.end.toFixed(2)}`).join(', ');
    const idle = runs.map((r) => (r.idle === null ? 'unread' : (r.idle / 1000).toFixed(2))).join(', ');
    return { status: result.status, line: `${what} (ms): ${runs.map((r) => r.value.toFixed(1)).join(', ')} against ${limit}, load at each run's start and end ${loads}, idle cores ${idle}: ${result.status}${result.reason ? ` (${result.reason})` : ''}` };
  });
  const statuses = judged.map((j) => j.status);
  const status: Status = statuses.includes('FAIL') ? 'FAIL' : statuses.includes('BLOCKED') ? 'BLOCKED' : statuses.every((s) => s === 'PASS') ? 'PASS' : 'INCONCLUSIVE';
  return { status, shown: [`on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}`, ...judged.map((j) => j.line)].join('\n') };
}

test(`${AC8}: on a reference Mac, deep env up adds under 1 s beyond the repo's own start and deep env down finishes in under 5 s, each judged on five runs after a warm-up`, async (ctx: TestContext) => {
  const bench = await benchmark();
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-331-b-')));
  let world: World | undefined;
  try {
    world = await startWorld(dir);
    await upDownAndOwnStart(bench, world);
    const rounds: { added: Run; teardown: Run }[] = [];
    for (let i = 0; i < RUNS; i++) rounds.push(await upDownAndOwnStart(bench, world));
    const { status, shown } = verdict(bench, bench.fingerprint(), [
      { what: "deep env up beyond the repo's own start", limit: UP_ADDS_MS, runs: rounds.map((r) => r.added) },
      { what: 'deep env down', limit: TEARDOWN_MS, runs: rounds.map((r) => r.teardown) },
    ]);
    console.log(`${AC8} ${shown}`);
    expect(status, `FAIL ${shown}`).not.toBe('FAIL');
    if (status === 'BLOCKED') throw Error(`BLOCKED: ${shown}`);
    if (status !== 'PASS') ctx.skip(`INCONCLUSIVE ${shown}`);
  } finally {
    if (world) {
      await deepEnv(world, 'down');
      await stopHub(world);
    }
    rmSync(dir, { recursive: true, force: true });
  }
}, 15 * 60_000);

test(`${AC8}: the perf lane compares deep env up and deep env down with the merge base as the tasks env-up and env-down, valid against the merge base's budgets, and each runs`, async () => {
  const { validateBudgets } = await benchmark();
  const { budgetsText, budgetsTextAt } = await budgetTasks();
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: { id: string; command: string[] }[] };
  const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
  validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)));
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-331-b-home-')));
  try {
    for (const [id, reading] of [['env-up', 'addedMs'], ['env-down', 'downMs']] as const) {
      const task = current.tasks.find((t) => t.id === id);
      expect(task, `benchmarks/budgets.json has the task ${id}`).toBeDefined();
      const [command, ...args] = task!.command;
      const out = execFileSync(command === 'node' ? process.execPath : command!, args, { cwd: REPO, env: withoutAgentVariables(dir), encoding: 'utf8', timeout: 600_000 });
      const report = JSON.parse(out.trim().split('\n').pop() ?? '') as Obj;
      expect(Number.isFinite(report[reading]), `${id}'s report names ${reading}: ${JSON.stringify(report)}`).toBe(true);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 25 * 60_000);
