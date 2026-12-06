import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));

export const LOGIC = 'sheets';
export const MESH = 'mesh';
export const CHUNKS = 2;
export const VERTICES = 12_000;
export const INDICES = 18_000;
export const QUADS = VERTICES / 4;
export const COLUMNS = 60;
export const SPACING = 0.5;
export const LEFT = -32;
export const SHIFT = 34;
export const LIFT = 0.01;
export const MOVING = 40;
export const FRAMES = 64;
export const FPS = 60;
export const SETTLED = 10;
export const PLAIN_FRAMES = 16;
export const SIZE: [number, number] = [320, 240];

const READS_AT = 0;
const WRITES_AT = 1024;
const POS = WRITES_AT;
const NRM = POS + CHUNKS * VERTICES * 24;
const IDX = NRM + CHUNKS * VERTICES * 24;
const CNT = IDX + CHUNKS * INDICES * 4;
const PAGES = 32;

const I32 = 0x7f;
const I64 = 0x7e;
const F64 = 0x7c;

function uleb(value: number): number[] {
  const out: number[] = [];
  let n = value;
  for (;;) {
    const low = n % 128;
    n = Math.floor(n / 128);
    out.push(n === 0 ? low : low | 0x80);
    if (n === 0) return out;
  }
}

function sleb(value: number): number[] {
  const out: number[] = [];
  let n = value;
  for (;;) {
    const low = n & 0x7f;
    n >>= 7;
    const done = (n === 0 && (low & 0x40) === 0) || (n === -1 && (low & 0x40) !== 0);
    out.push(done ? low : low | 0x80);
    if (done) return out;
  }
}

const f64Bytes = (x: number): number[] => [...new Uint8Array(new Float64Array([x]).buffer)];
const get = (i: number): number[] => [0x20, ...uleb(i)];
const set = (i: number): number[] => [0x21, ...uleb(i)];
const tee = (i: number): number[] => [0x22, ...uleb(i)];
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const i64 = (n: number): number[] => [0x42, ...sleb(n)];
const f64 = (x: number): number[] => [0x44, ...f64Bytes(x)];
const storeF64 = (offset: number): number[] => [0x39, 3, ...uleb(offset)];
const storeI32 = (offset: number): number[] => [0x36, 2, ...uleb(offset)];
const LOOP = [0x03, 0x40];
const END = [0x0b];
const BR_IF_LOOP = [0x0d, 0x00];
const ADD = [0x6a];
const MUL = [0x6c];
const DIV_U = [0x6e];
const REM_U = [0x70];
const AND = [0x71];
const SHR_U = [0x76];
const LT_U = [0x49];
const I64_LT_S = [0x53];
const SELECT = [0x1b];
const F_ADD = [0xa0];
const F_MUL = [0xa2];
const F_OF_I32_S = [0xb7];
const F_OF_I32_U = [0xb8];
const F_OF_I64_S = [0xb9];

const K = 0;
const C = 1;
const Q = 2;
const J = 3;
const V = 4;
const A = 5;
const B = 6;
const Y = 7;
const X0 = 8;

function stepCode(): number[] {
  const corner = [
    ...get(C), ...i32(VERTICES), ...MUL, ...get(Q), ...i32(4), ...MUL, ...ADD, ...get(J), ...ADD, ...set(V),
    ...get(V), ...i32(24), ...MUL, ...i32(POS), ...ADD, ...set(A),
    ...get(A),
    ...get(X0), ...get(Q), ...i32(COLUMNS), ...REM_U, ...get(J), ...i32(1), ...AND, ...ADD, ...F_OF_I32_U, ...f64(SPACING), ...F_MUL, ...F_ADD,
    ...storeF64(0),
    ...get(A), ...get(Y), ...storeF64(8),
    ...get(A), ...get(Q), ...i32(COLUMNS), ...DIV_U, ...get(J), ...i32(1), ...SHR_U, ...ADD, ...F_OF_I32_U, ...f64(SPACING), ...F_MUL, ...storeF64(16),
    ...get(A), ...i32(NRM - POS), ...ADD, ...set(A),
    ...get(A), ...f64(0), ...storeF64(0),
    ...get(A), ...f64(1), ...storeF64(8),
    ...get(A), ...f64(0), ...storeF64(16),
  ];
  const triangles = [[0, 0], [4, 2], [8, 1], [12, 1], [16, 2], [20, 3]].flatMap(([offset, d]) => [...get(A), ...get(B), ...i32(d!), ...ADD, ...storeI32(offset!)]);
  return [
    ...i32(0), ...set(C),
    ...LOOP,
    ...get(C), ...F_OF_I32_S,
    ...get(K), ...i64(MOVING), ...get(K), ...i64(MOVING), ...I64_LT_S, ...SELECT, ...F_OF_I64_S,
    ...F_MUL, ...f64(LIFT), ...F_MUL, ...set(Y),
    ...f64(LEFT), ...get(C), ...F_OF_I32_S, ...f64(SHIFT), ...F_MUL, ...F_ADD, ...set(X0),
    ...i32(0), ...set(Q),
    ...LOOP,
    ...i32(0), ...set(J),
    ...LOOP,
    ...corner,
    ...get(J), ...i32(1), ...ADD, ...tee(J), ...i32(4), ...LT_U, ...BR_IF_LOOP,
    ...END,
    ...get(C), ...i32(INDICES), ...MUL, ...get(Q), ...i32(6), ...MUL, ...ADD, ...i32(4), ...MUL, ...i32(IDX), ...ADD, ...set(A),
    ...get(Q), ...i32(4), ...MUL, ...set(B),
    ...triangles,
    ...get(Q), ...i32(1), ...ADD, ...tee(Q), ...i32(QUADS), ...LT_U, ...BR_IF_LOOP,
    ...END,
    ...get(C), ...i32(8), ...MUL, ...i32(CNT), ...ADD, ...set(A),
    ...get(A), ...i32(VERTICES), ...storeI32(0),
    ...get(A), ...i32(INDICES), ...storeI32(4),
    ...get(C), ...i32(1), ...ADD, ...tee(C), ...i32(CHUNKS), ...LT_U, ...BR_IF_LOOP,
    ...END,
    ...END,
  ];
}

const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const named = (s: string): number[] => [...uleb(Buffer.byteLength(s)), ...Buffer.from(s)];
const body = (locals: number[], code: number[]): number[] => [...uleb(locals.length + code.length), ...locals, ...code];

export interface Program { bytes: Buffer; sha: string }

export function program(): Program {
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 1, I64, 0]])),
    ...section(3, vec([[0], [0]])),
    ...section(5, vec([[0x01, ...uleb(PAGES), ...uleb(PAGES)]])),
    ...section(6, vec([[I32, 0, ...i32(READS_AT), ...END], [I32, 0, ...i32(WRITES_AT), ...END]])),
    ...section(7, vec([[...named('memory'), 2, 0], [...named('init'), 0, 0], [...named('step'), 0, 1], [...named('reads_at'), 3, 0], [...named('writes_at'), 3, 1]])),
    ...section(10, vec([body([0], END), body([2, 6, I32, 2, F64], stepCode())])),
  ]);
  return { bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

export function vertexAt(c: number, i: number, k: number): [number, number, number] {
  const q = Math.floor(i / 4);
  const j = i % 4;
  return [LEFT + c * SHIFT + ((q % COLUMNS) + (j & 1)) * SPACING, c * Math.min(k, MOVING) * LIFT, (Math.floor(q / COLUMNS) + (j >> 1)) * SPACING];
}

export function indicesOf(q: number): number[] {
  return [0, 2, 1, 1, 2, 3].map((d) => 4 * q + d);
}

interface WasmApi {
  Module: new (bytes: Uint8Array) => object;
  Instance: new (module: object, imports: object) => { exports: Record<string, unknown> };
}

export interface Written { positions: Float64Array; normals: Float64Array; indices: Int32Array; counts: Int32Array }

export function stepInNode(bytes: Buffer, steps: number[]): Written[] {
  const wasm = (globalThis as unknown as { WebAssembly: WasmApi }).WebAssembly;
  const instance = new wasm.Instance(new wasm.Module(new Uint8Array(bytes)), {});
  const memory = instance.exports['memory'] as { buffer: ArrayBuffer };
  const init = instance.exports['init'] as (seed: bigint) => void;
  const step = instance.exports['step'] as (k: bigint) => void;
  init(0n);
  return steps.map((k) => {
    step(BigInt(k));
    const copy = memory.buffer.slice(0);
    return {
      positions: new Float64Array(copy, POS, CHUNKS * VERTICES * 3),
      normals: new Float64Array(copy, NRM, CHUNKS * VERTICES * 3),
      indices: new Int32Array(copy, IDX, CHUNKS * INDICES),
      counts: new Int32Array(copy, CNT, CHUNKS * 2),
    };
  });
}

export function writtenProblems(w: Written, k: number): string[] {
  const out: string[] = [];
  if ([...w.counts].join(',') !== [VERTICES, INDICES, VERTICES, INDICES].join(',')) out.push(`step ${k}: counts are ${[...w.counts].join(', ')}`);
  for (let c = 0; c < CHUNKS && out.length < 20; c++) {
    for (let i = 0; i < VERTICES && out.length < 20; i++) {
      const at = 3 * (c * VERTICES + i);
      const want = vertexAt(c, i, k);
      const got = [w.positions[at], w.positions[at + 1], w.positions[at + 2]];
      if (got.some((x, d) => x !== want[d])) out.push(`step ${k}: chunk ${c} vertex ${i} is ${got.join(', ')}, not ${want.join(', ')}`);
      const n = [w.normals[at], w.normals[at + 1], w.normals[at + 2]];
      if (n.join(',') !== '0,1,0') out.push(`step ${k}: chunk ${c} vertex ${i}'s normal is ${n.join(', ')}`);
    }
    for (let q = 0; q < QUADS && out.length < 20; q++) {
      const at = c * INDICES + 6 * q;
      const got = [...w.indices.subarray(at, at + 6)];
      if (got.join(',') !== indicesOf(q).join(',')) out.push(`step ${k}: chunk ${c} quad ${q}'s indices are ${got.join(', ')}`);
    }
  }
  return out;
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const LOOK: JsonObject = {
  id: 'look-214-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #214 budget acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 45, 60], target: [0, 0, 12], fov: 60, near: 0.5, far: 500 } };
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.2, 0.3, 0.5, 1], low: [0.5, 0.55, 0.6, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.2, 0.2, 0.2] } };
const PAINT: JsonObject = { kind: 'material@1', params: { base_color: [0.7, 0.5, 0.3, 1], unlit: true } };

function sessionDoc(id: string, items: Record<string, JsonObject>, modules: JsonObject): JsonObject {
  const all: Record<string, JsonObject> = { cam: CAMERA, sky: SKY, paint: PAINT, ...items };
  const placed: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(all)) placed[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #214 budget acceptance fixture.`, size: [...SIZE], seed: 214, camera: 'cam',
    transport: { span: '2s', frame_rate: [FPS, 1] }, requires: { modules }, layers: { main: { writer: 'agent:sess-214', title: 'main', order: 'a0' } }, items: placed,
  };
}

export function meshDoc(sha: string): JsonObject {
  return sessionDoc('sheets-214', {
    [LOGIC]: {
      kind: 'logic@1',
      params: {
        program: sha, step_rate: FPS, reads: [], budget: { fuel: 10_000_000, memory: 4 },
        writes: {
          pos: { type: 'vec3', count: CHUNKS * VERTICES },
          nrm: { type: 'vec3', count: CHUNKS * VERTICES },
          idx: { type: 'i32', count: CHUNKS * INDICES },
          cnt: { type: 'i32', count: CHUNKS * 2 },
        },
      },
    },
    [MESH]: {
      kind: 'mesh.logic@1',
      params: { logic: LOGIC, chunks: CHUNKS, max_vertices: VERTICES, max_indices: INDICES, positions: 'pos', normals: 'nrm', indices: 'idx', counts: 'cnt' },
      material: 'paint',
    },
  }, { scene3d: '^1', logic: '^1' });
}

export function plainDoc(): JsonObject {
  return sessionDoc('plain-214', {
    slab: { kind: 'mark.box@1', params: { size: [30, 1, 25] }, material: 'paint', at: { pos: [0, 0, 12] } },
  }, { scene3d: '^1' });
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export const view3d = (doc: string, frames: number, assets: Record<string, string>): JsonObject =>
  ({ call: 'view3d', look: LOOK, doc, size: [...SIZE], fps: FPS, from: 0, frames, counts: true, timings: true, assets });

export interface Built { path: string; error: string }

export function buildRelease(dir: string): Built {
  const args = ['build', '--locked', '--release', '--bin', 'deep-gpu', '--message-format=json-render-diagnostics'];
  const r = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024,
    // deadline: a release build that hangs turns into a failure here instead of holding the lane
    timeout: 900_000,
  });
  if (r.error) return { path: '', error: `cargo ${args.join(' ')} could not run: ${r.error.message}` };
  if (r.status !== 0) return { path: '', error: `cargo ${args.join(' ')} exited ${r.status}:\n${(r.stderr ?? '').slice(-4000)}` };
  let exe = '';
  for (const line of (r.stdout ?? '').split('\n')) {
    if (!line.startsWith('{')) continue;
    const m = JSON.parse(line) as { reason?: string; target?: { name?: string }; executable?: string | null };
    if (m.reason === 'compiler-artifact' && m.target?.name === 'deep-gpu' && m.executable) exe = m.executable;
  }
  if (!exe) return { path: '', error: `cargo ${args.join(' ')} named no deep-gpu executable` };
  const path = join(dir, 'deep-gpu');
  copyFileSync(exe, path);
  chmodSync(path, 0o755);
  return { path, error: '' };
}

export interface Ran { status: number | null; signal: string | null; error: string; stdout: string; stderr: string }

export function runGpu(bin: string, out: string, calls: JsonObject[]): Ran {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: a deep-gpu run that hangs turns into a failure here instead of holding the lane
    timeout: 300_000,
  });
  return { status: r.status, signal: r.signal, error: r.error ? r.error.message : '', stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
