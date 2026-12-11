import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../..', import.meta.url));
export const ID = '#429.04be27ea';
export const RUNS = 5;
export const COMPILE_LIMIT_MS = 20;
export const DATA_VIEW_LIMIT_MS = 0.5;
export const SHOWPIECE_LIMIT_MS = 4;
export const WARM_UP_FRAMES = 30;
export const TIMED_FRAMES = 300;

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type JsonObject = { [k: string]: Json };

export const tilde = (text: string): string => text.split(homedir()).join('~');
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export class Inconclusive extends Error {
  constructor(reason: string) {
    super(`INCONCLUSIVE: ${tilde(reason)}`);
  }
}
export class Blocked extends Error {
  constructor(reason: string) {
    super(`BLOCKED: ${tilde(reason)}`);
  }
}

const GPU_BIN = join(REPO, 'target', 'release', 'deep-gpu');
const SHOW_BIN = join(REPO, 'target', 'release', 'deep-show');

function buildReleaseBinaries(): string {
  if (process.platform !== 'darwin') return `the GPU layer runs on Metal, and this host is ${process.platform}`;
  const args = ['scripts/throttle.mjs', 'build', '--', 'cargo', 'build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '-p', 'deep-show', '--bin', 'deep-show'];
  const built = spawnSync('node', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (built.error) return `node ${args.join(' ')} could not start: ${built.error.message}`;
  if (built.status !== 0) return `node ${args.join(' ')} exited ${built.status}: ${(built.stderr + built.stdout).split('\n').filter((l) => !/Compiling|Blocking waiting/.test(l)).slice(-40).join('\n')}`;
  return '';
}

export function useBinaries(): { gpu: () => string; show: () => string } {
  let problem = 'the build did not run';
  beforeAll(() => {
    problem = buildReleaseBinaries();
  }, 5_400_000);
  const ready = (bin: string) => () => {
    if (problem) throw new Blocked(`the release deep-gpu and deep-show don't build: ${problem}`);
    return bin;
  };
  return { gpu: ready(GPU_BIN), show: ready(SHOW_BIN) };
}

export function useScratch(): () => string {
  let dir = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-429-budgets-'));
  });
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  return () => dir;
}

function lastJsonLine(stdout: string, what: string): JsonObject {
  const lines = stdout.trim().split('\n').filter((l) => l.startsWith('{'));
  expect(lines.length, `${what} answers a JSON line`).toBeGreaterThan(0);
  return JSON.parse(lines.at(-1)!) as JsonObject;
}

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: string): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const ran = spawnSync(bin, args, { input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000 });
  if (ran.error) throw new Blocked(`deep-gpu ${args.join(' ')} could not run: ${ran.error.message}`);
  const said = tilde(ran.stderr.slice(-2000));
  if (/no (suitable )?adapter|no_device|Metal is not|no GPU/i.test(said)) throw new Blocked(`deep-gpu found no Metal adapter: ${said}`);
  expect(ran.status, `deep-gpu ${args.join(' ')} exits 0: ${said}`).toBe(0);
  const answer = lastJsonLine(ran.stdout, 'deep-gpu run');
  const replies = answer['replies'];
  expect(Array.isArray(replies) && replies.length === calls.length, `deep-gpu answers each call: ${tilde(JSON.stringify(answer).slice(0, 1500))}`).toBe(true);
  const list = (replies as Json[]).map((r) => r as JsonObject);
  const lost = list.find((r) => r['code'] === 'no_device');
  if (lost) throw new Blocked(`deep-gpu has no device: ${tilde(JSON.stringify(lost))}`);
  return list;
}

export const SESSION = { id: 'sess-alpha', thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } };
export const DOC_ID = '01JB429BUDGET0000000000001';

export function showDocument(bin: string, evidence: string, document: JsonObject): JsonObject {
  const scenario = {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } },
    panels: { main: { rect: [0, 0, 1280, 800] } },
    docs: { [DOC_ID]: { panel: 'main' } },
    calls: [{ call: 'deep_show', session: SESSION.id, doc: DOC_ID, document, include: ['issues'] }],
  };
  const ran = spawnSync(bin, ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 });
  if (ran.error) throw new Blocked(`deep-show run could not run: ${ran.error.message}`);
  expect(ran.status, `deep-show run exits 0: ${tilde(ran.stderr.slice(-2000))}`).toBe(0);
  const answer = lastJsonLine(ran.stdout, 'deep-show run');
  const replies = answer['replies'] as Json[] | undefined;
  expect(Array.isArray(replies) && replies.length === 1, `deep-show answers the deep_show call: ${tilde(JSON.stringify(answer).slice(0, 1500))}`).toBe(true);
  return replies![0] as JsonObject;
}

export interface Issue { code: string; path: string; message: string }
export function issuesOf(reply: JsonObject): Issue[] {
  const list = Array.isArray(reply['issues']) ? reply['issues'] : [];
  return list.filter(isObject).map((i) => ({ code: String(i['code']), path: String(i['path'] ?? ''), message: String(i['message'] ?? '') }));
}

export const LOOK = JSON.parse(readFileSync(new URL('./fixtures/look.json', import.meta.url), 'utf8')) as JsonObject;

const coreColor = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };
const sampled = {
  uv: { op: 'screen_uv@1', args: {} },
  c: { op: 'sample@1', args: { tex: 'src', uv: 'uv', lod: 0 } },
};

export function tintOperator(resolution: 'quarter' | 'half' | 'full', nsPerPx = 50): JsonObject {
  return {
    about: 'A composed pass that adds 0.6 to the frame\'s red.', origin: 'composed',
    inputs: { src: coreColor },
    steps: { ...sampled, red: { op: 'const@1', args: { value: [0.6, 0, 0, 0], type: 'vec4' } }, out: { op: 'add@1', args: { a: 'c', b: 'red' } } },
    outputs: { color: 'out' }, chain: 'effects', order: 'a0', resolution, cost: { ns_per_px: nsPerPx }, fallback: 'look',
  };
}

export function timeTintOperator(): JsonObject {
  return {
    about: 'A composed pass whose added alpha is the document time t.', origin: 'composed',
    inputs: { src: coreColor, now: { type: 'f32', from: { time: 't' } } },
    steps: {
      ...sampled,
      rgb: { op: 'const@1', args: { value: [0.6, 0, 0], type: 'vec3' } },
      tinted: { op: 'compose@1', args: { x: 'rgb', y: 'now' } },
      out: { op: 'add@1', args: { a: 'c', b: 'tinted' } },
    },
    outputs: { color: 'out' }, chain: 'effects', order: 'a0', resolution: 'half', cost: { ns_per_px: 50 }, fallback: 'look',
  };
}

export const passItem = (id: string, params: JsonObject): JsonObject => ({ id, kind: 'gpu.pass@1', name: id, order: 'z0', params });
export const operatorCall = (id: string, params: JsonObject, budgetClass: string): JsonObject => ({ call: 'check_operator', operator: { id, kind: 'pass', ...params }, class: budgetClass });

export function benchmarkFixture(budgetClass: 'data_view' | 'showpiece' | 'core_view'): JsonObject {
  const doc = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'canvas', `${budgetClass}.json`), 'utf8')) as JsonObject;
  const requires = doc['requires'] as JsonObject;
  (requires['modules'] as JsonObject)['effects'] = '^1';
  return doc;
}

export function withOperator(doc: JsonObject, id: string, params: JsonObject): JsonObject {
  const copy = structuredClone(doc);
  (copy['items'] as JsonObject)[id] = passItem(id, params);
  return copy;
}

export function stillFigure(budgetClass: string): JsonObject {
  return {
    format: 1, profile: 'figure', title: 'A still box',
    description: 'A box under a fixed camera, nothing moving and nothing bound.',
    size: [320, 180], camera: 'cam', budget: { class: budgetClass }, transport: { span: '4s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 0, 0], fov: 40 } },
      block: { id: 'block', kind: 'mark.box@1', name: 'Block', order: 'a1', params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } } },
    },
  };
}

export function liveCall(dir: string, doc: JsonObject, frames: number, name: string): JsonObject {
  const size = doc['size'] as Json[];
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return { call: 'live', look: LOOK, fps: 60, frames, report: ['passes'], sessions: [{ session: 's', writer: 'agent:budgets', doc: path, size }] };
}

export interface Pass { name: string; operator: string | null; ms: number; missing: boolean }
export interface Frame { frame: number; passes: Pass[]; operators: { operator: string; drew: boolean }[] }

export function framesOf(reply: JsonObject, what: string): Frame[] {
  expect(reply['code'], `${what} isn't refused: ${tilde(JSON.stringify(reply).slice(0, 1500))}`).toBeUndefined();
  const frames = reply['frames'];
  expect(Array.isArray(frames), `${what} reports its frames: ${tilde(JSON.stringify(reply).slice(0, 800))}`).toBe(true);
  return (frames as Json[]).map((raw, i) => {
    const f = raw as JsonObject;
    expect(Array.isArray(f['passes']), `${what}: frame ${i} reports its passes`).toBe(true);
    const passes = (f['passes'] as Json[]).map((p) => {
      const o = p as JsonObject;
      return { name: String(o['name']), operator: typeof o['operator'] === 'string' ? o['operator'] : null, ms: (Number(o['end_ns']) - Number(o['start_ns'])) / 1e6, missing: o['missing'] === true };
    });
    const views = Array.isArray(f['views']) ? (f['views'] as Json[]).filter(isObject) : [];
    const operators = views.flatMap((v) => (Array.isArray(v['operators']) ? (v['operators'] as Json[]).filter(isObject) : []).map((o) => ({ operator: String(o['operator']), drew: o['drew'] === true })));
    return { frame: Number(f['frame']), passes, operators };
  });
}

export function operatorPassMs(frames: Frame[], operator: string, what: string): number[] {
  return frames.map((f) => {
    const own = f.passes.filter((p) => p.operator === operator);
    if (own.length === 0) throw new Error(`${what}: frame ${f.frame} runs no pass of the operator ${operator}; its passes are ${f.passes.map((p) => `${p.name}(${p.operator ?? '-'})`).join(', ')}`);
    const unread = own.find((p) => p.missing || !Number.isFinite(p.ms) || p.ms < 0);
    if (unread) throw new Inconclusive(`${what}: frame ${f.frame}'s ${operator} pass ${unread.name} has no GPU time read from its timestamps`);
    return own.reduce((s, p) => s + p.ms, 0);
  });
}

export const p95 = (xs: number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1]!;
};
export const p50 = (xs: number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.5) - 1]!;
};

export function checkAndCompileMs(reply: JsonObject, what: string): number {
  expect(reply['outcome'], `${what} is accepted by the check: ${tilde(JSON.stringify(reply).slice(0, 1200))}`).toBe('accepted');
  const timing = reply['timing'];
  if (!isObject(timing)) throw new Error(`${what}: the reply carries no timing of its check and compile, so nothing shows it was checked and compiled: ${tilde(JSON.stringify(reply).slice(0, 800))}`);
  const check = timing['check_ms'];
  const compile = timing['compile_ms'];
  if (typeof check !== 'number' || typeof compile !== 'number' || check < 0 || compile < 0) throw new Error(`${what}: the timing holds no check_ms and compile_ms: ${JSON.stringify(timing)}`);
  return check + compile;
}

export function offUiThread(reply: JsonObject, what: string): { thread: string; ui: string } {
  const timing = reply['timing'];
  if (!isObject(timing)) throw new Error(`${what}: the reply carries no timing naming the thread the check and compile ran on`);
  const thread = timing['thread'];
  const ui = timing['ui_thread'];
  if (typeof thread !== 'string' || typeof ui !== 'string' || thread === '' || ui === '') throw new Error(`${what}: the timing names no thread and UI thread: ${JSON.stringify(timing)}`);
  if (thread === ui) throw new Error(`${what}: checked and compiled on the UI thread ${ui}`);
  return { thread, ui };
}

interface Bench {
  fingerprint(): JsonObject;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(args: JsonObject): { status: string; reason?: string; runs: number[]; limit: number };
}
interface Throttle { gpuMark(): unknown; gpuOthersSince(mark: unknown): unknown }

const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
const throttle = async (): Promise<Throttle> => (await import(join(REPO, 'scripts', 'throttle.mjs'))) as Throttle;

export interface Reading { value: number; idle: number | null; load: { start: number; end: number }; others?: unknown }

export async function fiveReadingsAfterWarmUp(take: () => number, gpu: boolean): Promise<Reading[]> {
  const b = await bench();
  const t = gpu ? await throttle() : null;
  take();
  const readings: Reading[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0]!;
    const mark = b.idleMark();
    const g = t?.gpuMark();
    const value = take();
    readings.push({ value, idle: b.idleSince(mark), load: { start, end: loadavg()[0]! }, ...(t ? { others: t.gpuOthersSince(g) } : {}) });
  }
  return readings;
}

export function referenceModels(): string[] {
  return JSON.parse(readFileSync(join(REPO, 'crates', 'deep-show', 'reference-macs.json'), 'utf8')) as string[];
}

export async function judgeOnReferenceMac(label: string, limit: number, readings: Reading[]): Promise<void> {
  const b = await bench();
  const machine = b.fingerprint();
  const runs = readings.map((r) => r.value);
  const gpu = readings.every((r) => r.others !== undefined);
  const verdict = b.judgeLimit({ limit, runs, fingerprint: machine, loads: readings.map((r) => r.load), idle: readings.map((r) => r.idle) as Json[], ...(gpu ? { others: readings.map((r) => r.others) as Json[] } : {}) });
  const said = `${label}: ${verdict.status} against ${limit} ms on ${String(machine['model'])} (${String(machine['chip'])}, thermal ${String(machine['thermalState'])}, power ${String(machine['power'])}), runs ${runs.map((r) => r.toFixed(3)).join(', ')} ms, loads ${readings.map((r) => `${r.load.start.toFixed(1)}-${r.load.end.toFixed(1)}`).join(', ')}${verdict.reason ? `: ${verdict.reason}` : ''}`;
  console.log(tilde(said));
  const models = referenceModels();
  if (!models.includes(String(machine['model']))) throw new Inconclusive(`${said}; the model isn't one of crates/deep-show/reference-macs.json's ${models.join(', ')}`);
  if (verdict.status === 'BLOCKED') throw new Blocked(said);
  if (verdict.status === 'INCONCLUSIVE') throw new Inconclusive(said);
  expect(verdict.status, said).toBe('PASS');
}
