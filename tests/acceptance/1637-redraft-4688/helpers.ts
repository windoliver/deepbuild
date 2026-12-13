import { spawnSync } from 'node:child_process';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, type TestContext } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const PRELOAD = join(HERE, 'pin-load.mjs');

export const RUNS = 5;
export const FALL_LIMIT = 0.7;
export const DECLARED_LIMIT = 0.25;
export const SIZE: [number, number] = [1920, 1080];
export const FPS = 15;
export const SECONDS = 10;
export const FRAMES = FPS * SECONDS + 1;

const own = createRequire(import.meta.url);
const os = own('node:os') as { cpus(): unknown[]; loadavg(): number[] };
export const CORES = os.cpus().length;
export const PINNED = 2 * CORES + 1;

export function pinLoad(): void {
  os.loadavg = () => [PINNED, PINNED, PINNED];
  syncBuiltinESMExports();
}
export const oneMinuteLoad = (): number => os.loadavg()[0] ?? Number.NaN;

export const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${shown(v)}`).toBe(true);
  return v as number;
}
export function lastJson(stdout: string, what: string): JsonObject {
  const line = stdout.trim().split('\n').filter((l) => l.trim().startsWith('{')).at(-1);
  expect(line, `${what} prints a JSON object on its last line: ${stdout.slice(-1500)}`).toBeDefined();
  return obj(JSON.parse(line ?? 'null') as JsonValue, what);
}

export function p95(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil(0.95 * s.length) - 1)] ?? Number.NaN;
}
export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] ?? Number.NaN : ((s[m - 1] ?? Number.NaN) + (s[m] ?? Number.NaN)) / 2;
}

export interface Load { start: number; end: number }
export interface Verdict { status: string; limit?: number; runs?: number[]; reason?: string }
interface Reference { name: string; model: string; chip: string; memoryBytes: number }
export type Machine = Record<string, unknown>;
export interface Benchmark {
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
  references: Reference[];
}

export async function benchmark(): Promise<Benchmark> {
  pinLoad();
  return (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;
}

export function unfit(b: Benchmark, m: Machine): string[] {
  const off: string[] = [];
  if (!b.references.some((r) => m['model'] === r.model && m['chip'] === r.chip && m['memoryBytes'] === r.memoryBytes)) {
    off.push(`model ${shown(m['model'])}, chip ${shown(m['chip'])}, memory ${shown(m['memoryBytes'])}: none of ${b.references.map((r) => r.name).join(', ')}`);
  }
  if (m['power'] !== 'ac') off.push(`power ${shown(m['power'])}, not mains`);
  if (m['lowPowerMode'] !== false) off.push(`Low Power Mode ${shown(m['lowPowerMode'])}`);
  if (m['thermalState'] !== 'nominal') off.push(`thermal state ${shown(m['thermalState'])}`);
  if (!m['macosBuild']) off.push('no macOS build');
  return off;
}

export function readyOrSkip(ctx: TestContext, b: Benchmark, m: Machine, what: string): void {
  const off = unfit(b, m);
  if (off.length) {
    console.log(`#1637 ${what}: INCONCLUSIVE, not a fit reference Mac: ${off.join('; ')}`);
    return ctx.skip(`INCONCLUSIVE ${what}: not a fit reference Mac: ${off.join('; ')}`);
  }
  const loads = Array.from({ length: RUNS }, () => ({ start: oneMinuteLoad(), end: oneMinuteLoad() }));
  const idle = Array.from({ length: RUNS }, () => 1000 * CORES);
  const asked = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: m, loads, idle });
  expect(asked.status, `${what}: on a fit reference Mac, five runs of 0 against a limit of 1, each run leaving all ${CORES} cores idle beside a one-minute load of ${loads[0]?.start} on ${CORES} cores, read ${asked.status}: ${asked.reason ?? ''}`).toBe('PASS');
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

export function settle(ctx: TestContext, b: Benchmark, what: string, judged: [string, Verdict][], m: Machine, loads: Load[], idle: (number | null)[]): void {
  const lines = judged.map(([name, v]) => `${name}: ${v.status}, runs ${shown(v.runs ?? null)} against ${shown(v.limit ?? null)}${v.reason ? ` (${v.reason})` : ''}`);
  const told = `${what}; cores idle over each run ${coresShown(idle)}; one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} on ${CORES} cores; ${lines.join('; ')}`;
  console.log(`#1637 ${told}`);
  expect(judged.filter(([, v]) => v.status === 'FAIL').map(([name]) => name), `FAIL ${told}`).toEqual([]);
  expect(judged.filter(([, v]) => v.status === 'BLOCKED').map(([name]) => name), `BLOCKED ${told}`).toEqual([]);
  const open = judged.filter(([, v]) => v.status !== 'PASS');
  if (!open.length) return;
  const counted = unfit(b, m).length === 0 && idle.length === RUNS && idle.every((c) => c !== null && c >= 1000);
  expect(counted ? open.map(([name, v]) => `${name}: ${v.status}`) : [], `on a fit reference Mac, with every run leaving at least one core idle, the judge read INCONCLUSIVE: ${told}`).toEqual([]);
  return ctx.skip(`INCONCLUSIVE ${told}`);
}

export const laneEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  RUSTC_WRAPPER: '',
  NODE_OPTIONS: `${process.env['NODE_OPTIONS'] ?? ''} --import ${JSON.stringify(pathToFileURL(PRELOAD).href)}`.trim(),
});

export function buildRelease(): string {
  const args = ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
  // deadline: a cold release build of deep-gpu ends well inside 15 minutes; past that the build has hung
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, RUSTC_WRAPPER: '' }, timeout: 900_000, killSignal: 'SIGKILL' });
  expect([run.error?.message ?? null, run.status], `cargo ${args.join(' ')}: ${(run.stderr ?? '').slice(-4000)}`).toEqual([null, 0]);
  const target = process.env['CARGO_TARGET_DIR'];
  return join(target ? resolve(REPO, target) : join(REPO, 'target'), 'release', 'deep-gpu');
}

export function draw(bin: string, out: string, calls: JsonObject[], what: string): JsonObject[] {
  // deadline: one run draws the walk twice in well under five minutes; past that deep-gpu has hung
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 300_000, killSignal: 'SIGKILL' });
  expect([run.error?.message ?? null, run.status], `${what}: deep-gpu run exited: ${(run.stderr ?? '').slice(-3000)}`).toEqual([null, 0]);
  const answer = lastJson(run.stdout ?? '', `${what}: deep-gpu run`);
  expect(answer['ok'], `${what}: deep-gpu run answered ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], `${what}: replies`);
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  for (const [k, r] of replies.entries()) expect(r['code'], `${what}: reply ${k + 1} is answered, not refused: ${shown(r)}`).toBeUndefined();
  return replies;
}

export interface Walk { gpu: number[]; pyramidMeasured: number[]; pyramidDeclared: number[] }

export function walkOf(reply: JsonObject, occlusion: boolean, what: string): Walk {
  const frames = objs(reply['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one timed frame for each of the walk's ${FRAMES} frames`).toBe(FRAMES);
  const gpu = frames.map((f, n) => num(f['gpu_ms'], `${what}: frame ${n} gpu_ms`));
  expect(gpu.filter((ms) => !(ms > 0)).length, `${what}: every frame reports GPU time above 0`).toBe(0);
  if (!occlusion) return { gpu, pyramidMeasured: [], pyramidDeclared: [] };
  const names = (f: JsonObject, field: string): string[] => Object.keys(obj(f[field], `${what}: ${field}`)).filter((k) => /pyramid/i.test(k));
  const first = frames[0] ?? {};
  const pass = names(first, 'passes_ms').filter((k) => names(first, 'declared_ms').includes(k));
  expect(pass.length, `${what}: the frame times and declares exactly one depth pyramid pass, got passes ${shown(first['passes_ms'] ?? null)} and declared ${shown(first['declared_ms'] ?? null)}`).toBe(1);
  const name = pass[0] ?? '';
  const read = (field: string): number[] => frames.map((f, n) => num(obj(f[field], `${what}: frame ${n} ${field}`)[name], `${what}: frame ${n} ${field}.${name}`));
  return { gpu, pyramidMeasured: read('passes_ms'), pyramidDeclared: read('declared_ms') };
}

export const LOOK: JsonObject = {
  id: 'look-1637-redraft', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A plain look for the city walk.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

export const CITY = { pitch: 30, blocksX: 200, blocksZ: 100, buildings: 20_000, streetItems: 100_000, eye: 1.7 } as const;
export const WALK = { x0: 40 * CITY.pitch, z: 50 * CITY.pitch, metres: 14 } as const;

function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x9e3779b9) >>> 0;
    const h = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
    const k = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
  };
}
const mm = (v: number): number => Math.round(v * 1000) / 1000;

export function cityDoc(): JsonObject {
  const u = stream(4688);
  const proto: number[] = []; const pos: JsonValue[] = []; const yaw: number[] = []; const scale: number[] = [];
  while (proto.length < CITY.streetItems) {
    const alongX = u() < 0.5;
    const line = alongX ? Math.floor(u() * (CITY.blocksZ + 1)) * CITY.pitch : Math.floor(u() * (CITY.blocksX + 1)) * CITY.pitch;
    const along = alongX ? u() * CITY.blocksX * CITY.pitch : u() * CITY.blocksZ * CITY.pitch;
    const side = (u() < 0.5 ? -1 : 1) * (3.2 + 1.3 * u());
    const kind = Math.min(3, Math.floor(u() * 4));
    const s = mm(0.9 + 0.2 * u());
    const x = mm(alongX ? along : line + side);
    const z = mm(alongX ? line + side : along);
    if (Math.abs(z - WALK.z) < 6 && x > WALK.x0 - 10 && x < WALK.x0 + WALK.metres + 10) continue;
    proto.push(kind); pos.push([x, kind === 2 ? mm(0.225 * s) : 0, z]); yaw.push(alongX ? 0 : 90); scale.push(s);
  }
  const material = (base: number[], roughness: number, metallic = 0): JsonObject => ({ kind: 'material@1', params: { base_color: base, roughness, metallic } });
  const box = (size: number[], at: number[], mat: string, visible = true): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos: at }, material: mat, ...(visible ? {} : { visible: false }) });
  const lathe = (outline: JsonValue[], segments: number, mat: string): JsonObject => ({ kind: 'lathe@1', params: { outline, segments }, material: mat, visible: false });
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [WALK.x0, CITY.eye, WALK.z], target: [WALK.x0 + 100, CITY.eye, WALK.z], fov: 60, near: 0.1, far: 3000 } },
    sky: { kind: 'sky@1', params: { top: [0.35, 0.5, 0.75, 1], low: [0.75, 0.82, 0.9, 1], ambient_top: [0.25, 0.3, 0.35], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', at: { rot: [-35, 60, 0] }, params: { illuminance: Math.PI, color: [1, 1, 1], shadow: false } },
    road: material([0.3, 0.3, 0.3, 1], 0.95),
    wall_a: material([0.62, 0.55, 0.48, 1], 0.9), wall_b: material([0.5, 0.52, 0.56, 1], 0.9), wall_c: material([0.7, 0.66, 0.6, 1], 0.9),
    iron: material([0.2, 0.2, 0.22, 1], 0.4, 1), leaf: material([0.12, 0.35, 0.12, 1], 0.85), wood: material([0.45, 0.3, 0.15, 1], 0.8), tin: material([0.1, 0.25, 0.15, 1], 0.6),
    ground: box([CITY.blocksX * CITY.pitch + 60, 1, CITY.blocksZ * CITY.pitch + 60], [(CITY.blocksX * CITY.pitch) / 2, -0.5, (CITY.blocksZ * CITY.pitch) / 2], 'road'),
    lamp: lathe([[0.08, 0, false], [0.08, 3.9, false], [0.3, 4, true], [0.28, 4.2, true], [0.04, 4.3, false]], 40, 'iron'),
    tree: lathe([[0.16, 0, false], [0.16, 2.1, false], [1.3, 2.6, true], [1.4, 3.6, true], [0.9, 4.9, true], [0.04, 5.6, false]], 48, 'leaf'),
    bench: box([1.8, 0.45, 0.5], [0, 0, 0], 'wood', false),
    bin: lathe([[0.22, 0, false], [0.25, 0.95, false], [0.27, 1, false], [0.04, 1.02, false]], 32, 'tin'),
    street: { kind: 'instance@1', params: { of: ['lamp', 'tree', 'bench', 'bin'], ids: proto.map((_, i) => i), proto, pos, yaw, scale } },
  };
  const tall = stream(1637);
  for (let j = 0; j < CITY.blocksZ; j++) {
    for (let i = 0; i < CITY.blocksX; i++) {
      const h = Math.round(120 + 280 * tall()) / 10;
      const k = j * CITY.blocksX + i;
      items[`b${String(k).padStart(5, '0')}`] = box([20, h, 20], [i * CITY.pitch + CITY.pitch / 2, h / 2, j * CITY.pitch + CITY.pitch / 2], ['wall_a', 'wall_b', 'wall_c'][k % 3] ?? 'wall_a');
    }
  }
  let order = 0;
  for (const [id, item] of Object.entries(items)) Object.assign(item, { id, name: id, order: `a${String(order++).padStart(6, '0')}`, layer: 'main' });
  const key = (axis: string, x: number): JsonObject => ({ target: `items/cam/params/${axis}/0`, type: 'f32', keys: { k0: { t: '0s', value: x, interp: 'linear' }, k1: { t: `${SECONDS}s`, value: x + WALK.metres, interp: 'linear' } } });
  return {
    format: 1, id: 'city-1637-redraft', profile: 'scene', title: 'city-1637-redraft', description: 'A street-level walk through 20,000 buildings and 100,000 street items.',
    size: SIZE, camera: 'cam', transport: { span: `${SECONDS}s` }, requires: { modules: { scene3d: '^1' } },
    layers: { main: { writer: 'agent:redraft', title: 'main', order: 'a0' } }, items, channels: { walk: key('position', WALK.x0), aim: key('target', WALK.x0 + 100) },
  };
}

export function walkCall(doc: string, occlusion: boolean): JsonObject {
  return { call: 'view3d', doc, look: LOOK, size: SIZE, frames: FRAMES, fps: FPS, capture: [], timings: true, ...(occlusion ? {} : { occlusion: 'off' }) };
}
