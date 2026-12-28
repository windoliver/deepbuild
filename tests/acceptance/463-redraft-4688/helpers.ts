import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type TestContext } from 'vitest';

export const CRITERION = '#463.7c8d3f4b';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PACK_DIR = join(REPO, 'packs', 'art-1.0.0');
const PACKS = [{ id: 'deepbuild/art', dir: PACK_DIR }];
const MIB = 1024 * 1024;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

export const PLANTED_LOAD = cpus().length + 1;
const osModule = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
osModule.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
const oneMinuteLoad = (): number => osModule.loadavg()[0]!;

export const SIZE: [number, number] = [1920, 1080];
export const FPS = 30;
export const WARM_FRAMES = 10;
export const TIMED_FRAMES = 40;
export const SWITCH_EVERY = 5;
export const RUNS = 5;
export const LIMITS = { frameGpuMs: 10, frameCpuMs: 4, edgeOverFrame: 2, switchMs: 100 } as const;

export const isObj = (v: Json | undefined): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
function obj(v: Json | undefined, what: string): Obj {
  expect(isObj(v), `${what} is an object: ${show(v)}`).toBe(true);
  return v as Obj;
}
function arr(v: Json | undefined, what: string): Json[] {
  expect(Array.isArray(v), `${what} is a list: ${show(v)}`).toBe(true);
  return v as Json[];
}
function num(v: Json | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number: ${show(v)}`).toBe(true);
  return v as number;
}
function str(v: Json | undefined, what: string): string {
  expect(typeof v, `${what} is a string: ${show(v)}`).toBe('string');
  return v as string;
}

interface Pack { looks: Record<string, { roles: Record<string, string>; palette: Record<string, string> }> }
const pack = (): Pack => JSON.parse(readFileSync(join(PACK_DIR, 'pack.json'), 'utf8')) as Pack;
export const LOOKS: readonly string[] = [
  'art.flow_brush', 'art.dab', 'art.dot', 'art.wash', 'art.ink_wash', 'art.halftone_pop',
  'art.neon_tape', 'art.cel_light', 'art.chiaroscuro', 'art.cut_paper', 'art.mosaic', 'art.gold_leaf',
];
export function groundOf(look: string): [number, number, number] {
  const l = pack().looks[look];
  expect(l, `packs/art-1.0.0/pack.json holds the look ${look}`).toBeDefined();
  const hex = l!.palette[l!.roles['ground'] ?? ''] ?? '';
  expect(hex, `${look}'s ground role names a palette color`).toMatch(/^#[0-9a-fA-F]{6}/);
  return rgb(hex);
}
export function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}
export const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((x, i) => x - b[i]!)) / Math.sqrt(3);

const item = (id: string, order: number, kind: string, params: Obj, extra: Obj = {}): Obj =>
  ({ id, name: id, kind, layer: 'main', order: `a${String(order).padStart(3, '0')}`, params, ...extra });
const fill = (role: string): Obj => ({ fill: { role } });
const linear = (target: string, from: number, to: number, span: number): Obj => ({
  target, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: `${span}s`, value: to, interp: 'linear' } },
});
const SPAN = 30;

export function scene2d(region: boolean): Obj {
  const items: Obj = {
    cam: item('cam', 0, 'camera@1', { projection: 'orthographic', target: [960, 540, 0], view_width: 1920 }),
    hill: item('hill', 1, 'path@1', { d: 'M 40 700 C 400 520 800 640 1200 560 C 1500 500 1700 560 1880 540 L 1880 1040 L 40 1040 Z', paint: fill('muted') }),
    river: item('river', 2, 'path@1', { d: 'M 40 860 C 500 800 900 920 1880 840', paint: { stroke: { role: 'indigo', width: 18 } } }),
    sun: item('sun', 3, 'circle@1', { center: [1500, 260], r: 110, paint: fill('ochre') }),
    house: item('house', 4, 'rect@1', { box: [420, 560, 280, 200], paint: fill('vermilion') }),
    roof: item('roof', 5, 'path@1', { d: 'M 400 560 L 560 440 L 720 560 Z', paint: fill('wine') }),
    trunk: item('trunk', 6, 'rect@1', { box: [1100, 520, 40, 180], paint: fill('sepia') }),
    crown: item('crown', 7, 'circle@1', { center: [1120, 480], r: 120, paint: fill('moss') }),
    bird: item('bird', 8, 'circle@1', { center: [0, 300], r: 14, paint: fill('ink') }, { at: { pos: [200, 0, 0] } }),
    title: item('title', 9, 'text@1', { text: 'One scene in every look', font: 'body', size: 48, box: { w: 900, h: 64 } }, { at: { pos: [80, 60, 0] } }),
    zone: item('zone', 10, 'rect@1', { box: [960, 0, 960, 1080] }, { visible: false }),
  };
  const doc: Obj = {
    format: 1, id: 'film-463-scene', profile: 'film', title: 'One scene, every look',
    description: 'A house, a tree, a hill, a river, the sun and a bird crossing the sky: the shared 2D test scene of the art@1 budgets.',
    size: [...SIZE], camera: 'cam', transport: { span: `${SPAN}s` },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items,
    channels: { flight: linear('items/bird/at/pos/0', 200, 1700, SPAN) },
  };
  if (region) doc['shots'] = { all: { start: '0s', end: `${SPAN}s`, camera: 'cam', move: 'hold', look: 'outer', regions: [{ mask: 'zone', look: 'inner', width: 16, seed: 3 }] } };
  return doc;
}

export function scene3d(region: boolean): Obj {
  const box = (size: number[], role: string): Obj => ({ size, paint: fill(role) });
  const items: Obj = {
    cam: item('cam', 0, 'camera@1', { projection: 'perspective', target: [0, 0.8, 0], orbit: { azimuth: 30, elevation: 20, distance: 9 }, fov: 40, near: 0.1 }),
    sun: item('sun', 1, 'light.sun@1', { illuminance: Math.PI, shadow: false, angle: 0.53 }, { at: { rot: [-50, 30, 0] } }),
    ground: item('ground', 2, 'mark.box@1', box([12, 0.2, 8], 'muted'), { at: { pos: [0, -0.1, 0] } }),
    house: item('house', 3, 'mark.box@1', box([2, 1.4, 1.6], 'vermilion'), { at: { pos: [-1.6, 0.7, 0] } }),
    tower: item('tower', 4, 'mark.box@1', box([0.6, 2.6, 0.6], 'ochre'), { at: { pos: [1.8, 1.3, -1] } }),
    ball: item('ball', 5, 'mark.sphere@1', box([1, 1, 1], 'indigo'), { at: { pos: [0.4, 0.5, 1.2] } }),
    drum: item('drum', 6, 'mark.cylinder@1', box([0.8, 1.2, 0.8], 'moss'), { at: { pos: [2.6, 0.6, 1.4] } }),
    zone: item('zone', 7, 'mark.box@1', box([20, 20, 20], 'muted'), { at: { pos: [10, 0, 0] }, visible: false }),
  };
  const doc: Obj = {
    format: 1, id: 'doc-463-scene', profile: 'scene', title: 'One scene, every look, in 3D',
    description: 'A house, a tower, a ball, a drum and the ground under a sun, the ball rising: the shared 3D test scene of the art@1 budgets.',
    size: [...SIZE], seed: 463, camera: 'cam', requires: { modules: { scene3d: '^1', effects: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    transport: { span: `${SPAN}s` },
    items,
    channels: { rise: linear('items/ball/at/pos/1', 0.5, 1.5, SPAN) },
  };
  if (region) doc['shots'] = { all: { start: '0s', end: `${SPAN}s`, camera: 'cam', move: 'hold', look: 'outer', regions: [{ mask: 'zone', look: 'inner', width: 16, seed: 3 }] } };
  return doc;
}

export interface Scenes { flat: Obj; flatRegion: Obj; deep: string; deepRegion: string }
export function writeScenes(dir: string): Scenes {
  const deep = join(dir, 'scene-3d.json');
  const deepRegion = join(dir, 'scene-3d-region.json');
  writeFileSync(deep, JSON.stringify(scene3d(false)));
  writeFileSync(deepRegion, JSON.stringify(scene3d(true)));
  return { flat: scene2d(false), flatRegion: scene2d(true), deep, deepRegion };
}

export type Dim = '2d' | '3d';
export type Side = 'plain' | 'edge';
export function call(scenes: Scenes, dim: Dim, side: Side, look: string, inner: string, extra: Obj = {}): Obj {
  const looks: Obj = side === 'edge' ? { looks: { outer: look, inner } } : {};
  return dim === '2d'
    ? { call: 'film2d', doc: side === 'edge' ? scenes.flatRegion : scenes.flat, look, packs: PACKS, fps: FPS, ...looks, ...extra }
    : { call: 'view3d', doc: side === 'edge' ? scenes.deepRegion : scenes.deep, look, packs: PACKS, size: [...SIZE], fps: FPS, timings: true, ...looks, ...extra };
}
export const nextLook = (look: string): string => LOOKS[(LOOKS.indexOf(look) + 1) % LOOKS.length]!;

export function everyPair(ids: readonly string[]): string[] {
  const used = new Set<string>();
  const walk: string[] = [];
  const visit = (from: string): void => {
    for (const to of ids) if (to !== from && !used.has(`${from}>${to}`)) { used.add(`${from}>${to}`); visit(to); }
    walk.push(from);
  };
  visit(ids[0]!);
  return walk.reverse();
}

let built = '';
let buildError = '';
let binDir = '';
export function buildDeepGpu(): void {
  if (process.platform !== 'darwin') return;
  const r = spawnSync(process.execPath, [join(REPO, 'scripts/throttle.mjs'), 'build', '--', 'cargo', 'build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: 570_000, killSignal: 'SIGKILL', // deadline: one release build of deep-gpu, queued behind the machine's build slot
  });
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const bin = join(target, 'release', 'deep-gpu');
  if (r.error || r.status !== 0 || !existsSync(bin)) {
    buildError = `BLOCKED: cargo build --locked --release -p deep-gpu-layer --bin deep-gpu failed (${r.error?.message ?? `exit ${String(r.status)}`}): ${(r.stderr ?? '').slice(-3000)}`;
    return;
  }
  binDir = mkdtempSync(join(tmpdir(), 'deep-463r-bin-'));
  built = join(binDir, 'deep-gpu');
  copyFileSync(bin, built);
}
export function cleanUp(): void {
  if (binDir) rmSync(binDir, { recursive: true, force: true });
  binDir = '';
}
function deepGpu(): string {
  if (buildError) throw Error(buildError);
  expect(built, 'deep-gpu was built in beforeAll').not.toBe('');
  return built;
}

export class Unsupported extends Error {}
export function runGpu(calls: Obj[], what: string): Obj[] {
  const out = mkdtempSync(join(tmpdir(), 'deep-463r-out-'));
  try {
    const r = spawnSync(deepGpu(), ['run'], {
      cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: 300_000, killSignal: 'SIGKILL', // deadline: one deep-gpu run of every call of a measured run
    });
    if (r.error) throw Error(`BLOCKED: deep-gpu run (${what}) could not run: ${r.error.message}`);
    expect(r.status, `deep-gpu run (${what}) exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
    const lines = (r.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
    expect(lines.length, `deep-gpu run (${what}) answers one line`).toBe(1);
    const answer = obj(JSON.parse(lines[0]!) as Json, `deep-gpu run (${what}): its answer`);
    expect(answer['ok'], `deep-gpu run (${what}) took the scenario: ${show(answer)}`).toBe(true);
    const replies = arr(answer['replies'], `deep-gpu run (${what}): replies`).map((x, i) => obj(x, `deep-gpu run (${what}): reply ${i + 1}`));
    expect(replies.length, `deep-gpu run (${what}): one reply per call`).toBe(calls.length);
    replies.forEach((reply, i) => {
      if (reply['code'] === 'unsupported_platform') throw new Unsupported(`INCONCLUSIVE: deep-gpu can't draw here: ${show(reply)}`);
      expect(reply['code'], `deep-gpu run (${what}): call ${i + 1} (${String(calls[i]!['call'])} in ${show(calls[i]!['look'])}) was drawn, not refused: ${show(reply)}`).toBeUndefined();
    });
    return replies;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

export interface FrameTimes { gpu: number[]; cpu: number[] }
export function frameTimes(reply: Obj, frames: number, what: string): FrameTimes {
  const rows = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frame ${i}`));
  expect(rows.length, `${what} drew every frame asked for`).toBe(frames);
  const timed = rows.slice(WARM_FRAMES);
  const gpu = timed.map((f, i) => num(f['gpu_ms'], `${what}: frame ${WARM_FRAMES + i} gpu_ms`));
  const cpu = timed.map((f, i) => num(f['cpu_ms'], `${what}: frame ${WARM_FRAMES + i} cpu_ms`));
  expect(gpu.every((x) => x > 0) && cpu.every((x) => x > 0), `${what}: every timed frame took GPU and CPU time, so each was drawn: gpu ${show(gpu)} cpu ${show(cpu)}`).toBe(true);
  return { gpu, cpu };
}
export function hashAt(reply: Obj, frame: number, what: string): string {
  const rows = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frame ${i}`));
  const row = rows.find((f) => f['frame'] === frame);
  expect(row, `${what}: frame ${frame} is in the reply`).toBeDefined();
  return str(row!['pixel_hash'], `${what}: frame ${frame}'s pixel_hash`);
}
export const p95 = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil(0.95 * s.length) - 1)]!;
};

export interface Switch { from: string; to: string; ms: number; ground: string }
export interface Run {
  frames: Record<Dim, Record<string, { plain: FrameTimes; edge: FrameTimes }>>;
  switches: Switch[];
  load: { start: number; end: number };
  idle: number | null;
  ms: number;
}
interface Load { start: number; end: number }
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; margin?: number }
interface Benchmark {
  fingerprint(): Obj;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Obj; loads: Load[]; idle: (number | null)[] }): Judged;
  references: { model: string; chip: string; memoryBytes: number }[];
}
export const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

function runCalls(scenes: Scenes, walk: readonly string[]): Obj[] {
  const frames = WARM_FRAMES + TIMED_FRAMES;
  const calls: Obj[] = [];
  for (const dim of ['2d', '3d'] as const) for (const side of ['plain', 'edge'] as const) for (const look of LOOKS) calls.push(call(scenes, dim, side, look, nextLook(look), { frames }));
  const events = walk.slice(1).map((look, i) => ({ frame: SWITCH_EVERY * (i + 1), look }));
  calls.push({ call: 'film2d', doc: scenes.flat, look: walk[0]!, packs: PACKS, fps: FPS, frames: SWITCH_EVERY * walk.length, events });
  return calls;
}

function readRun(replies: Obj[], walk: readonly string[], label: string): Omit<Run, 'load' | 'idle' | 'ms'> {
  const frames = WARM_FRAMES + TIMED_FRAMES;
  const out = { '2d': {}, '3d': {} } as Run['frames'];
  let k = 0;
  for (const dim of ['2d', '3d'] as const) for (const side of ['plain', 'edge'] as const) for (const look of LOOKS) {
    const what = `${label}: ${look} ${side === 'edge' ? `with a region in ${nextLook(look)}` : 'alone'} in ${dim.toUpperCase()}`;
    const times = frameTimes(replies[k++]!, frames, what);
    out[dim][look] = { ...(out[dim][look] ?? { plain: times, edge: times }), [side]: times };
  }
  const film = replies[k]!;
  const switches = arr(film['switches'], `${label}: the switch film's switches`).map((s, i) => {
    const o = obj(s, `${label}: switch ${i + 1}`);
    return { from: walk[i]!, to: walk[i + 1]!, ms: num(o['ms'], `${label}: switch ${i + 1} ms`), ground: str(o['ground'], `${label}: switch ${i + 1} ground`) };
  });
  expect(switches.length, `${label}: every look switch of the walk was timed`).toBe(walk.length - 1);
  return { frames: out, switches };
}

export function switchProblems(run: Pick<Run, 'switches'>, label: string): string[] {
  const problems: string[] = [];
  for (const s of run.switches) {
    if (!(s.ms > 0)) problems.push(`${label}: ${s.from} → ${s.to} took ${s.ms} ms`);
    const want = groundOf(s.to);
    const was = groundOf(s.from);
    const read = rgb(s.ground);
    if (distance(want, was) > 0.1 && distance(read, want) >= distance(read, was)) problems.push(`${label}: ${s.from} → ${s.to} stopped on ${s.ground}, nearer ${s.from}'s ground than ${s.to}'s`);
  }
  return problems;
}

function checkRun(scenes: Scenes): void {
  const calls: Obj[] = [];
  for (const look of LOOKS) {
    calls.push(call(scenes, '2d', 'plain', look, nextLook(look), { frames: 3, hash: true }));
    calls.push(call(scenes, '2d', 'edge', look, nextLook(look), { frames: 3, hash: true }));
    calls.push(call(scenes, '3d', 'plain', look, nextLook(look), { frames: 3, capture: [2], targets: ['final'], timings: false }));
    calls.push(call(scenes, '3d', 'edge', look, nextLook(look), { frames: 3, capture: [2], targets: ['final'], timings: false }));
  }
  const replies = runGpu(calls, 'the check run');
  const hashes: Record<Dim, Record<string, { plain: string; edge: string }>> = { '2d': {}, '3d': {} };
  LOOKS.forEach((look, i) => {
    hashes['2d'][look] = { plain: hashAt(replies[4 * i]!, 2, `${look} in 2D`), edge: hashAt(replies[4 * i + 1]!, 2, `${look} with a region in 2D`) };
    hashes['3d'][look] = { plain: hashAt(replies[4 * i + 2]!, 2, `${look} in 3D`), edge: hashAt(replies[4 * i + 3]!, 2, `${look} with a region in 3D`) };
  });
  const problems: string[] = [];
  for (const dim of ['2d', '3d'] as const) {
    const plain = LOOKS.map((l) => hashes[dim][l]!.plain);
    if (new Set(plain).size !== LOOKS.length) problems.push(`${dim}: the one scene drew the same frame in two looks: ${show(Object.fromEntries(LOOKS.map((l, i) => [l, plain[i]!])))}`);
    for (const look of LOOKS) {
      const h = hashes[dim][look]!;
      const inner = hashes[dim][nextLook(look)]!.plain;
      if (h.edge === h.plain || h.edge === inner) problems.push(`${dim}: ${look} with a region in ${nextLook(look)} drew the same frame as ${h.edge === h.plain ? look : nextLook(look)} alone, so no edge was in view`);
    }
  }
  expect(problems, 'each look draws the scene its own way, and each region\'s edge is in view').toEqual([]);
}

export interface Measured { runs: Run[]; before: Obj; after: Obj; walk: string[] }
let measured: Measured | Error | null = null;
export async function measure(): Promise<Measured> {
  if (measured instanceof Error) throw measured;
  if (measured) return measured;
  try {
    measured = await measureOnce();
  } catch (e) {
    measured = e instanceof Error ? e : Error(String(e));
    throw measured;
  }
  return measured;
}
async function measureOnce(): Promise<Measured> {
  const { fingerprint, idleMark, idleSince } = await benchmark();
  const dir = mkdtempSync(join(tmpdir(), 'deep-463r-scene-'));
  try {
    const scenes = writeScenes(dir);
    checkRun(scenes);
    const walk = everyPair(LOOKS);
    const calls = runCalls(scenes, walk);
    const before = fingerprint();
    readRun(runGpu(calls, 'the warm-up run'), walk, 'the warm-up run');
    const runs: Run[] = [];
    for (let r = 1; r <= RUNS; r++) {
      const start = oneMinuteLoad();
      const mark = idleMark();
      const t0 = performance.now();
      const replies = runGpu(calls, `run ${r}`);
      const ms = performance.now() - t0;
      const idle = idleSince(mark);
      const end = oneMinuteLoad();
      runs.push({ ...readRun(replies, walk, `run ${r}`), load: { start, end }, idle, ms });
      console.log(`${CRITERION} run ${r}: ${(ms / 1000).toFixed(1)} s, cores idle ${idle === null ? 'unread' : (idle / 1000).toFixed(2)}, one-minute load (planted) ${start} and ${end}`);
    }
    return { runs, before, after: fingerprint(), walk };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function judge(ctx: TestContext, what: string, limit: number, values: number[], m: Measured): Promise<void> {
  const { judgeLimit, references } = await benchmark();
  const loads = m.runs.map((r) => r.load);
  const idle = m.runs.map((r) => r.idle);
  const shown = `${values.map((v) => v.toFixed(3)).join(', ')} against ${limit}; idle ${show(idle)}; loads ${show(loads)}`;
  const verdicts = [m.before, m.after].map((fingerprint) => judgeLimit({ limit, runs: values, fingerprint, loads, idle }));
  for (const v of verdicts) console.log(`${CRITERION} ${what}: ${v.status}${v.reason ? ` (${v.reason})` : ''}; ${shown}`);
  const blocked = verdicts.find((v) => v.status === 'BLOCKED');
  if (blocked) throw Error(`BLOCKED ${what}: ${blocked.reason ?? ''}`);
  const fitMac = (f: Obj): boolean => references.some((r) => f['model'] === r.model && f['chip'] === r.chip && f['memoryBytes'] === r.memoryBytes)
    && f['power'] === 'ac' && f['lowPowerMode'] === false && f['thermalState'] === 'nominal' && typeof f['macosBuild'] === 'string' && f['macosBuild'] !== '';
  const fit = fitMac(m.before) && fitMac(m.after) && idle.every((i) => typeof i === 'number' && i >= 1000);
  const inconclusive = verdicts.find((v) => v.status === 'INCONCLUSIVE');
  if (inconclusive && !fit) {
    ctx.skip(`INCONCLUSIVE ${what}: ${inconclusive.reason ?? ''}; ${shown}`);
    return;
  }
  expect(verdicts.map((v) => v.status), `${what}: on a fit reference Mac whose every run left a core or more idle, judgeLimit reads PASS under the fingerprints before and after the runs: ${verdicts.map((v) => `${v.status} ${v.reason ?? ''}`).join(' | ')}; ${shown}`).toEqual(['PASS', 'PASS']);
}
