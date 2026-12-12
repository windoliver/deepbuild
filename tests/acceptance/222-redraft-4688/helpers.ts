import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, type TestContext } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
export const CORES = os.cpus().length;
export const PLANTED_LOAD = CORES * 4 + 1;
Object.defineProperty(os, 'loadavg', { value: () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD], configurable: true, writable: true });
syncBuiltinESMExports();
export const load = (): number => os.loadavg()[0]!;

export interface Load { start: number; end: number }
export interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; margin?: number; reason?: string }
interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface Benchmark {
  references: { name: string; model: string; chip: string; memoryBytes: number }[];
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}
export const benchmark = (): Promise<Benchmark> => import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href) as Promise<Benchmark>;

export async function unfit(): Promise<string[]> {
  const b = await benchmark();
  const m = b.fingerprint();
  const out: string[] = [];
  if (!b.references.some((r) => r.model === m.model && r.chip === m.chip && r.memoryBytes === m.memoryBytes))
    out.push(`model ${String(m.model)}, chip ${String(m.chip)}, memory ${String(m.memoryBytes)} is none of ${b.references.map((r) => r.name).join(', ')}`);
  if (m.power !== 'ac') out.push(`power is ${String(m.power)}, not mains`);
  if (m.lowPowerMode !== false) out.push(`Low Power Mode is ${String(m.lowPowerMode)}`);
  if (m.thermalState !== 'nominal') out.push(`thermal state is ${String(m.thermalState)}`);
  if (!m.macosBuild) out.push('the macOS build is missing');
  return out;
}

export interface Timed { runs: number[]; idle: (number | null)[]; loads: Load[]; walls: number[] }

function median(readings: number[]): number {
  const sorted = [...readings].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export async function fiveRuns(once: () => number[]): Promise<Timed> {
  const b = await benchmark();
  const out: Timed = { runs: [], idle: [], loads: [], walls: [] };
  for (let k = 0; k < 5; k++) {
    const start = load();
    const mark = b.idleMark();
    const began = performance.now();
    const readings: number[] = [];
    do readings.push(...once());
    while (performance.now() - began < 300);
    out.walls.push(performance.now() - began);
    out.idle.push(b.idleSince(mark));
    out.loads.push({ start, end: load() });
    out.runs.push(median(readings));
  }
  return out;
}

export async function judged(ctx: TestContext, what: string, limit: number, timed: Timed): Promise<void> {
  const b = await benchmark();
  const machine = b.fingerprint();
  const verdict = b.judgeLimit({ limit, runs: timed.runs, fingerprint: machine, loads: timed.loads, idle: timed.idle });
  const shown = `${what}: runs ${timed.runs.map((r) => r.toFixed(4)).join(', ')} against ${limit}, each run ${timed.walls.map((w) => w.toFixed(0)).join(', ')} ms long, idle ${JSON.stringify(timed.idle)} thousandths of a core, planted load ${PLANTED_LOAD} on ${CORES} cores, on ${String(machine.model)} macOS ${String(machine.macosBuild)}: ${JSON.stringify(verdict)}`;
  console.log(`#222 ${shown}`);
  expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
  expect(verdict.status, `BLOCKED ${shown}`).not.toBe('BLOCKED');
  if (verdict.status === 'PASS') return;
  const counted = timed.idle.every((i) => typeof i === 'number' && i >= 1000);
  const margin = verdict.margin ?? 0.05;
  const oneSide = timed.runs.every((r) => r <= limit) || timed.runs.every((r) => r > limit * (1 + margin));
  if (counted && oneSide && (await unfit()).length === 0)
    expect(verdict.status, `on a fit reference Mac with every run leaving a core or more idle and the five runs on one side of the limit, the judge read INCONCLUSIVE: ${shown}`).toBe('PASS');
  ctx.skip(`INCONCLUSIVE ${shown}`);
}

export function buildRelease(): { bin: string; error: string } {
  const args = ['build', '--locked', '--release', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  const r = spawnSync('cargo', args, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0' },
    // deadline: a release build that hangs fails the suite inside its 20-minute lane cap
    timeout: 900_000,
  });
  if (r.error) return { bin: '', error: `cargo could not run: ${r.error.message}` };
  if (r.status !== 0) return { bin: '', error: `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').slice(-4000)}` };
  const bin = join(mkdtempSync(join(tmpdir(), 'deep-222-redraft-bin-')), 'deep-show-release');
  copyFileSync(join(TARGET, 'release', 'deep-show'), bin);
  return { bin, error: '' };
}

export const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function run(bin: string, evidence: string, calls: JsonObject[]): JsonObject[] {
  const docs: JsonObject = {};
  for (const c of calls) if (typeof c['doc'] === 'string') docs[c['doc']] = { panel: 'main' };
  const scenario: JsonObject = {
    evidence,
    sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Claude Code: cue lists', process: { pid: 4100, start: 1_000 } } },
    processes: [
      { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
      { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
    ],
    panels: { main: { rect: [0, 0, 1920, 1080] } },
    docs,
    packs: [{ id: 'deepbuild/verbs', dir: join(REPO, 'packs', 'verbs-1.0.0') }],
    calls,
  };
  const r = spawnSync(bin, ['run'], {
    cwd: REPO,
    input: `${JSON.stringify(scenario)}\n`,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024,
    killSignal: 'SIGKILL',
    // deadline: one deep-show run of a few calls that hangs fails the test instead of holding the lane
    timeout: 300_000,
  });
  expect(r.error?.message ?? '', 'deep-show run started and finished in time').toBe('');
  expect(r.status, `deep-show run exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run answers one line').toBe(1);
  const out = JSON.parse(lines[0]!) as JsonObject;
  expect(out['ok'], `deep-show run took the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = out['replies'];
  expect(Array.isArray(replies) && replies.length === calls.length, `one reply per call: ${brief(replies)}`).toBe(true);
  return (replies as JsonValue[]).map((x) => (isObject(x) ? x : {}));
}

const YOU_PEER: JsonObject = { pid: 3002, start: 3_000 };
export const docId = (n: number): string => `01JB222R${String(n).padStart(18, '0')}`;
export const present = (doc: string, document: JsonObject, include: string[]): JsonObject => ({ call: 'deep show', peer: YOU_PEER, doc, document, include });
export const errors = (reply: JsonObject): JsonValue[] => (Array.isArray(reply['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');

export const CUES = 512;
export const FLICKS = 705_600_000;
export const SPAN = FLICKS / 100;
export const FRAME = FLICKS / 60;
const pad = (k: number): string => String(k).padStart(3, '0');

function square(k: number): JsonObject {
  return {
    id: `r${pad(k)}`,
    kind: 'rect@1',
    name: `Square ${pad(k)}`,
    order: `o${pad(k)}`,
    params: { box: [-10, -10, 20, 20], paint: { fill: { role: 'ink' } } },
    at: { pos: [-300 + (k % 32) * 20, -160 + Math.floor(k / 32) * 20, 0] },
  };
}

function squares(): JsonObject {
  const items: JsonObject = {};
  for (let k = 0; k < CUES; k++) items[`r${pad(k)}`] = square(k);
  return items;
}

export function cueDoc(): JsonObject {
  const items = squares();
  const cues: JsonValue[] = [];
  for (let k = 0; k < CUES; k++) cues.push({ id: `c${pad(k)}`, kind: 'fade_in', targets: [`r${pad(k)}`], span: '0.01s' });
  items['list'] = { id: 'list', kind: 'cues@1', name: 'Cue list', order: 'z0', params: { cues } };
  return {
    format: 1, profile: 'film', title: 'Five hundred twelve cues', description: 'Five hundred twelve fade-ins, one after another, in a cue list.',
    size: [640, 360], transport: { span: '6s' }, packs: ['deepbuild/verbs@1.0.0'], items,
  };
}

export function channelDoc(): JsonObject {
  const channels: JsonObject = {};
  for (let k = 0; k < CUES; k++) {
    channels[`fade_${pad(k)}`] = {
      target: `items/r${pad(k)}/adjust/opacity`,
      type: 'f32',
      keys: {
        k0: { t: k * SPAN, value: 0, interp: { ease: { name: 'sigmoid', params: 10 } } },
        k1: { t: (k + 1) * SPAN, value: 1, interp: 'hold' },
      },
    };
  }
  return {
    format: 1, profile: 'film', title: 'Five hundred twelve fades by hand', description: 'The same fades written by hand as channels.',
    size: [640, 360], transport: { span: '6s' }, items: squares(), channels,
  };
}
