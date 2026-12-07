import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, expect, test, type TestContext } from 'vitest';

const ID = '#968.3dca895d';
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SIZE: [number, number] = [1920, 1080];
const FRAMES = 300;
const FPS = 30;
const LIMIT_MS = 0.4;
const SHEET: [number, number] = [30, 20];
const FOV = 60;
const HEIGHT = Math.sqrt((3 * SHEET[0] * SHEET[1] * SIZE[0]) / SIZE[1]) / 2 / Math.tan((FOV * Math.PI) / 360);
const FLOW = { along: 'c', speed: 1.5, cycle: 2 };

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };
type Load = { start: number; end: number };
type Fingerprint = { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null };
type Reference = { name: string; model: string; chip: string; memoryBytes: number; cores: number };
type Verdict = { status: string; reason?: string };
type Mark = { at: number; ticks: unknown };
interface Bench {
  references: Reference[];
  fingerprint(): Fingerprint;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Fingerprint; loads: Load[]; idle: Array<number | null> }): Verdict;
}
type Task = { id?: string; criteria?: unknown; limits?: Record<string, unknown>; targets?: Record<string, unknown> };
type Frame = { frame: number; pixel_hash: string; gpu_ms: number };
type Run = { added: number; flow: number; still: number; idle: number | null; load: Load; differ: boolean };

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
const realLoadavg = kernel.loadavg;
const PLANTED_LOAD = cpus().length + 7.25;

function pinLoad(): void {
  kernel.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
  syncBuiltinESMExports();
}
afterEach(() => {
  kernel.loadavg = realLoadavg;
  syncBuiltinESMExports();
});
const loadNow = (): number => kernel.loadavg()[0]!;

async function bench(): Promise<Bench> {
  return (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
}

function unfit(b: Bench, machine: Fingerprint): string[] {
  const problems: string[] = [];
  if (!b.references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes))
    problems.push(`${machine.model} (${machine.chip}, ${machine.memoryBytes} bytes) is none of ${b.references.map((r) => r.name).join(', ')}`);
  if (machine.power !== 'ac') problems.push(`power is ${machine.power}, not mains`);
  if (machine.lowPowerMode !== false) problems.push(`Low Power Mode is ${machine.lowPowerMode}`);
  if (machine.thermalState !== 'nominal') problems.push(`thermal state is ${machine.thermalState}`);
  if (!machine.macosBuild) problems.push('the macOS build is missing');
  return problems;
}

function item(id: string, order: number, body: Obj): Obj {
  return { id, name: id, order: `a${String(order).padStart(3, '0')}`, layer: 'main', ...body };
}

function sheet(flow: boolean): Obj {
  const bodies: Array<[string, Obj]> = [
    ['cam', { kind: 'camera@1', params: { projection: 'perspective', position: [0, HEIGHT, 0], target: [0, 0, 0], fov: FOV, near: 0.1, far: 1000 } }],
    ['sky', { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } }],
    ['sun', { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-30, 30, 0] } }],
    ['sheet-water', { kind: 'material@1', params: { roughness: 0.05, water: flow ? { flow: FLOW } : {} } }],
    ['c', { kind: 'curve@1', params: { points: [[-SHEET[0] / 2, 0, 0], [SHEET[0] / 2, 0, 0]], mode: 'linear' } }],
    ['sheet', { kind: 'plate@1', params: { grid: [256, 256], size: SHEET }, at: { pos: [0, 0, 0] }, material: 'sheet-water' }],
  ];
  return {
    format: 1, id: `sheet-${flow ? 'flow' : 'still'}`, profile: 'scene', title: 'A 20 m wide, 30 m sheet of water', description: 'The #968 budget fixture.',
    size: SIZE, camera: 'cam', seed: 968, transport: { span: '30s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-968', title: 'main', order: 'a0' } },
    items: Object.fromEntries(bodies.map(([id, body], k) => [id, item(id, k, body)])),
  };
}

const LOOK: Obj = {
  id: 'filmic-968', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #968 budget look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', white: '#ffffff' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
};

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

function framesOf(reply: Json | undefined, side: string): Frame[] {
  const r = reply as Obj | undefined;
  expect(r && typeof r === 'object' && !Array.isArray(r), `the ${side} side's reply is an object: ${JSON.stringify(reply)?.slice(0, 1500)}`).toBe(true);
  expect(r!['code'], `the ${side} side was drawn, not refused: ${JSON.stringify(r).slice(0, 1500)}`).toBeUndefined();
  const frames = r!['frames'];
  expect(Array.isArray(frames), `the ${side} side's reply lists its frames`).toBe(true);
  return (frames as Json[]).map((f, k) => {
    const row = f as Obj;
    expect(typeof row['gpu_ms'] === 'number' && Number.isFinite(row['gpu_ms']), `the ${side} side's frame ${k} has its gpu_ms: ${JSON.stringify(row).slice(0, 500)}`).toBe(true);
    return { frame: Number(row['frame']), pixel_hash: String(row['pixel_hash']), gpu_ms: row['gpu_ms'] as number };
  });
}

function once(b: Bench, bin: string, docs: { flow: string; still: string }): Run {
  const out = mkdtempSync(join(tmpdir(), 'deep-968-budget-'));
  try {
    const side = (doc: string): Obj => ({ call: 'view3d', doc, look: LOOK, size: SIZE, frames: FRAMES, fps: FPS, timings: true });
    const input = `${JSON.stringify({ out, calls: [side(docs.flow), side(docs.still)] })}\n`;
    const start = loadNow();
    const mark = b.idleMark();
    const r = spawnSync(bin, ['run'], {
      cwd: REPO, input, encoding: 'utf8', maxBuffer: 1 << 30, killSignal: 'SIGKILL',
      timeout: 1_800_000, // deadline: one run draws 600 frames at 1080p; half an hour bounds a hung GPU process
    });
    const idle = b.idleSince(mark);
    const end = loadNow();
    expect(r.error, `deep-gpu run started and finished: ${r.error?.message}`).toBeUndefined();
    expect(r.status, `deep-gpu run exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
    const line = (r.stdout ?? '').split('\n').filter((l) => l !== '').at(-1) ?? '';
    const answer = JSON.parse(line) as Obj;
    expect(answer['ok'], `deep-gpu accepted both sheets: ${line.slice(0, 1500)}`).toBe(true);
    const replies = answer['replies'] as Json[];
    expect(Array.isArray(replies) && replies.length, 'deep-gpu answers each side').toBe(2);
    const flow = framesOf(replies[0], 'flow');
    const still = framesOf(replies[1], 'still');
    expect([flow.length, still.length], `each side draws ${FRAMES} frames`).toEqual([FRAMES, FRAMES]);
    const a = median(flow.map((f) => f.gpu_ms));
    const s = median(still.map((f) => f.gpu_ms));
    return { added: Math.max(0, a - s), flow: a, still: s, idle, load: { start, end }, differ: flow.some((f, k) => f.pixel_hash !== still[k]!.pixel_hash) };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

function mixed(runs: number[], limit: number): boolean {
  const margin = Math.max(0.05, (Math.max(...runs) - Math.min(...runs)) / limit);
  return !runs.every((r) => r <= limit) && !runs.every((r) => r > limit * (1 + margin));
}

test(`${ID} a 20 m wide, 30 m sheet of water with flow filling a third of a 1080p frame adds under 0.4 ms of GPU, five runs judged on the cores left idle with the load pinned above the cores`, async (ctx: TestContext) => {
  const { budgetsText } = (await import(pathToFileURL(join(REPO, 'scripts', 'budget-tasks.mjs')).href)) as { budgetsText(file: string): string };
  const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks?: Task[] }).tasks ?? [];
  const named = tasks.filter((t) => Array.isArray(t.criteria) && t.criteria.includes(ID));
  expect(named.map((t) => t.id), `a task of benchmarks/budgets.json names ${ID} in its criteria, so the budget window measures it`).not.toEqual([]);
  expect(named.some((t) => Object.values({ ...t.limits, ...t.targets }).includes(LIMIT_MS)), `a task naming ${ID} holds the issue's ${LIMIT_MS} ms: ${JSON.stringify(named)}`).toBe(true);

  pinLoad();
  expect(loadNow(), 'the one-minute load the judge could read is pinned above the cores').toBeGreaterThan(cpus().length);
  const b = await bench();
  const before = unfit(b, b.fingerprint());
  if (before.length) return ctx.skip(`INCONCLUSIVE: the budget counts only on a fit reference Mac: ${before.join('; ')}`);

  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const bin = join(target, 'release', 'deep-gpu');
  expect(existsSync(bin), `BLOCKED: no release deep-gpu at ${bin}; build it first: cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`).toBe(true);

  const dir = mkdtempSync(join(tmpdir(), 'deep-968-docs-'));
  try {
    const docs = { flow: join(dir, 'flow.json'), still: join(dir, 'still.json') };
    writeFileSync(docs.flow, JSON.stringify(sheet(true)));
    writeFileSync(docs.still, JSON.stringify(sheet(false)));
    const warm = once(b, bin, docs);
    expect(warm.differ, 'the sheet with flow draws other pixels than the sheet without it, so the measure sees the flow').toBe(true);
    const runs = Array.from({ length: 5 }, () => once(b, bin, docs));
    const machine = b.fingerprint();
    const added = runs.map((r) => r.added);
    const idle = runs.map((r) => r.idle);
    const loads = runs.map((r) => r.load);
    const verdict = b.judgeLimit({ limit: LIMIT_MS, runs: added, fingerprint: machine, loads, idle });
    const line = `${ID} the flow's added GPU (ms a frame): ${verdict.status} ${added.map((v) => v.toFixed(4)).join(', ')} against ${LIMIT_MS}; with flow ${runs.map((r) => r.flow.toFixed(4)).join(', ')}, without ${runs.map((r) => r.still.toFixed(4)).join(', ')}; cores idle (thousandths) ${idle.join(', ')}; load at start and end ${loads.map((l) => `${l.start.toFixed(2)}-${l.end.toFixed(2)}`).join(', ')} on ${cpus().length} cores${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(line);
    expect(loads.every((l) => l.start > cpus().length && l.end > cpus().length), `every run's load reads above the cores: ${line}`).toBe(true);
    if (verdict.status === 'PASS') return;
    expect(verdict.status, `FAIL: ${line}`).not.toBe('FAIL');
    const after = unfit(b, machine);
    if (after.length) return ctx.skip(`INCONCLUSIVE: the machine left fit during the runs: ${after.join('; ')}: ${line}`);
    const short = idle.flatMap((v, k) => (v === null || v < 1000 ? [`run ${k + 1} left ${v} thousandths of a core idle`] : []));
    if (short.length) return ctx.skip(`INCONCLUSIVE: ${short.join('; ')}: ${line}`);
    if (mixed(added, LIMIT_MS)) return ctx.skip(`INCONCLUSIVE: the five runs are neither all within ${LIMIT_MS} ms nor all over it by more than the margin: ${line}`);
    expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, the judge decides by the runs, not the load: ${line}`).toBe(added.every((v) => v <= LIMIT_MS) ? 'PASS' : 'FAIL');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 4 * 3_600_000); // deadline: a warm-up and five runs of 600 frames each, at most half an hour a run
