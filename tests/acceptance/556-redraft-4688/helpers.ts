import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';

export type Obj = Record<string, unknown>;

export const TAG = '#556.eb50d272';
export const REPO = join(import.meta.dirname, '..', '..', '..');
export const RUNS = 5;

type Os = { cpus(): unknown[]; loadavg(): number[]; tmpdir(): string };
const os = createRequire(import.meta.url)('node:os') as Os;
export const CORES = os.cpus().length;
export const PLANTED_LOAD = CORES + 8;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
export const load = (): number => os.loadavg()[0] ?? Number.NaN;

export interface Judged { status: string; reason?: string; runs?: number[] }
export interface Bench {
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  fingerprint(): Obj;
  judgeLimit(o: { limit: number; runs: number[]; fingerprint: Obj; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}
export const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

const scratch = mkdtempSync(join(os.tmpdir(), 'da556-budget-'));
const children: ChildProcessWithoutNullStreams[] = [];
afterAll(() => {
  for (const child of children.splice(0)) {
    child.stdin.end();
    if (child.pid !== undefined && child.exitCode === null) {
      try { process.kill(child.pid, 'SIGTERM'); } catch { void 0; }
    }
  }
  rmSync(scratch, { recursive: true, force: true });
});

const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
export function releaseBin(name: string, pkg: string): string {
  const bin = join(targetDir(), 'release', name);
  if (!existsSync(bin)) expect.fail(`BLOCKED: no release build of ${name} at ${bin}: run cargo build --locked --release -p ${pkg} --bin ${name} first`);
  return bin;
}

const FIXTURES = join(REPO, 'packages', 'checks', 'playtest', 'fixtures');
interface ReachData { pieces: Record<string, Obj>; plays: Record<string, Obj>; bots: Record<string, Obj>; playtest: Obj }
export interface Crawler { piece: Obj; assets: Record<string, string>; play: Obj; playtest: Obj; descender: Obj }
export function crawler(): Crawler {
  const data = JSON.parse(readFileSync(join(FIXTURES, 'reach.json'), 'utf8')) as ReachData;
  const program = readFileSync(join(FIXTURES, 'crawler.wasm'));
  const sha = createHash('sha256').update(program).digest('hex');
  const piece = data.pieces['crawler']!;
  const items = Object.fromEntries(Object.entries(piece['items'] as Record<string, { params: Obj }>).map(([id, item]) => [id, { ...item, params: { ...item.params, program: sha } }]));
  return { piece: { ...piece, items }, assets: { [sha]: program.toString('base64') }, play: data.plays['crawler']!, playtest: data.playtest, descender: data.bots['descender']! };
}

class Replica {
  private buffer = '';
  private readonly waiting: { done(v: Obj): void; fail(e: Error): void }[] = [];
  private exited: Error | null = null;
  constructor(private readonly child: ChildProcessWithoutNullStreams) {
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let at = this.buffer.indexOf('\n'); at >= 0; at = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, at);
        this.buffer = this.buffer.slice(at + 1);
        if (line.trim()) this.waiting.shift()?.done(JSON.parse(line) as Obj);
      }
    });
    child.on('exit', (code, signal) => {
      this.exited = Error(`deep-drive exited ${String(signal ?? code)} before replying`);
      for (const w of this.waiting.splice(0)) w.fail(this.exited);
    });
  }
  next(send?: string): Promise<Obj> {
    return new Promise<Obj>((done, fail) => {
      if (this.exited) return fail(this.exited);
      this.waiting.push({ done, fail });
      if (send) this.child.stdin.write(send);
    });
  }
}

export interface Counted { plays: number; bots: number; replays: number; spans: string[] }

export class Pool {
  private readonly free: Replica[];
  private readonly queue: ((r: Replica) => void)[] = [];
  counted: Counted = { plays: 0, bots: 0, replays: 0, spans: [] };
  private constructor(readonly size: number, replicas: Replica[]) { this.free = [...replicas]; }

  static async open(n: number, bin: string): Promise<Pool> {
    const replicas = await Promise.all(Array.from({ length: n }, async (_, i) => {
      const out = join(scratch, `replica-${children.length}-${i}`);
      mkdirSync(out, { recursive: true });
      const child = spawn(bin, ['--out', out], { stdio: ['pipe', 'pipe', 'pipe'] });
      child.stderr.resume();
      children.push(child);
      const r = new Replica(child);
      const ready = await r.next();
      if (ready['ready'] !== true) throw Error(`deep-drive didn't start: ${JSON.stringify(ready)}`);
      return r;
    }));
    return new Pool(n, replicas);
  }

  async call(line: Obj): Promise<Obj> {
    const r = this.free.shift() ?? (await new Promise<Replica>((done) => this.queue.push(done)));
    try {
      return await r.next(`${JSON.stringify(line)}\n`);
    } finally {
      const waiter = this.queue.shift();
      if (waiter) waiter(r);
      else this.free.push(r);
    }
  }

  async play(c: Crawler, run: Obj): Promise<Obj> {
    this.counted.plays++;
    if (run['bot'] !== undefined && run['track'] === undefined) {
      this.counted.bots++;
      this.counted.spans.push(JSON.stringify(run['span']));
    }
    if (run['track'] !== undefined) this.counted.replays++;
    const reply = await this.call({ call: 'play', piece: c.piece, assets: c.assets, ...run });
    if (reply['ok'] !== true) throw Error(typeof reply['error'] === 'string' ? reply['error'] : JSON.stringify(reply['error'] ?? reply));
    return reply;
  }
}

export interface Failure { test: string; message: string }
export interface CheckResult { outcome: string; testsRun: number; failures: Failure[]; reach?: { floors: Obj[]; coverage: Record<string, number>; search_ms: number } }
export type Runner = (spec: Obj) => Promise<CheckResult>;
export type PlayFn = (piece: string, run: Obj) => Promise<Obj>;

export async function plugin(play: PlayFn): Promise<{ checks: Map<string, Runner>; lockPlay: (p: Obj) => Obj }> {
  const entry = (await import(join(REPO, 'packages', 'checks', 'playtest', 'index.ts'))) as { default: (deep: Obj) => void; lockPlay: (p: Obj) => Obj };
  const checks = new Map<string, Runner>();
  entry.default({
    registerCheck: (kind: string, runner: Runner) => { checks.set(kind, runner); },
    canvas: { play },
    source: { ask: async () => ({ status: null, body: '' }) },
  });
  for (const kind of ['playtest', 'rules.legal', 'grid.reach']) expect(checks.get(kind), `the playtest plug-in registers ${kind} through deep.registerCheck`).toBeTypeOf('function');
  return { checks, lockPlay: entry.lockPlay };
}

export function bake(bin: string, line: Obj): Obj {
  const out = spawnSync(bin, [], { input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (out.status !== 0) throw Error(`deep-logic exited ${String(out.status)}: ${out.stderr.slice(-2000)}`);
  return JSON.parse(out.stdout.trim().split('\n').at(-1) ?? '{}') as Obj;
}

export const told = (r: CheckResult): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 2000) || '(none)'}`;

export interface Timed { seconds: number; idle: number | null; loads: { start: number; end: number } }

export async function timed(work: () => Promise<number>, b: Bench): Promise<Timed> {
  const start = load();
  const mark = b.idleMark();
  const seconds = await work();
  const idle = b.idleSince(mark);
  return { seconds, idle, loads: { start, end: load() } };
}

export async function fitReference(b: Bench, fingerprint: Obj): Promise<boolean> {
  const probe = b.judgeLimit({
    limit: 1,
    runs: Array.from({ length: RUNS }, () => 0),
    fingerprint,
    loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })),
    idle: Array.from({ length: RUNS }, () => CORES * 1000),
  });
  return probe.status === 'PASS';
}

export interface Verdict { what: string; limit: number; runs: Timed[]; judged: Judged }

export function reading(v: Verdict): string {
  const runs = v.runs.map((r) => `${r.seconds.toFixed(3)} s (idle ${String(r.idle)}, load ${r.loads.start.toFixed(1)} to ${r.loads.end.toFixed(1)})`).join(', ');
  return `${v.what} against ${v.limit} s: ${v.judged.status}${v.judged.reason ? ` (${v.judged.reason})` : ''}; runs ${runs}`;
}

export function judge(b: Bench, what: string, limit: number, runs: Timed[], fingerprint: Obj): Verdict {
  const judged = b.judgeLimit({ limit, runs: runs.map((r) => r.seconds), fingerprint, loads: runs.map((r) => r.loads), idle: runs.map((r) => r.idle) });
  return { what, limit, runs, judged };
}

export const pinned = (v: Verdict): boolean => v.runs.every((r) => r.loads.start > CORES && r.loads.end > CORES);
export const coreIdle = (v: Verdict): boolean => v.runs.every((r) => r.idle !== null && r.idle >= 1000);
