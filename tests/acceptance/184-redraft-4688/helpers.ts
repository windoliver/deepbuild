import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CORES = os.cpus().length;
export const PINNED_LOAD = CORES * 2 + 8;
Object.defineProperty(os, 'loadavg', { value: (): number[] => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD], writable: true, configurable: true });
syncBuiltinESMExports();

export type Obj = Record<string, unknown>;
export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string; runs?: number[]; margin?: number; limit?: number }
export interface JudgeArgs { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }
interface Bench {
  judgeLimit(args: JudgeArgs): Verdict;
  fingerprint(): Obj;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
}
interface CanvasJudge { judgeFloor(args: JudgeArgs): Verdict; FLOORS: Set<string> }
interface BudgetTasks { budgetsText(file: string): string }
export interface PlayAnswer { steps: number; entries: Obj[]; fuel: Record<string, number[]>; checkpoints: { step: number; hash: string }[]; final: string }
export interface CheckResult { outcome: string; testsRun: number; failures: { test: string; message: string }[] }
type Play = (piece: string, run: Obj) => Promise<PlayAnswer>;
interface Runner { runPlaytest(input: Obj, play: Play): Promise<CheckResult>; runSeed(seed: number, i: number): number }

const at = (path: string): string => pathToFileURL(join(REPO, path)).href;
const benchUrl = at('scripts/benchmark.mjs');
const judgeUrl = at('benchmarks/canvas-judge.mjs');
const tasksUrl = at('scripts/budget-tasks.mjs');
const runnerUrl = at('packages/checks/playtest/run.ts');
export const bench = (await import(benchUrl)) as Bench;
export const canvasJudge = (await import(judgeUrl)) as CanvasJudge;
export const runner = (await import(runnerUrl)) as Runner;
const budgetTasks = (await import(tasksUrl)) as BudgetTasks;

export const READINGS = 5;
export const SPAN_S = 120;
export const SEED = 184;
export const BUILD_MS = 900_000;
export const PLAY_MS = 600_000;

const made: string[] = [];
const owned = new Set<ChildProcess>();
export function scratch(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(os.tmpdir(), prefix)));
  made.push(dir);
  return dir;
}
export function cleanUp(): void {
  for (const child of owned) if (child.pid !== undefined && child.exitCode === null) child.kill('SIGKILL');
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export const show = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? String(v);
const sha = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

export function budgetTask(id: string): Obj | undefined {
  const budgets = JSON.parse(budgetTasks.budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks?: Obj[] };
  return budgets.tasks?.find((t) => t['id'] === id);
}

function cargo(args: string[]): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = { ...process.env, RUSTC_WRAPPER: '' };
    delete env['CARGO_TARGET_DIR'];
    delete env['CARGO_BUILD_TARGET_DIR'];
    const child = spawn('cargo', args, { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] });
    owned.add(child);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => { out = `${out}${d}`.slice(-4000); });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { out = `${out}${d}`.slice(-4000); });
    // deadline: a build that hangs ends BLOCKED instead of holding the lane past its cap
    const timer = setTimeout(() => { out += `\nkilled after ${BUILD_MS} ms`; child.kill('SIGKILL'); }, BUILD_MS);
    const done = (code: number | null, extra = ''): void => { clearTimeout(timer); owned.delete(child); resolve({ code, out: `${out}${extra}` }); };
    child.on('error', (error) => done(null, error.message));
    child.on('close', (code) => done(code));
  });
}

const DRIVE = join(REPO, 'target', 'release', 'deep-drive');
const LOGIC = join(REPO, 'target', 'release', 'deep-logic');
export interface Binaries { drive: string; logic: string; unkept: string }

async function built(args: string[], what: string): Promise<void> {
  const r = await cargo(args);
  if (r.code !== 0) throw Error(`BLOCKED: ${what} did not build (cargo ${args.join(' ')} exited ${r.code}): ${r.out.slice(-2000)}`);
}

export async function buildAll(): Promise<Binaries> {
  const keep = scratch('deep-184-unkept-');
  const unkept = join(keep, 'deep-drive');
  let planted: Error | null = null;
  try {
    await built(['build', '--locked', '--release', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'test-renders-unkept-frames'], 'the planted replica that renders frames it doesn\'t keep');
    copyFileSync(DRIVE, unkept);
  } catch (error) {
    planted = error as Error;
  } finally {
    await built(['build', '--locked', '--release', '-p', 'deep-replica', '--bin', 'deep-drive'], 'the optimized replica deep-drive');
  }
  if (planted) throw planted;
  await built(['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], 'the optimized deep-logic');
  for (const path of [DRIVE, LOGIC, unkept]) if (!existsSync(path)) throw Error(`BLOCKED: no binary at ${path} after its build`);
  if (sha(DRIVE) === sha(unkept)) throw Error('BLOCKED: the planted deep-drive is byte for byte the clean one, so the plant was not built');
  return { drive: DRIVE, logic: LOGIC, unkept };
}

export interface Maze { piece: Obj; assets: Record<string, string>; route: Obj; policy: Obj }
export function maze(): Maze {
  const dir = join(REPO, 'packages', 'checks', 'playtest', 'fixtures');
  const program = readFileSync(join(dir, 'maze.wasm'));
  const bot = readFileSync(join(dir, 'route-bot.wasm'));
  const [p, b] = [program, bot].map((x) => createHash('sha256').update(x).digest('hex')) as [string, string];
  const params = { program: p, step_rate: 60, reads: ['arrow'], writes: { pos: { type: 'i32', count: 2 }, won: { type: 'i32' }, presses: { type: 'i32' } } };
  return {
    piece: { seed: SEED, class: 'figure', controls: { arrow: { kind: 'slider', range: [0, 3], increment: 1, default: 0 } }, items: { maze: { kind: 'logic@1', params } } },
    assets: { [p]: program.toString('base64'), [b]: bot.toString('base64') },
    route: { logic: { program: b, reads: ['maze.pos'], plays: { press: 'arrow' } } },
    policy: { policy: { pick: { arrow: { from: [0, 1, 2, 3], every: 0.25 } } } },
  };
}

interface Replica { child: ChildProcess; call(line: Obj): Promise<Obj> }
export class Pool {
  private readonly all: Replica[];
  private free: Replica[];
  private waiting: ((r: Replica) => void)[] = [];
  private constructor(all: Replica[]) {
    this.all = all;
    this.free = [...all];
  }

  static async open(bin: string, n: number): Promise<Pool> {
    const out = scratch('deep-184-replica-');
    const all = await Promise.all(Array.from({ length: n }, async (_, i) => {
      const child = spawn(bin, ['--out', join(out, String(i))], { stdio: ['pipe', 'pipe', 'pipe'] });
      owned.add(child);
      let buffer = '';
      let stderr = '';
      const replies: ((line: Obj | null) => void)[] = [];
      child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr = `${stderr}${d}`.slice(-2000); });
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        buffer += d;
        for (let k = buffer.indexOf('\n'); k >= 0; k = buffer.indexOf('\n')) {
          const line = buffer.slice(0, k);
          buffer = buffer.slice(k + 1);
          let parsed: Obj | null;
          try { parsed = JSON.parse(line) as Obj; } catch { parsed = null; }
          replies.shift()?.(parsed);
        }
      });
      child.on('close', () => { for (const r of replies.splice(0)) r(null); });
      child.stdin!.on('error', () => undefined);
      const next = (what: string): Promise<Obj> => new Promise((resolve, reject) => {
        // deadline: a replica that never answers fails the reading instead of hanging the lane
        const timer = setTimeout(() => reject(Error(`deep-drive ${i} gave no reply to ${what} within ${PLAY_MS} ms; stderr ${stderr}`)), PLAY_MS);
        replies.push((line) => {
          clearTimeout(timer);
          if (line) resolve(line);
          else reject(Error(`deep-drive ${i} ended or wrote a line that isn't JSON before it answered ${what}; stderr ${stderr}`));
        });
      });
      const ready = await next('its start');
      if (ready['ready'] !== true) throw Error(`BLOCKED: deep-drive didn't start: ${show(ready)}`);
      return { child, call: (line: Obj) => { const r = next(String(line['call'])); child.stdin!.write(`${JSON.stringify(line)}\n`); return r; } };
    }));
    return new Pool(all);
  }

  async play(line: Obj): Promise<PlayAnswer> {
    const r = this.free.shift() ?? (await new Promise<Replica>((done) => this.waiting.push(done)));
    try {
      const reply = await r.call(line);
      if (reply['ok'] !== true) throw Error(`a play was refused: ${show(reply)}`);
      return reply as unknown as PlayAnswer;
    } finally {
      const waiter = this.waiting.shift();
      if (waiter) waiter(r);
      else this.free.push(r);
    }
  }

  close(): void {
    for (const r of this.all) {
      r.child.stdin!.end();
      owned.delete(r.child);
      if (r.child.exitCode === null) r.child.kill('SIGKILL');
    }
  }
}

export function bake(logic: string, m: Maze, steps: number): number[] {
  const line = { call: 'bake', piece: { ...m.piece, assets: m.assets }, track: [], steps };
  const out = spawnSync(logic, [], { input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (out.status !== 0) throw Error(`deep-logic bake exited ${out.status}: ${out.stderr.slice(-2000)}`);
  const reply = JSON.parse(out.stdout.trim().split('\n').at(-1) ?? 'null') as { steps?: { items: Record<string, { fuel: number }> }[] } | null;
  if (!Array.isArray(reply?.steps)) throw Error(`deep-logic's bake answered no steps: ${show(reply)}`);
  return reply.steps.map((s) => s.items['maze']?.fuel ?? Number.NaN);
}

export interface Measured { runs: number[]; loads: Load[]; idle: (number | null)[] }
export async function readings(once: () => Promise<number>): Promise<Measured> {
  await once();
  const m: Measured = { runs: [], loads: [], idle: [] };
  for (let n = 0; n < READINGS; n++) {
    const start = os.loadavg()[0] ?? Number.NaN;
    const mark = bench.idleMark();
    m.runs.push(await once());
    m.idle.push(bench.idleSince(mark));
    m.loads.push({ start, end: os.loadavg()[0] ?? Number.NaN });
  }
  return m;
}

export function fitReferenceMac(fingerprint: unknown, m: Measured): { fit: boolean; why: string } {
  const unloaded = Array.from({ length: READINGS }, () => ({ start: 0, end: 0 }));
  const machine = bench.judgeLimit({ limit: 1, runs: Array.from({ length: READINGS }, () => 0), fingerprint, loads: unloaded, idle: Array.from({ length: READINGS }, () => 1000) });
  const short = m.idle.flatMap((v, k) => (v === null || !(v >= 1000) ? [`run ${k + 1} left ${v === null ? 'unread' : `${v} thousandths of a core`} idle`] : []));
  if (machine.status !== 'PASS') return { fit: false, why: `not a fit reference Mac: ${machine.reason ?? machine.status}` };
  if (short.length) return { fit: false, why: `a run left under one core idle: ${short.join(', ')}` };
  return { fit: true, why: '' };
}
