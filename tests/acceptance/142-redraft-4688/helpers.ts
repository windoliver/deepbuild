import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, expect, type TestContext } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

export const ID = '#142.3a4bcf6d';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const EXPLAIN = join(REPO, 'packs', 'explain-1.0.0');
export const PACKS: Obj[] = [
  { id: 'deepbuild/explain', dir: EXPLAIN },
  { id: 'deepbuild/verbs', dir: join(REPO, 'packs', 'verbs-1.0.0') },
];
export const RECIPES = [
  'dark_math', 'keynote_ui', 'chart_story', 'infographic', 'evidence_board',
  'whiteboard', 'storytime', 'kinetic_type', 'presenter', 'linear_map',
] as const;
export type Recipe = (typeof RECIPES)[number];
export type Stage = '2d' | '3d';
export const EXPAND_LIMIT_MS = 20;
export const RUNS = 5;
export const PRESENTS_PER_RUN = 20;
export const IDLE_FLOOR = 1000;
export const TEST_TIMEOUT = 14_400_000;

export function blocked(why: string): never {
  throw new Error(`BLOCKED: ${why}`);
}

export const isObj = (v: Json | undefined): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: Json | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export interface Load { start: number; end: number }
export type Machine = { [key: string]: unknown };
export interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; margin?: number }
interface Mark { at: number; ticks: unknown }
interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
interface Benchmark {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
  fingerprint(): Machine;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  references: Reference[];
}
export const benchmark = async (): Promise<Benchmark> =>
  (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };

export function usePinnedLoad(): void {
  const real = kernel.loadavg;
  beforeAll(() => {
    const planted = cpus().length * 4;
    kernel.loadavg = () => [planted, planted, planted];
    syncBuiltinESMExports();
  });
  afterAll(() => {
    kernel.loadavg = real;
    syncBuiltinESMExports();
  });
}

const oneMinuteLoad = (): number => loadavg()[0] ?? Number.NaN;

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-142r-')); made.push(d); return d; };
}

export interface Example { recipe: Recipe; file: string; document: Obj; instance: string; bytes: number; seconds: number; size: [number, number] }

export function example(recipe: Recipe): Example {
  const file = join(EXPLAIN, 'examples', `${recipe}.json`);
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    blocked(`explain.${recipe}'s example can't be read at ${file}: ${(e as Error).message}`);
  }
  const document = JSON.parse(text) as Json;
  if (!isObj(document)) blocked(`explain.${recipe}'s example at ${file} is not a document: ${shown(document, 300)}`);
  const items = isObj(document['items']) ? document['items'] : {};
  const instance = Object.keys(items).find((id) => {
    const item = items[id];
    return isObj(item) && typeof item['kind'] === 'string' && item['kind'].startsWith(`explain.${recipe}@`);
  });
  if (instance === undefined) blocked(`explain.${recipe}'s example holds no explain.${recipe} instance: ${shown(document, 600)}`);
  const transport = isObj(document['transport']) ? document['transport'] : {};
  const span = /^(\d+(?:\.\d+)?)s$/.exec(String(transport['span'] ?? ''));
  if (!span) blocked(`explain.${recipe}'s example has no span in seconds: ${shown(document['transport'], 200)}`);
  const size = document['size'];
  if (!Array.isArray(size) || size.length !== 2 || !size.every((n) => typeof n === 'number' && n > 0)) blocked(`explain.${recipe}'s example has no size: ${shown(size ?? null, 200)}`);
  return {
    recipe, file, document, instance,
    bytes: Buffer.byteLength(JSON.stringify(document)),
    seconds: Number(span[1]),
    size: [size[0] as number, size[1] as number],
  };
}

export function onStage(ex: Example, stage: Stage): Obj {
  const document = JSON.parse(JSON.stringify(ex.document)) as Obj;
  const item = (document['items'] as Obj)[ex.instance] as Obj;
  const params = isObj(item['params']) ? item['params'] : {};
  item['params'] = { ...params, stage };
  return document;
}

type Bin = 'deep-show' | 'deep-gpu';
const CARGO: Record<Bin, string[]> = {
  'deep-show': ['--bin', 'deep-show', '--no-default-features', '--features', 'full'],
  'deep-gpu': ['--bin', 'deep-gpu'],
};

function buildRelease(bin: Bin, dir: string): { bin?: string; error?: string } {
  const cargo = ['cargo', 'build', '--locked', '--release', ...CARGO[bin]];
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--', ...cargo], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    timeout: 7_200_000, // deadline: one release build, queued behind the machine's build slot, on a loaded machine
  });
  if (r.error) return { error: `${cargo.join(' ')} could not run: ${r.error.message}` };
  if (r.status !== 0) return { error: `${cargo.join(' ')} exited ${r.status}:\n${`${r.stdout}${r.stderr}`.slice(-4000)}` };
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const out = join(dir, `${bin}-release`);
  copyFileSync(join(target, 'release', bin), out);
  return { bin: out };
}

export function useRelease(bin: Bin): () => string {
  let dir = '';
  let made: { bin?: string; error?: string } | null = null;
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (!made) {
      dir = mkdtempSync(join(tmpdir(), 'deep-142r-bin-'));
      made = buildRelease(bin, dir);
    }
    if (made.error || !made.bin) blocked(`${bin} doesn't build in release here, so nothing was timed: ${made.error ?? 'no binary'}`);
    return made.bin;
  };
}

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const YOU_PEER: Obj = { pid: 3002, start: 3_000 };

export function presentScenario(evidence: string, document: Obj, count: number): Obj {
  const ids = Array.from({ length: count }, (_, k) => ulid('01JB142D', k + 1));
  return {
    evidence,
    sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Claude Code: film recipes', process: { pid: 4100, start: 1_000 } } },
    processes: [
      { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
      { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
    ],
    panels: { main: { rect: [0, 0, 1920, 1080] } },
    docs: Object.fromEntries(ids.map((id) => [id, { panel: 'main' }])),
    packs: PACKS,
    calls: ids.map((doc) => ({ call: 'deep show', peer: YOU_PEER, doc, document, include: ['issues', 'timing'] })),
  };
}

function answerOf(what: string, r: ReturnType<typeof spawnSync>): Obj {
  const out = String(r.stdout ?? '');
  const err = String(r.stderr ?? '');
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`FAIL ${what} overran its bound; stderr: ${err.slice(-2000)}`);
  if (r.error) blocked(`${what} could not start: ${r.error.message}`);
  expect(r.status, `FAIL ${what} exited ${r.status} (${r.signal ?? 'no signal'}); stdout: ${out.slice(0, 1500)}; stderr: ${err.slice(-3000)}`).toBe(0);
  const lines = out.split('\n').filter((l) => l !== '');
  expect(lines.length, `FAIL ${what} answers one line: ${out.slice(0, 1500)}`).toBe(1);
  let answer: Json;
  try { answer = JSON.parse(lines[0]!) as Json; } catch { answer = lines[0]!; }
  expect(isObj(answer) && answer['ok'] === true, `FAIL ${what} accepted the scenario: ${shown(answer, 3000)}`).toBe(true);
  return answer as Obj;
}

export function expandReading(bin: string, ex: Example, evidence: string): number {
  const what = `deep-show run presenting explain.${ex.recipe}'s example ${PRESENTS_PER_RUN} times`;
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input: `${JSON.stringify(presentScenario(evidence, ex.document, PRESENTS_PER_RUN))}\n`, encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    timeout: 600_000, // deadline: twenty checks of one small example; a hung check fails here instead of holding the lane
  });
  const answer = answerOf(what, r);
  const replies = Array.isArray(answer['replies']) ? answer['replies'] : [];
  expect(replies.length, `FAIL ${what}: one reply per call`).toBe(PRESENTS_PER_RUN);
  return Math.max(...replies.map((reply, k) => {
    const o = isObj(reply) ? reply : {};
    expect(o['outcome'], `FAIL ${what}: call ${k + 1} is presented: ${shown(reply, 2000)}`).toBe('presented');
    const errors = (Array.isArray(o['issues']) ? o['issues'] : []).filter((i) => isObj(i) && i['severity'] === 'error');
    expect(errors, `FAIL ${what}: call ${k + 1} raises no error`).toEqual([]);
    const timing = isObj(o['timing']) ? o['timing'] : {};
    const expand = isObj(timing['expand_ms']) ? timing['expand_ms'] : {};
    const ms = expand[ex.instance];
    expect(typeof ms === 'number' && Number.isFinite(ms) && ms >= 0, `FAIL ${what}: call ${k + 1}'s timing.expand_ms.${ex.instance} is the recipe instance's expansion time at check: ${shown(o['timing'] ?? null, 1500)}`).toBe(true);
    return ms as number;
  }));
}

export interface FramePlay { gpu: number; cpu: number; gpuLimit: number; cpuLimit: number; check: string }

export function playReading(bin: string, ex: Example, stage: Stage, look: Obj, folder: string): FramePlay {
  const what = `deep-gpu run's frame_budget of explain.${ex.recipe}'s example on the ${stage} stage`;
  const doc = join(folder, `${ex.recipe}-${stage}.json`);
  writeFileSync(doc, JSON.stringify(onStage(ex, stage)));
  const out = mkdtempSync(join(folder, 'out-'));
  const call: Obj = { call: 'frame_budget', look, writer: 'agent:alpha', doc, render: { seconds: ex.seconds, pixels: ex.size }, packs: PACKS };
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    timeout: 1_800_000, // deadline: a warm-up and five runs of a film of at most 9 s at 60 fps; a hung GPU run fails here
  });
  const answer = answerOf(what, r);
  const replies = Array.isArray(answer['replies']) ? answer['replies'] : [];
  const reply = isObj(replies[0]) ? replies[0] : {};
  if (reply['code'] === 'no_device') blocked(`${what}: no GPU device here: ${shown(reply, 1000)}`);
  expect(reply['code'], `FAIL ${what}: the example is checked and played, not refused: ${shown(reply, 3000)}`).toBeUndefined();
  const limits = isObj(reply['limits']) ? reply['limits'] : {};
  const side = (name: 'gpu' | 'cpu'): { limit: number; p95: number } => {
    const l = isObj(limits[name]) ? limits[name] : {};
    if (name === 'gpu' && l['missing'] !== null && l['missing'] !== undefined) blocked(`${what}: the GPU limit can't be measured without ${shown(l['missing'])}`);
    const limit = l['limit_ms'];
    expect(typeof limit === 'number' && limit > 0, `FAIL ${what}: the ${name} frame limit is a time: ${shown(reply, 2000)}`).toBe(true);
    const runs = Array.isArray(l['runs']) ? l['runs'] : [];
    expect(runs.length, `FAIL ${what}: the ${name} limit carries the check's five runs: ${shown(l, 2000)}`).toBe(RUNS);
    const p95s = runs.map((x) => (isObj(x) ? x['p95_ms'] : null));
    if (p95s.some((p) => typeof p !== 'number' || !Number.isFinite(p))) blocked(`${what}: a run's ${name} p95 falls on an invalid frame, so it isn't read: ${shown(l, 2000)}`);
    return { limit: limit as number, p95: Math.max(...(p95s as number[])) };
  };
  const gpu = side('gpu');
  const cpu = side('cpu');
  return { gpu: gpu.p95, cpu: cpu.p95, gpuLimit: gpu.limit, cpuLimit: cpu.limit, check: String(reply['verdict'] ?? null) };
}

export interface Timed<T> { readings: T[]; idle: (number | null)[]; loads: Load[] }

export async function timedRuns<T>(label: string, step: () => T, said: (t: T) => string): Promise<Timed<T>> {
  const b = await benchmark();
  const warm = step();
  console.log(`${ID} ${label}: warm-up, untimed: ${said(warm)}`);
  const readings: T[] = [];
  const idle: (number | null)[] = [];
  const loads: Load[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = oneMinuteLoad();
    const mark = b.idleMark();
    const reading = step();
    const left = b.idleSince(mark);
    const end = oneMinuteLoad();
    readings.push(reading);
    idle.push(left);
    loads.push({ start, end });
    console.log(`${ID} ${label}: run ${k + 1}: ${said(reading)}; idle ${left === null ? 'not read' : `${left} thousandths of a core`}; one-minute load ${start} at its start, ${end} at its end`);
  }
  return { readings, idle, loads };
}

function unfitness(b: Benchmark, m: Machine): string | null {
  const problems: string[] = [];
  if (!b.references.some((r) => r.model === m['model'] && r.chip === m['chip'] && r.memoryBytes === m['memoryBytes']))
    problems.push(`model ${shown(m['model'] as Json ?? null)}, chip ${shown(m['chip'] as Json ?? null)}, memory ${shown(m['memoryBytes'] as Json ?? null)}: none of ${b.references.map((r) => r.name).join(', ')}`);
  if (m['power'] !== 'ac') problems.push(`power is ${shown(m['power'] as Json ?? null)}, not mains`);
  if (m['lowPowerMode'] !== false) problems.push(`Low Power Mode is ${shown(m['lowPowerMode'] as Json ?? null)}, not off`);
  if (m['thermalState'] !== 'nominal') problems.push(`thermal state is ${shown(m['thermalState'] as Json ?? null)}, not nominal`);
  if (!m['macosBuild']) problems.push('the macOS build is missing');
  return problems.length ? `off a fit reference Mac: ${problems.join('; ')}` : null;
}

export async function gate(ctx: TestContext, label: string): Promise<boolean> {
  const load = oneMinuteLoad();
  if (!(load > cpus().length)) blocked(`the kernel stand-in did not plant the one-minute load above the ${cpus().length} cores: it reads ${load}`);
  const b = await benchmark();
  const unfit = unfitness(b, b.fingerprint());
  if (!unfit) return true;
  console.log(`${ID} ${label}: INCONCLUSIVE ${unfit}; not timed`);
  ctx.skip(`INCONCLUSIVE ${unfit}; ${label} not timed`);
  return false;
}

export interface Limit { what: string; limit: number; runs: number[] }

export async function judge(ctx: TestContext, label: string, limits: Limit[], timed: { idle: (number | null)[]; loads: Load[] }): Promise<void> {
  const b = await benchmark();
  const machine = b.fingerprint();
  const verdicts = limits.map((l) => ({ ...l, verdict: b.judgeLimit({ limit: l.limit, runs: l.runs, fingerprint: machine, loads: timed.loads, idle: timed.idle }) }));
  const said = verdicts.map((v) => `${v.what}: runs ${v.runs.map((r) => r.toFixed(3)).join(', ')} against ${v.limit} → ${v.verdict.status}${v.verdict.reason ? ` (${v.verdict.reason})` : ''}`).join('; ');
  const readings = `idle ${timed.idle.map((i) => (i === null ? 'not read' : String(i))).join(', ')} thousandths; loads ${timed.loads.map((l) => `${l.start}/${l.end}`).join(', ')}; on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}`;
  const line = `${label}: ${said}; ${readings}`;
  console.log(`${ID} ${line}`);
  const statuses = verdicts.map((v) => v.verdict.status);
  if (statuses.every((s) => s === 'PASS')) return;
  if (statuses.includes('FAIL')) expect.fail(`FAIL ${line}`);
  if (statuses.includes('BLOCKED')) blocked(line);
  const unfit = unfitness(b, machine);
  if (unfit) {
    ctx.skip(`INCONCLUSIVE ${unfit}: ${line}`);
    return;
  }
  const short = timed.idle.flatMap((i, k) => (i === null || i < IDLE_FLOOR ? [`run ${k + 1} (${i === null ? 'not read' : i})`] : []));
  if (short.length) {
    ctx.skip(`INCONCLUSIVE a run left under one core idle or its cores weren't read: ${short.join(', ')}: ${line}`);
    return;
  }
  expect.fail(`FAIL judgeLimit read INCONCLUSIVE on a fit reference Mac where every run left one core or more idle, beside a planted one-minute load above the cores: ${line}`);
}
