import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, loadavg, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const ID = '#225.18b68534';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const LIMIT_MS = 30;
const RUNS = 5;
const FIELDS = 5;
const STREAMS = 1000;
const STEPS = 60;
const STEP = 0.05;
const TIME = 3;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
interface Load { start: number; end: number }
interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; margin?: number; reason?: string }
interface Benchmark {
  references: { model: string; chip: string; memoryBytes: number }[];
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
}
const benchmark = () => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
function plantLoad(value: number): () => void {
  const real = kernel.loadavg;
  kernel.loadavg = () => [value, value, value];
  syncBuiltinESMExports();
  return () => {
    kernel.loadavg = real;
    syncBuiltinESMExports();
  };
}

function buildShow(dir: string): { path: string; error: string } {
  const args = ['build', '--locked', '--release', '--bin', 'deep-show'];
  const rustup = '/opt/homebrew/opt/rustup/bin';
  const env = { ...process.env, PATH: existsSync(rustup) ? `${rustup}${delimiter}${process.env['PATH'] ?? ''}` : (process.env['PATH'] ?? '') };
  const r = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' }); // deadline: a first release build of deep-show takes many minutes; this only turns a hung cargo into a failure
  if (r.error) return { path: '', error: `cargo could not run or did not finish: ${r.error.message}` };
  if (r.status !== 0) return { path: '', error: `cargo ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-4000)}` };
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const path = join(dir, 'deep-show');
  copyFileSync(join(target, 'release', 'deep-show'), path);
  return { path, error: '' };
}

const docId = (k: number): string => `01JB225B${String(k).padStart(18, '0')}`;
const YOU_PEER: JsonObject = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
  { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];

function starts(k: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < 40; i++) for (let j = 0; j < 25; j++) out.push([-1 + (2 * i) / 39 + k / 1000, -1 + (2 * j) / 24]);
  return out;
}

function film(k: number): JsonObject {
  return {
    format: 1, profile: 'film', title: `Vector field budget ${k}`, description: `The #225 budget's field ${k}: 1,000 streams of 60 steps.`,
    size: [640, 480], transport: { span: '1s' }, requires: { modules: { data: '^1' } },
    items: {
      field: {
        id: 'field', kind: 'vector_field@1', name: 'Item field', order: 'a0',
        params: { fn: { x: '-y', y: 'x' }, streams: { starts: { points: starts(k) }, step: STEP, time: TIME } },
      },
    },
  };
}

function scenario(evidence: string): JsonObject {
  const calls: JsonObject[] = [];
  const docs: JsonObject = {};
  for (let k = 0; k < FIELDS; k++) {
    docs[docId(k)] = { panel: 'main' };
    calls.push({ call: 'deep show', peer: YOU_PEER, doc: docId(k), document: film(k), include: ['issues'] });
    calls.push({ call: 'vector_field', doc: docId(k), item: 'field' });
  }
  return {
    evidence,
    sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Claude Code: vector field budget', process: { pid: 4100, start: 1_000 } } },
    processes: PROCESSES,
    panels: { main: { rect: [0, 0, 1920, 1080] } },
    docs,
    calls,
  };
}

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const brief = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

function integrations(replies: unknown[]): { ms: number[]; problems: string[] } {
  const ms: number[] = [];
  const problems: string[] = [];
  for (let k = 0; k < FIELDS; k++) {
    const shown = replies[2 * k];
    const answer = replies[2 * k + 1];
    if (!isObject(shown) || shown['outcome'] !== 'presented') problems.push(`field ${k}: deep show did not present the film: ${brief(shown)}`);
    const errors = isObject(shown) && Array.isArray(shown['issues']) ? shown['issues'].filter((i) => isObject(i) && i['severity'] === 'error') : [];
    if (errors.length) problems.push(`field ${k}: the check raised errors: ${brief(errors)}`);
    if (!isObject(answer) || answer['outcome'] !== 'answered' || !Array.isArray(answer['streams'])) { problems.push(`field ${k}: vector_field answered no streams: ${brief(answer)}`); continue; }
    const streams = answer['streams'];
    if (streams.length !== STREAMS) problems.push(`field ${k}: ${streams.length} streams, not ${STREAMS}`);
    const short = streams.filter((s) => !isObject(s) || !Array.isArray(s['points']) || s['points'].length !== STEPS + 1).length;
    if (short) problems.push(`field ${k}: ${short} streams are not ${STEPS} steps (${STEPS + 1} points)`);
    const took = answer['integrate_ms'];
    if (typeof took !== 'number' || !Number.isFinite(took) || took <= 0) problems.push(`field ${k}: integrate_ms is ${brief(took)}, not a time the check measured`);
    else ms.push(took);
  }
  return { ms, problems };
}

describe(`${ID} budgets on the reference Mac in the local preflight`, () => {
  it(`${ID} 1,000 streams of 60 steps integrate in under 30 ms at check`, async (ctx: TestContext) => {
    const { references, fingerprint, idleMark, idleSince, judgeLimit } = await benchmark();
    const dir = mkdtempSync(join(tmpdir(), 'deep-225-budget-'));
    const cores = cpus().length;
    const restore = plantLoad(2 * cores + 1);
    try {
      const built = buildShow(dir);
      expect(built.error, `FAIL deep-show does not build in release, so nothing was timed`).toBe('');
      const once = (): { reading: number; load: Load; idle: number | null; problems: string[] } => {
        const input = `${JSON.stringify(scenario(dir))}\n`;
        const start = loadavg()[0]!;
        const mark = idleMark();
        const r = spawnSync(built.path, ['run'], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' }); // deadline: one deep-show run of five fields takes seconds; this only turns a hang into a failure
        const idle = idleSince(mark);
        const load = { start, end: loadavg()[0]! };
        const problems: string[] = [];
        if (r.error || r.status !== 0) problems.push(`deep-show run did not exit 0 (${r.error?.message ?? r.signal ?? r.status}): ${(r.stderr ?? '').slice(-2000)}`);
        const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
        let out: unknown = null;
        try { out = lines.length === 1 ? JSON.parse(lines[0]!) : null; } catch { out = null; }
        if (!isObject(out) || out['ok'] !== true || !Array.isArray(out['replies'])) {
          problems.push(`deep-show run gave no accepted answer line: ${(r.stdout ?? '').slice(0, 1500)}`);
          return { reading: NaN, load, idle, problems };
        }
        const got = integrations(out['replies']);
        problems.push(...got.problems);
        return { reading: got.ms.reduce((a, b) => a + b, 0) / Math.max(1, got.ms.length), load, idle, problems };
      };
      const warm = once();
      expect(warm.problems, 'FAIL the warm-up run did not integrate the 1,000 streams').toEqual([]);
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let r = 0; r < RUNS; r++) {
        const run = once();
        expect(run.problems, `FAIL run ${r + 1} did not integrate the 1,000 streams of 60 steps`).toEqual([]);
        runs.push(run.reading);
        loads.push(run.load);
        idle.push(run.idle);
        console.log(`${ID} run ${r + 1}: ${run.reading.toFixed(3)} ms an integration (mean of ${FIELDS}); cores idle ${run.idle === null ? 'unread' : (run.idle / 1000).toFixed(2)}; planted 1-minute load ${run.load.start} to ${run.load.end} on ${cores} cores`);
      }
      expect(loads.every((l) => l.start > cores && l.end > cores), `FAIL the planted load did not take: ${JSON.stringify(loads)} on ${cores} cores`).toBe(true);
      const machine = fingerprint();
      const judged = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      console.log(`${ID} ${brief(machine, 400)}; runs ${JSON.stringify(runs)} ms against ${LIMIT_MS} ms; idle ${JSON.stringify(idle)}; loads ${JSON.stringify(loads)}; ${judged.status}${judged.reason ? ` (${judged.reason})` : ''}`);
      if (judged.status === 'BLOCKED') throw Error(`BLOCKED ${judged.reason}`);
      if (judged.status === 'INCONCLUSIVE') {
        const fit = references.some((m) => m.model === machine.model && m.chip === machine.chip && m.memoryBytes === machine.memoryBytes)
          && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
        const free = idle.every((i) => i !== null && i >= 1000);
        const margin = judged.margin ?? 0.05;
        const mixed = !runs.every((x) => x <= LIMIT_MS) && !runs.every((x) => x > LIMIT_MS * (1 + margin));
        expect(fit && free && !mixed, `the judge read the load: INCONCLUSIVE on a fit reference Mac with every run's idle at least one core (${JSON.stringify(idle)}) beside a planted load of ${loads[0]!.start} on ${cores} cores: ${judged.reason}`).toBe(false);
        ctx.skip(`INCONCLUSIVE ${judged.reason}; runs ${JSON.stringify(runs)} ms`);
        return;
      }
      expect(judged.status, `FAIL all five runs ${JSON.stringify(runs)} ms an integration are over ${LIMIT_MS} ms by more than the ${((judged.margin ?? 0) * 100).toFixed(1)}% margin`).toBe('PASS');
    } finally {
      restore();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 4_000_000); // deadline: the release build plus six deep-show runs; this only turns a hang into a failure
});
