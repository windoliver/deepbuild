import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, type TestContext } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
const SHOP = join(HERE, 'fixtures', 'shop');
const RUNNER = join(HERE, 'rounds.mjs');

export const CORES = cpus().length;
export const PINNED_LOAD = CORES + 8;
const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
kernel.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();
export const oneMinuteLoad = (): number => kernel.loadavg()[0] ?? Number.NaN;

export interface Load { start: number; end: number }
export interface Timed { runs: number[]; loads: Load[]; idle: (number | null)[] }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
export const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

const five = <T>(value: T): T[] => [value, value, value, value, value];
const calmLoads = (n: number): Load[] => Array.from({ length: n }, () => ({ start: 0, end: 0 }));

export async function skipUnlessFit(ctx: TestContext, what: string): Promise<void> {
  const { fingerprint, judgeLimit } = await benchmark();
  const now = judgeLimit({ limit: 1, runs: five(0), fingerprint: fingerprint(), loads: calmLoads(5), idle: five(CORES * 1000) });
  if (now.status === 'PASS') return;
  console.log(`#3237 INCONCLUSIVE: ${what} not timed: ${now.reason ?? now.status}`);
  ctx.skip(`INCONCLUSIVE: ${what} not timed: this machine can't judge a budget now: ${now.reason ?? now.status}`);
}

export async function timedRuns(run: () => Promise<number>): Promise<Timed> {
  const { idleMark, idleSince } = await benchmark();
  const t: Timed = { runs: [], loads: [], idle: [] };
  for (let i = 0; i < 5; i++) {
    const start = oneMinuteLoad();
    const mark = idleMark();
    const value = await run();
    t.idle.push(idleSince(mark));
    t.loads.push({ start, end: oneMinuteLoad() });
    t.runs.push(value);
  }
  return t;
}

export async function judged(ctx: TestContext, what: string, limit: number, t: Timed): Promise<void> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const verdict = judgeLimit({ limit, runs: t.runs, fingerprint: machine, loads: t.loads, idle: t.idle });
  const calm = judgeLimit({ limit, runs: t.runs, fingerprint: machine, loads: calmLoads(t.loads.length), idle: t.idle });
  const cores = t.idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');
  const told = `${what}: five runs ${t.runs.map((r) => r.toFixed(3)).join(', ')} against ${limit}, cores idle over each ${cores}, `
    + `one-minute load at each run's start and end ${t.loads.map((l) => `${l.start}/${l.end}`).join(', ')} (planted above the ${CORES} cores), `
    + `on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`#3237 ${told}`);
  expect(verdict.status, `FAIL ${told}`).not.toBe('FAIL');
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED ${told}`);
  const unloaded = t.idle.every((c) => c !== null && c >= 1000);
  if (unloaded && calm.status !== 'INCONCLUSIVE') {
    expect(verdict.status, `the judge decided by the one-minute load: on a fit reference Mac, with every run leaving a core or more idle, the same five runs read ${calm.status} at a load of 0 and ${verdict.status} at the planted load of ${PINNED_LOAD}. ${told}`).toBe(calm.status);
  }
  if (verdict.status !== 'PASS') ctx.skip(`INCONCLUSIVE ${told}`);
}

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key === 'AI_AGENT') delete process.env[key];
const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `dj3237r-${tag}-`)));
  made.push(dir);
  return dir;
}

export function shop(tag: string): string {
  const dir = join(tempDir(tag), 'shop');
  cpSync(SHOP, dir, { recursive: true });
  const done = join(dir, '.deepbuild', 'done.yaml');
  writeFileSync(done, readFileSync(done, 'utf8').replace('up: "node server.mjs"', `up: ${JSON.stringify(`${process.execPath} server.mjs`)}`));
  return dir;
}

export interface Step { id: string; state: string; stops: number | null }
export interface Round { ok: boolean; error: string; journeyMs: number | null; keysMs: number | null; steps: Step[] }
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const asObject = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
function parsed(line: string): Record<string, unknown> | null {
  try {
    return asObject(JSON.parse(line));
  } catch {
    return null;
  }
}
function roundOf(o: Record<string, unknown>): Round {
  const steps = Array.isArray(o['steps']) ? o['steps'].flatMap((s: unknown) => {
    const x = asObject(s);
    return x ? [{ id: str(x['id']), state: str(x['state']), stops: num(x['stops']) }] : [];
  }) : [];
  return { ok: o['ok'] === true, error: str(o['error']), journeyMs: num(o['journeyMs']), keysMs: num(o['keysMs']), steps };
}

const runners: Rounds[] = [];
export class Rounds {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly side: string;
  private readonly lines: string[] = [];
  private wake: (() => void) | null = null;
  private gone = false;
  private err = '';

  private constructor(child: ChildProcessWithoutNullStreams, side: string) {
    this.child = child;
    this.side = side;
    createInterface({ input: child.stdout }).on('line', (line) => { this.lines.push(line); this.poke(); });
    child.stderr.on('data', (c: Buffer) => { this.err = `${this.err}${c.toString('utf8')}`.slice(-4000); });
    child.on('close', () => { this.gone = true; this.poke(); });
  }

  static async start(side: string, repo: string, checkout: string, mode: 'journey' | 'keys'): Promise<Rounds> {
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: tempDir('home') };
    const r = new Rounds(spawn(process.execPath, [RUNNER, repo, checkout, mode], { cwd: checkout, env }), side);
    runners.push(r);
    await r.next('ready');
    return r;
  }

  private poke(): void {
    const wake = this.wake;
    this.wake = null;
    wake?.();
  }

  private async next(kind: string): Promise<Record<string, unknown>> {
    for (;;) {
      while (this.lines.length) {
        const o = parsed(this.lines.shift()!);
        if (o && o['kind'] === kind) return o;
      }
      if (this.gone) throw Error(`the ${this.side} journey runner ended before its ${kind} line: ${this.err}`);
      await new Promise<void>((resolve) => { this.wake = resolve; });
    }
  }

  async round(): Promise<Round> {
    this.child.stdin.write('go\n');
    return roundOf(await this.next('round'));
  }

  async close(): Promise<void> {
    if (!this.child.stdin.writableEnded) this.child.stdin.end();
    if (this.gone) return;
    const closed = new Promise<void>((resolve) => { this.child.once('close', () => resolve()); });
    // deadline: a runner closes its supervisor and record once its stdin ends; one that hangs is killed by its own PID
    const timer = setTimeout(() => { this.child.kill('SIGKILL'); }, 60_000);
    await closed;
    clearTimeout(timer);
  }
}

function step(what: string, command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): void {
  const r = spawnSync(command, args, {
    cwd, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: one install, export or build step of a tree; a hung one fails the test BLOCKED instead of running on
    timeout: 600_000,
  });
  if (r.status !== 0) throw Error(`BLOCKED: ${what} (${command} ${args.join(' ')}, exit ${String(r.status)}${r.error ? `, ${r.error.message}` : ''}): ${`${r.stdout ?? ''}${r.stderr ?? ''}`.slice(-3000)}`);
}

const ENTRIES = ['asks', 'checks-journey', 'env-local', 'evidence', 'record', 'supervisor'].map((p) => `@deepbuild/${p}`);
function packagesFor(root: string): string[] {
  const dirs = new Map<string, string>();
  for (const d of readdirSync(join(root, 'packages'))) {
    const file = join(root, 'packages', d, 'package.json');
    if (!existsSync(file)) continue;
    const name: unknown = asObject(JSON.parse(readFileSync(file, 'utf8')))?.['name'];
    if (typeof name === 'string') dirs.set(name, d);
  }
  const seen = new Set<string>();
  const queue = [...ENTRIES];
  while (queue.length) {
    const name = queue.pop()!;
    const d = dirs.get(name);
    if (seen.has(name) || d === undefined) continue;
    seen.add(name);
    const deps = asObject(asObject(JSON.parse(readFileSync(join(root, 'packages', d, 'package.json'), 'utf8')))?.['dependencies']) ?? {};
    for (const dep of Object.keys(deps)) if (dirs.has(dep)) queue.push(dep);
  }
  return [...seen].sort();
}

const NATIVE = ['deep-journey-cdp', 'deep-evidence'];
function buildNative(root: string, side: string): void {
  const target = join(root, 'target');
  step(`the ${side}'s release journey engine and evidence scrubber build`, 'cargo', ['build', '--locked', '--release', ...NATIVE.flatMap((c) => ['-p', c])], root, { ...process.env, RUSTC_WRAPPER: '', CARGO_TARGET_DIR: target });
  const now = new Date();
  for (const program of NATIVE) {
    const built = join(target, 'release', program);
    if (!existsSync(built)) throw Error(`BLOCKED: the ${side}'s release ${program} is missing after its build: ${built}`);
    utimesSync(built, now, now);
  }
}

function build(root: string, side: string): void {
  step(`the ${side}'s journey kind and the packages it runs with build`, 'npm', ['run', 'build', ...packagesFor(root).flatMap((p) => ['-w', p])], root, process.env);
  buildNative(root, side);
}

let changeBuilt = false;
export function buildChange(): void {
  if (changeBuilt) return;
  build(REPO, 'checkout');
  changeBuilt = true;
}

export function mergeBase(): string {
  const r = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  const sha = (r.stdout ?? '').trim();
  if (r.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) throw Error(`BLOCKED: no merge base to compare with (git merge-base HEAD origin/main): ${(r.stderr ?? '').trim()}`);
  console.log(`#3237 the merge base: ${sha} (git merge-base HEAD origin/main)`);
  return sha;
}

export function mergeBaseTree(sha: string): string {
  const dir = join(REPO, 'target', 'acceptance-3237-redraft-4688-base', sha.slice(0, 12));
  const done = join(dir, '.prepared');
  if (existsSync(done) && readFileSync(done, 'utf8') === sha) {
    buildNative(dir, 'merge base');
    return dir;
  }
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const tar = `${dir}.tar`;
  step('the merge base exports', 'git', ['archive', '--format=tar', '-o', tar, sha], REPO, process.env);
  step('the merge base unpacks', 'tar', ['-xf', tar, '-C', dir], REPO, process.env);
  rmSync(tar, { force: true });
  step('the merge base installs its packages', 'npm', ['ci', '--no-audit', '--no-fund'], dir, process.env);
  build(dir, 'merge base');
  writeFileSync(done, sha);
  return dir;
}

afterAll(async () => {
  for (const r of runners.splice(0)) await r.close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
},
// deadline: closing each runner is itself bounded at 60 s; this bounds the hook around them
180_000);
