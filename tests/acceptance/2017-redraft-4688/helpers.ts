import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, type TestContext } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const here = join(root, 'tests/acceptance/2017-redraft-4688');

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
export const CORES = kernel.cpus().length;
export const PLANTED_LOAD = CORES + 7.25;
kernel.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

export const BEVEL_LIMIT_MS = 20;
export const SUBDIVIDE_LIMIT_MS = 50;
export const DISTRIBUTE_LIMIT_MS = 200;
export const ARC_LENGTH_LIMIT_MS = 2;
export const SWAY_LIMIT_MS = 0.5;
export const PROP_FACES = 10_000;
export const MESH_FACES = 1_000;
export const POINTS = 100_000;
export const SPANS = 1_000;
export const TREES = 10_000;
export const TREE_VERTICES = 2_000;
export const HD: [number, number] = [1920, 1080];
const RUNS = 5;
const SPAN_MS = 300;

export interface Load { start: number; end: number }
export interface Fingerprint { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
export interface Verdict { status: string; limit: number; runs: number[]; reason?: string }
interface Mark { at: number; ticks: unknown }
interface Benchmark {
  judgeLimit: (input: { limit: number; runs: number[]; fingerprint: Fingerprint; loads: Load[]; idle: Array<number | null> }) => Verdict;
  fingerprint: () => Fingerprint;
  idleMark: () => Mark;
  idleSince: (mark: Mark) => number | null;
  references: Array<{ name: string; model: string; chip: string; memoryBytes: number; cores: number }>;
}

const benchmarkUrl = pathToFileURL(join(root, 'scripts/benchmark.mjs')).href;
export const benchmark = async (): Promise<Benchmark> => (await import(benchmarkUrl)) as Benchmark;
export const loadNow = (): number => kernel.loadavg()[0]!;

const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(root, process.env['CARGO_TARGET_DIR']) : join(root, 'target'));

export function releaseBuild(pkg: string, bin: string): { bin: string; error: string } {
  const args = ['build', '--locked', '--release', '-p', pkg, '--bin', bin];
  const built = spawnSync('cargo', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (built.error) return { bin: '', error: `cargo could not run: ${built.error.message}` };
  if (built.status !== 0) {
    const lines = (built.stderr ?? '').split('\n').filter((line) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(line));
    return { bin: '', error: `cargo ${args.join(' ')} exited ${built.status}:\n${lines.join('\n').slice(-4000)}` };
  }
  return { bin: join(targetDir(), 'release', bin), error: '' };
}

export function scratch(prefix: string): { dir: string; done: () => void } {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  return { dir, done: () => rmSync(dir, { recursive: true, force: true }) };
}

const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? String(value)).slice(0, n);
function isObject(value: Json | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: Json | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${brief(value, 600)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: Json | undefined, what: string): Json[] {
  expect(Array.isArray(value), `${what} is an array, got ${brief(value, 600)}`).toBe(true);
  return value as Json[];
}
export function num(value: Json | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${brief(value, 200)}`).toBe(true);
  return value as number;
}

const nameOf = (bin: string): string => bin.split('/').at(-1) ?? bin;

function replied(bin: string, line: JsonObject, calls: number): JsonObject[] {
  const name = nameOf(bin);
  const out = spawnSync(bin, ['run'], { cwd: root, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
  if (out.error) throw Error(`${name} run: ${out.error.message}`);
  expect(out.status, `${name} run exits 0 (${out.signal ?? 'no signal'}); stderr: ${(out.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (out.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name} run: one answer line`).toBe(1);
  const reply = obj(JSON.parse(lines[0]!) as Json, `${name} run: the answer`);
  expect(reply['ok'], `${name} run accepted the scenario: ${brief(reply, 3000)}`).toBe(true);
  const replies = arr(reply['replies'], `${name} run: replies`).map((r, k) => obj(r, `${name} run: replies[${k}]`));
  expect(replies.length, `${name} run: one reply per call`).toBe(calls);
  return replies;
}

function unrefused(bin: string, replies: JsonObject[]): JsonObject[] {
  for (const [k, r] of replies.entries()) expect(r['code'], `${nameOf(bin)} run: reply ${k} is not refused: ${brief(r, 2000)}`).toBeUndefined();
  return replies;
}

export const DOC = '01JB2017RD0000000000000001';
const SESSION = 's1';

function agentForm(doc: JsonObject): JsonObject {
  const sent = structuredClone(doc);
  delete sent['id'];
  delete sent['layers'];
  for (const item of Object.values(obj(sent['items'], 'items'))) delete (item as JsonObject)['layer'];
  return sent;
}

export function show(bin: string, evidence: string, doc: JsonObject, call: JsonObject): JsonObject {
  const replies = replied(bin, {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-a', name: 'agent-a', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main' } },
    calls: [{ call: 'deep_show', session: SESSION, doc: DOC, document: agentForm(doc) }, { doc: DOC, ...call }],
  }, 2);
  expect(replies[0]!['outcome'], `deep_show presented ${String(doc['id'])}: ${brief(replies[0], 4000)}`).toBe('presented');
  return unrefused(bin, replies)[1]!;
}

export function gpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  return unrefused(bin, replied(bin, { out, calls }, calls.length));
}

export const look = (): JsonObject => JSON.parse(readFileSync(join(here, 'fixtures/look.json'), 'utf8')) as JsonObject;

const VASE: Json[] = [[0, 0], [0.3, 0.02], [0.34, 0.1], [0.36, 0.3], [0.3, 0.5], [0.2, 0.62], [0.16, 0.7], [0.18, 0.8], [0.22, 0.86], [0.2, 0.9], [0, 0.9]].map((p) => [...p, false]);
const material = (base: number[], roughness: number): JsonObject => ({ kind: 'material@1', params: { base_color: [...base, 1], roughness, metallic: 0 } });
const camera = (position: number[], target: number[]): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 60, near: 0.5, far: 2000 } });
const sun = (): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-35, 30, 0] } });
const sky = (): JsonObject => ({ kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } });
const box = (size: number[], pos: number[], paint: string, more: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: paint, ...more });
const flat = (size: number[], pos: number[], paint: string): JsonObject => ({ kind: 'plate@1', params: { grid: [1, 1], size }, at: { pos }, material: paint });
const materials = (): JsonObject => ({ clay: material([0.62, 0.4, 0.3], 0.6), leaves: material([0.2, 0.42, 0.18], 0.9), petals: material([0.85, 0.4, 0.55], 0.7), soil: material([0.35, 0.28, 0.2], 1) });
const protos = (): JsonObject => ({ bush: box([0.6, 0.6, 0.6], [0, 0.3, 0], 'leaves', { visible: false }), flower: box([0.2, 0.2, 0.2], [0, 0.1, 0], 'petals', { visible: false }) });
export const SPANS_OF_VASE = VASE.length - 1;
const prop = (segments: number, pos: number[]): JsonObject => ({ kind: 'lathe@1', params: { outline: VASE, segments }, material: 'clay', at: { pos },
  modifiers: [{ kind: 'mod.bevel@1', params: { width: 0.002, segments: 2 } }, { kind: 'mod.normals@1', params: { mode: 'weighted' } }] });
const mesh = (segments: number, pos: number[]): JsonObject => ({ kind: 'lathe@1', params: { outline: VASE, segments }, material: 'clay', at: { pos }, modifiers: [{ kind: 'mod.subdivide@1', params: { levels: 2 } }] });
const curve = (spans: number, c: number[]): JsonObject => ({ kind: 'curve@1', params: { mode: 'catmull_rom',
  points: Array.from({ length: spans + 1 }, (_, k) => [c[0]! + 20 * Math.cos(k * 0.05), c[1]! + 0.01 * k, c[2]! + 20 * Math.sin(k * 0.05)]) } });
const scatter = (on: string, pruned: boolean, max?: number): JsonObject => ({ kind: 'instance@1', params: { of: ['bush', 'flower'],
  from: { distribute: { on, mode: 'poisson', min_distance: 0.5, seed: 2017, ...(pruned ? { prune: 'larger_first' } : {}), ...(max === undefined ? {} : { max }) } } } });
const terrain: JsonObject = { height: '0.03 * (1 - 4 * fract(position.x * 0.5)) + 6 * sin(position.x * 0.025) * cos(position.z * 0.019) + 2 * sin((position.x + position.z) * 0.07)',
  size: [512, 512], spacing: 1, tile: 64, lod_levels: 6 };

function scene(id: string, size: number[], budget: string, items: JsonObject): JsonObject {
  let order = 0;
  for (const [key, item] of Object.entries(items)) Object.assign(item as JsonObject, { id: key, name: key, order: `a${String(order++).padStart(4, '0')}`, layer: 'main' });
  return { format: 1, id, profile: 'scene', title: id, description: `${id}: a fixture of the #2017 budgets redraft.`, size, camera: 'cam', seed: 2017,
    requires: { modules: { scene3d: '^1' } }, budget: { class: budget }, layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items };
}

export const budgetDoc = (withLoose: boolean): JsonObject => scene(withLoose ? 'budgets-2017-check' : 'budgets-2017', [640, 360], 'export', {
  cam: camera([0, 30, 150], [0, 0, 0]), sun: sun(), ...materials(),
  prop: prop(PROP_FACES / SPANS_OF_VASE, [0, 0, 0]), mesh: mesh(MESH_FACES / SPANS_OF_VASE, [2, 0, 0]), field: flat([200, 200], [0, 0, 0], 'soil'), ...protos(),
  scatter: scatter('field', true, POINTS), ...(withLoose ? { loose: scatter('field', false, POINTS) } : {}), path: curve(SPANS, [0, 1, 0]),
});

export const stillDoc = (bare: boolean): JsonObject => scene(bare ? 'still-2017-bare' : 'still-2017', [640, 360], 'export', {
  cam: camera([0, 25, 300], [0, 0, 0]), sky: sky(), sun: sun(), turf: material([0.3, 0.42, 0.2], 0.9), ...materials(),
  ...(bare ? { block: box([1, 1, 1], [0, 12.5, 230], 'clay') } : {
    ground: { kind: 'plate@1', params: { terrain: { ...terrain } }, material: 'turf' },
    lawn: flat([10, 10], [0, 12, 230], 'soil'), ...protos(), shrubs: scatter('lawn', true), prop: prop(64, [-6, 12, 240]), mesh: mesh(16, [6, 12, 240]),
    path: curve(100, [0, 14, 200]),
    rail: { kind: 'extrude@1', params: { outline: [[0, -0.05], [0.1, -0.05], [0.1, 0.05], [0, 0.05]], along: { curve: 'path', range: [0, 1], rings: 256 } }, material: 'clay' },
  }),
});

export function forestDoc(swaying: boolean): JsonObject {
  const pos = Array.from({ length: TREES }, (_, k) => [3 * (k % 100), 0, 3 * Math.floor(k / 100)]);
  return scene(`forest-2017-${swaying ? 'on' : 'off'}`, HD, 'showpiece', {
    cam: camera([148.5, 35, 360], [148.5, 0, 140]), sky: sky(), sun: sun(), needles: material([0.18, 0.4, 0.2], 0.9), soil: material([0.35, 0.28, 0.2], 1),
    earth: flat([320, 320], [148.5, 0, 148.5], 'soil'),
    tree: { kind: 'lathe@1', params: { outline: [[0, 0, false], [0.25, 0.1, false], [0.25, 1, false], [1.2, 1.2, false], [0, 3.5, false]], segments: 249 }, material: 'needles', visible: false,
      modifiers: [{ kind: 'mod.sway@1', enabled: swaying, params: { amount: 0.3, wind: { direction: 0, speed: 5, gust: { scale: 20 } }, seed: 7 } }] },
    forest: { kind: 'instance@1', params: { of: ['tree'], ids: pos.map((_, k) => k), proto: pos.map(() => 0), pos, yaw: pos.map((_, k) => (k * 137.5) % 360), scale: pos.map(() => 1) } },
  });
}

export function written(dir: string, doc: JsonObject): string {
  const path = join(dir, `${String(doc['id'])}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

export const rowOf = (reply: JsonObject, id: string, what: string): JsonObject => {
  const rows = arr(reply['items'], `${what}: items`).map((r, k) => obj(r, `${what}: items[${k}]`));
  const row = rows.find((r) => r['id'] === id);
  expect(row, `${what}: the reply has a row for ${id}: ${brief(reply, 1500)}`).toBeDefined();
  return row!;
};

export function stepMs(row: JsonObject, kind: string, what: string): number {
  const steps = arr(row['stack'], `${what}: ${String(row['id'])}.stack`).map((s, k) => obj(s, `${what}: ${String(row['id'])}.stack[${k}]`));
  const step = steps.find((s) => s['kind'] === kind);
  expect(step, `${what}: ${String(row['id'])}'s stack has its ${kind} step: ${brief(steps, 800)}`).toBeDefined();
  expect(step!['enabled'], `${what}: ${String(row['id'])}'s ${kind} step ran`).toBe(true);
  return num(step!['ms'], `${what}: ${String(row['id'])}'s ${kind} step's ms`);
}

export interface Reading { values: number[]; load: Load; idle: number | null; samples: number }

export async function timedRuns(measure: () => number[], spanMs = SPAN_MS): Promise<Reading[]> {
  const bench = await benchmark();
  measure();
  const runs: Reading[] = [];
  for (let run = 0; run < RUNS; run++) {
    const start = loadNow();
    const mark = bench.idleMark();
    const begun = performance.now();
    const samples: number[][] = [];
    do samples.push(measure()); while (performance.now() - begun < spanMs);
    const idle = bench.idleSince(mark);
    const end = loadNow();
    const values = samples[0]!.map((_, k) => samples.reduce((sum, s) => sum + s[k]!, 0) / samples.length);
    runs.push({ values, load: { start, end }, idle, samples: samples.length });
  }
  return runs;
}

function unfit(bench: Benchmark, machine: Fingerprint): string[] {
  const off: string[] = [];
  if (!bench.references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes))
    off.push(`this machine (${machine.model}, ${machine.chip}, ${machine.memoryBytes} bytes) is none of the reference Macs`);
  if (machine.power !== 'ac') off.push(`power is ${machine.power}, not mains`);
  if (machine.lowPowerMode !== false) off.push(`Low Power Mode is ${machine.lowPowerMode}`);
  if (machine.thermalState !== 'nominal') off.push(`the thermal state is ${machine.thermalState}`);
  if (!machine.macosBuild) off.push('the macOS build is missing');
  return off;
}

export async function judged(ctx: TestContext, what: string, limit: number, runs: Reading[], index: number, machine: Fingerprint): Promise<Verdict> {
  const bench = await benchmark();
  const values = runs.map((r) => r.values[index]!);
  const loads = runs.map((r) => r.load);
  const idle = runs.map((r) => r.idle);
  const verdict = bench.judgeLimit({ limit, runs: values, fingerprint: machine, loads, idle });
  const shown = `${what} under ${limit} ms: ${JSON.stringify(verdict)}; each run's idle ${JSON.stringify(idle)} thousandths of a core; loads ${JSON.stringify(loads)} (planted above the ${CORES} cores); processes per run ${JSON.stringify(runs.map((r) => r.samples))}`;
  expect(verdict.status, shown).not.toBe('FAIL');
  expect(verdict.status, shown).not.toBe('BLOCKED');
  if (verdict.status === 'INCONCLUSIVE') {
    const off = unfit(bench, machine);
    const busy = idle.filter((cores) => !(typeof cores === 'number' && cores >= 1000));
    if (off.length === 0 && busy.length === 0) expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, the judge read INCONCLUSIVE: ${shown}`).toBe('PASS');
    else ctx.skip(`INCONCLUSIVE: ${[...off, ...(busy.length ? [`a run left under one core idle or its idle cores weren't read: ${JSON.stringify(idle)}`] : [])].join('; ')}; ${shown}`);
  }
  expect(verdict.status, shown).toBe('PASS');
  return verdict;
}

export const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
