import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

export const ID = '#537.3f91633c';
export const TOLERANCE_M = 1e-4;
export const LIMIT_MS = 10;
export const PLANT = 'part_pose_in_world_space';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export interface Machine { [key: string]: unknown }
export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string; runs?: number[] }
export interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
export interface Bench {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: Reference[];
}
export const benchmark = async (): Promise<Bench> => (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;

export function unfit(machine: Machine, references: Reference[]): string[] {
  const out: string[] = [];
  if (!references.some((r) => machine['model'] === r.model && machine['chip'] === r.chip && machine['memoryBytes'] === r.memoryBytes))
    out.push(`model ${shown(machine['model'])}, chip ${shown(machine['chip'])}, memory ${shown(machine['memoryBytes'])} is none of the reference Macs`);
  if (machine['power'] !== 'ac') out.push(`power is ${shown(machine['power'])}, not mains`);
  if (machine['lowPowerMode'] !== false) out.push(`Low Power Mode is ${shown(machine['lowPowerMode'])}`);
  if (machine['thermalState'] !== 'nominal') out.push(`thermal state is ${shown(machine['thermalState'])}`);
  if (!machine['macosBuild']) out.push('the macOS build is missing');
  return out;
}

function cargo(args: string[]): string {
  const r = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
  });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Finished|Blocking waiting|Download/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

const BUILD = ['build', '--locked', '--bin', 'deep-gpu'];
export function useGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-537-4688-bin-'));
    error = cargo(BUILD);
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 1_080_000); // deadline: a cold debug build of deep-gpu, inside the lane's 20-minute cap
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  return (): string => {
    if (error !== '') throw new Error(`BLOCKED: deep-gpu doesn't build (cargo ${BUILD.join(' ')}): ${error}`);
    return join(dir, 'deep-gpu');
  };
}

export function scratch(): { dir: string; done: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'deep-537-4688-'));
  return { dir, done: () => rmSync(dir, { recursive: true, force: true }) };
}

export function put(dir: string, bytes: Uint8Array, ext: string): { sha: string; path: string } {
  const sha = sha256(bytes);
  const path = join(dir, `${sha}.${ext}`);
  writeFileSync(path, bytes);
  return { sha, path };
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function runGpu(bin: string, out: string, calls: JsonObject[], planted: string | null = null): JsonObject[] {
  const args = planted === null ? ['run'] : ['run', '--planted', planted];
  const r = spawnSync(bin, args, {
    cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024,
    timeout: 900_000, killSignal: 'SIGKILL', // deadline: one deep-gpu scenario, its logic bake and every frame it draws
  });
  if (r.error) throw new Error(`BLOCKED: deep-gpu ${args.join(' ')}: ${r.error.message}`);
  expect(r.status, `deep-gpu ${args.join(' ')} exits 0 (${r.signal ?? 'no signal'}); stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-gpu run writes one line').toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true, `deep-gpu run accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === calls.length, `one reply per call: ${shown(answer)}`).toBe(true);
  return (replies as JsonValue[]).map((v) => (isObject(v) ? v : {}));
}

export interface Frame { frame: number; raw: JsonObject }
export const UNDRAWABLE = ['unsupported_platform', 'gpu_unavailable'];
export function framesOf(reply: JsonObject, what: string): Frame[] {
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const frames = reply['frames'];
  expect(Array.isArray(frames), `${what} has frames: ${shown(reply)}`).toBe(true);
  return (frames as JsonValue[]).map((f, i) => {
    expect(isObject(f) && typeof f['frame'] === 'number', `${what}: frames[${i}] is a frame row`).toBe(true);
    return { frame: (f as JsonObject)['frame'] as number, raw: f as JsonObject };
  });
}
export function frameAt(frames: Frame[], n: number, what: string): Frame {
  const f = frames.find((x) => x.frame === n);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const LOOK: JsonObject = {
  id: 'look-537-redraft', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #537 redraft acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

export const TURRET_AT: V3 = [0, 1, 0];
export const BARREL_AT: V3 = [0, 0.25, 0.6];
export const TIP_AT: V3 = [0, 0, 2.2];

function boxMesh(lo: V3, hi: V3): { pos: number[]; nor: number[]; idx: number[] } {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (let a = 0; a < 3; a++) {
    for (const s of [-1, 1]) {
      const u = (a + 1) % 3;
      const v = (a + 2) % 3;
      const base = pos.length / 3;
      const corners: [number, number][] = [[lo[u]!, lo[v]!], [hi[u]!, lo[v]!], [hi[u]!, hi[v]!], [lo[u]!, hi[v]!]];
      for (const [cu, cv] of corners) {
        const p: V3 = [0, 0, 0];
        p[a] = s > 0 ? hi[a]! : lo[a]!;
        p[u] = cu;
        p[v] = cv;
        pos.push(...p);
        const n: V3 = [0, 0, 0];
        n[a] = s;
        nor.push(...n);
      }
      idx.push(...(s > 0 ? [base, base + 1, base + 2, base, base + 2, base + 3] : [base, base + 2, base + 1, base, base + 3, base + 2]));
    }
  }
  return { pos, nor, idx };
}

export function tankGltf(): Buffer {
  const meshes = [
    boxMesh([-1.4, 0, -2], [1.4, 1, 2]),
    boxMesh([-0.8, 0, -0.8], [0.8, 0.5, 0.8]),
    boxMesh([-0.1, -0.1, 0], [0.1, 0.1, 2.2]),
  ];
  const chunks: Buffer[] = [];
  const views: JsonObject[] = [];
  const accessors: JsonObject[] = [];
  let offset = 0;
  const add = (bytes: Buffer): number => {
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length });
    chunks.push(bytes);
    offset += bytes.length;
    return views.length - 1;
  };
  const floats = (xs: number[]): Buffer => {
    const b = Buffer.alloc(4 * xs.length);
    xs.forEach((x, i) => b.writeFloatLE(x, 4 * i));
    return b;
  };
  const gltfMeshes: JsonObject[] = meshes.map((m) => {
    const count = m.pos.length / 3;
    const lo = [0, 1, 2].map((c) => Math.min(...m.pos.filter((_, i) => i % 3 === c).map(Math.fround)));
    const hi = [0, 1, 2].map((c) => Math.max(...m.pos.filter((_, i) => i % 3 === c).map(Math.fround)));
    const position = accessors.push({ bufferView: add(floats(m.pos)), componentType: 5126, count, type: 'VEC3', min: lo, max: hi }) - 1;
    const normal = accessors.push({ bufferView: add(floats(m.nor)), componentType: 5126, count, type: 'VEC3' }) - 1;
    const ib = Buffer.alloc(2 * m.idx.length);
    m.idx.forEach((x, i) => ib.writeUInt16LE(x, 2 * i));
    const indices = accessors.push({ bufferView: add(ib), componentType: 5123, count: m.idx.length, type: 'SCALAR' }) - 1;
    return { primitives: [{ attributes: { POSITION: position, NORMAL: normal }, indices, material: 0, mode: 4 }] };
  });
  const bin = Buffer.concat(chunks);
  const gltf: JsonObject = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [
      { name: 'hull', mesh: 0, children: [1] },
      { name: 'turret', mesh: 1, translation: TURRET_AT, children: [2] },
      { name: 'barrel', mesh: 2, translation: BARREL_AT, children: [3] },
      { name: 'tip', translation: TIP_AT },
    ],
    meshes: gltfMeshes,
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.33, 0.38, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    buffers: [{ byteLength: bin.length, uri: `data:application/octet-stream;base64,${bin.toString('base64')}` }],
    bufferViews: views,
    accessors,
  };
  return Buffer.from(JSON.stringify(gltf));
}

export interface Fleet {
  instancer: string; logic: string; n: number; cols: number; spacing: number; freeze: number; one: number; turnAt: number; world: V3;
}
export const WRITES_AT = 4096;
const ARRAYS: [string, string, number][] = [['barrel', 'f64', 8], ['gen', 'i32', 4], ['live', 'bool', 4], ['pos', 'vec3', 24], ['turret', 'f64', 8], ['yaw', 'f64', 8]];
function layout(n: number): { at: Record<string, number>; pages: number } {
  const at: Record<string, number> = {};
  let o = 0;
  for (const [name, , size] of ARRAYS) {
    at[name] = WRITES_AT + o;
    o = Math.ceil((o + size * n) / 8) * 8;
  }
  return { at, pages: Math.ceil((WRITES_AT + o) / 65_536) };
}
export const writes = (n: number): JsonObject => Object.fromEntries(ARRAYS.map(([name, type]) => [name, { type, count: n }]));
const half = (f: Fleet): [number, number] => [((f.cols - 1) * f.spacing) / 2, ((f.n / f.cols - 1) * f.spacing) / 2];

export interface Pose { pos: V3; hull: number; turret: number; barrel: number }
export function poseOf(f: Fleet, i: number, k: number): Pose {
  const c = Math.min(k, f.freeze);
  const [hx, hz] = half(f);
  return {
    pos: [(i % f.cols) * f.spacing - hx, 0, Math.floor(i / f.cols) * f.spacing - hz],
    hull: (13 * i) % 360,
    turret: ((7 * i + 3 * c) % 360) + (i === f.one && k >= f.turnAt ? 45 : 0),
    barrel: ((11 * i + 2 * c) % 41) - 20,
  };
}

const rad = (d: number): number => (d * Math.PI) / 180;
const ry = (d: number, p: V3): V3 => [Math.cos(rad(d)) * p[0] + Math.sin(rad(d)) * p[2], p[1], -Math.sin(rad(d)) * p[0] + Math.cos(rad(d)) * p[2]];
const rx = (d: number, p: V3): V3 => [p[0], Math.cos(rad(d)) * p[1] - Math.sin(rad(d)) * p[2], Math.sin(rad(d)) * p[1] + Math.cos(rad(d)) * p[2]];
const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export function tipOf(f: Fleet, i: number, k: number): V3 {
  const p = poseOf(f, i, k);
  let v = rx(p.barrel, TIP_AT);
  v = ry(p.turret, plus(BARREL_AT, v));
  v = ry(p.hull, plus(TURRET_AT, v));
  return plus(f.world, plus(p.pos, v));
}

export const unitName = (f: Fleet, slot: number): string => `${f.instancer}#${slot}.1`;
export const tipPath = (f: Fleet): string => `items/${f.instancer}/nodes/tip`;
export const elementsPath = (f: Fleet): string => `items/${f.instancer}/elements`;

export function tipProblems(f: Fleet, frame: Frame, how: string): string[] {
  const values = frame.raw['values'];
  const tips = isObject(values) ? values[tipPath(f)] : undefined;
  if (!Array.isArray(tips) || tips.length !== f.n) return [`${how} frame ${frame.frame}: values["${tipPath(f)}"] holds no tip for each of the ${f.n} slots: ${shown(tips)}`];
  const out: string[] = [];
  tips.forEach((t, i) => {
    const want = tipOf(f, i, frame.frame);
    if (!Array.isArray(t) || t.length !== 3 || !t.every((x) => typeof x === 'number')) {
      out.push(`${how} frame ${frame.frame}: ${unitName(f, i)} has no barrel tip (${shown(t)}), the f64 reference is ${shown(want)}`);
      return;
    }
    const got = t as V3;
    const d = Math.hypot(got[0] - want[0], got[1] - want[1], got[2] - want[2]);
    if (!(d <= TOLERANCE_M)) out.push(`${how} frame ${frame.frame}: ${unitName(f, i)}'s barrel tip ${shown(got)} lies ${d.toExponential(3)} m from the f64 reference ${shown(want)}, past ${TOLERANCE_M} m`);
  });
  return out;
}

export function elementProblems(f: Fleet, frame: Frame, how: string): string[] {
  const values = frame.raw['values'];
  const rows = isObject(values) ? values[elementsPath(f)] : undefined;
  if (!Array.isArray(rows)) return [`${how} frame ${frame.frame}: values["${elementsPath(f)}"] lists no elements: ${shown(rows)}`];
  const ids = rows.map((r) => (isObject(r) ? r['id'] : null));
  const want = Array.from({ length: f.n }, (_, i) => unitName(f, i));
  return JSON.stringify(ids) === JSON.stringify(want) ? [] : [`${how} frame ${frame.frame}: the live elements are ${shown(ids)}, not ${f.n} units ${want[0]} to ${want[f.n - 1]}`];
}

export function uploadsOf(frame: Frame, instancer: string): number[] | null {
  const u = frame.raw['element_uploads'];
  if (!isObject(u)) return null;
  const slots = u[instancer];
  if (slots === undefined) return [];
  return Array.isArray(slots) && slots.every((s) => typeof s === 'number') ? [...(slots as number[])].sort((a, b) => a - b) : null;
}

const uleb = (n: number): number[] => {
  const out: number[] = [];
  let v = n;
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
};
const sleb = (n: number): number[] => {
  const out: number[] = [];
  let v = BigInt(n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
};
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const name = (s: string): number[] => {
  const b = [...Buffer.from(s, 'utf8')];
  return [...uleb(b.length), ...b];
};
const f64 = (v: number): number[] => {
  const b = Buffer.alloc(8);
  b.writeDoubleLE(v);
  return [...b];
};
const get = (i: number): number[] => [0x20, ...uleb(i)];
const set = (i: number): number[] => [0x21, ...uleb(i)];
const tee = (i: number): number[] => [0x22, ...uleb(i)];
const i32 = (v: number): number[] => [0x41, ...sleb(v)];
const F64 = (v: number): number[] => [0x44, ...f64(v)];
const OP = {
  select: 0x1b, i32eq: 0x46, i32ltS: 0x48, i32ltU: 0x49, i32geS: 0x4e, add: 0x6a, sub: 0x6b, mul: 0x6c, divU: 0x6e, remU: 0x70, and: 0x71, shl: 0x74,
  f64add: 0xa0, wrap: 0xa7, f64fromS: 0xb7, f64fromU: 0xb8,
} as const;
const storeI32 = (offset: number): number[] => [0x36, 2, ...uleb(offset)];
const storeF64 = (offset: number): number[] => [0x39, 3, ...uleb(offset)];

export function fleetProgram(f: Fleet): Buffer {
  const { at, pages } = layout(f.n);
  const [hx, hz] = half(f);
  const K = 0, I = 1, KK = 2, Q = 3, C = 4, O = 5;
  const body: number[] = [
    ...get(K), OP.wrap, ...set(KK),
    ...get(KK), ...i32(f.freeze), ...get(KK), ...i32(f.freeze), OP.i32ltS, OP.select, ...set(C),
    ...i32(0), ...set(I),
    0x03, 0x40,
    ...get(I), ...i32(2), OP.shl, ...i32(at['live']!), OP.add, ...i32(1), ...storeI32(0),
    ...get(I), ...i32(2), OP.shl, ...i32(at['gen']!), OP.add, ...i32(1), ...storeI32(0),
    ...get(I), ...i32(24), OP.mul, ...i32(at['pos']!), OP.add, ...set(Q),
    ...get(Q), ...get(I), ...i32(f.cols), OP.remU, ...i32(f.spacing), OP.mul, ...i32(hx), OP.sub, OP.f64fromS, ...storeF64(0),
    ...get(Q), ...F64(0), ...storeF64(8),
    ...get(Q), ...get(I), ...i32(f.cols), OP.divU, ...i32(f.spacing), OP.mul, ...i32(hz), OP.sub, OP.f64fromS, ...storeF64(16),
    ...get(I), ...i32(3), OP.shl, ...set(O),
    ...get(O), ...i32(at['yaw']!), OP.add, ...get(I), ...i32(13), OP.mul, ...i32(360), OP.remU, OP.f64fromU, ...storeF64(0),
    ...get(O), ...i32(at['turret']!), OP.add,
    ...get(I), ...i32(7), OP.mul, ...get(C), ...i32(3), OP.mul, OP.add, ...i32(360), OP.remU, OP.f64fromU,
    ...F64(45), ...F64(0), ...get(I), ...i32(f.one), OP.i32eq, ...get(KK), ...i32(f.turnAt), OP.i32geS, OP.and, OP.select,
    OP.f64add, ...storeF64(0),
    ...get(O), ...i32(at['barrel']!), OP.add,
    ...get(I), ...i32(11), OP.mul, ...get(C), ...i32(2), OP.mul, OP.add, ...i32(41), OP.remU, ...i32(20), OP.sub, OP.f64fromS, ...storeF64(0),
    ...get(I), ...i32(1), OP.add, ...tee(I), ...i32(f.n), OP.i32ltU, 0x0d, 0x00,
    0x0b,
    0x0b,
  ];
  const step = [...vec([[...uleb(5), 0x7f]]), ...body];
  const init = [0x00, 0x0b];
  const bytes = [
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, ...vec([[0x7e]]), ...vec([])]])),
    ...section(3, vec([uleb(0), uleb(0)])),
    ...section(5, vec([[0x01, ...uleb(pages), ...uleb(pages)]])),
    ...section(6, vec([[0x7f, 0x00, ...i32(0), 0x0b], [0x7f, 0x00, ...i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([[...uleb(init.length), ...init], [...uleb(step.length), ...step]])),
  ];
  return Buffer.from(bytes);
}

const column = (array: string, as?: string): JsonObject => (as === undefined ? { array } : { array, as });
export function fleetItems(f: Fleet, program: string, gltf: string): Record<string, JsonObject> {
  const a = (n: string): string => `${f.logic}.${n}`;
  return {
    olive: { kind: 'material@1', params: { base_color: [0.33, 0.38, 0.2, 1], metallic: 0, roughness: 0.8 } },
    tank: { kind: 'mesh.asset@1', params: { sha256: gltf, node: { scene: 0 } }, material: 'olive', visible: false },
    [f.logic]: { kind: 'logic@1', params: { program, step_rate: 60, reads: [], writes: writes(f.n) } },
    [f.instancer]: {
      kind: 'instance@1', at: { pos: f.world },
      params: {
        of: ['tank'], live: column(a('live'), 'bool'), gen: column(a('gen'), 'u32'), pos: column(a('pos')), yaw: column(a('yaw')),
        parts: { turret: column(a('turret')), barrel: column(a('barrel')) },
      },
    },
  };
}

export function sceneDoc(id: string, size: [number, number], span: string, cam: { position: V3; target: V3 }, items: Record<string, JsonObject>, ground: [number, number]): JsonObject {
  const all: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: cam.position, target: cam.target, fov: 60, near: 0.5, far: 2000 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
    soil: { kind: 'material@1', params: { base_color: [0.4, 0.35, 0.28, 1], metallic: 0, roughness: 1 } },
    ground: { kind: 'mark.box@1', params: { size: [ground[0], 0.2, ground[1]] }, at: { pos: [0, -0.1, 0] }, material: 'soil' },
    ...items,
  };
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(all)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #537 redraft acceptance fixture.`, size, camera: 'cam', seed: 537,
    transport: { span, frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', logic: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}
