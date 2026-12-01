import { createHash } from 'node:crypto';
import { FUEL, MARK, MEMORY_MIB, STEP_RATE, posOf, writesOf, type Herd } from './programs.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export const FRAMES = 16;
export const SPAN_S = 1;
export const FRAME_RATE = FRAMES / SPAN_S;
export const UNIT = 1 / 32;
export type GaitName = 'walk' | 'run' | 'idle';
export interface Gait { name: GaitName; stride: number; swing: number; bob: number; color: V3 }
export const GAITS: Record<GaitName, Gait> = {
  walk: { name: 'walk', stride: 8, swing: 4, bob: 2, color: [0.9, 0.35, 0.1] },
  run: { name: 'run', stride: 12, swing: 8, bob: 4, color: [0.1, 0.45, 0.9] },
  idle: { name: 'idle', stride: 0, swing: 2, bob: 3, color: [0.2, 0.75, 0.3] },
};
export const GAIT_NAMES: GaitName[] = ['walk', 'run', 'idle'];
const turn = (f: number): number => (2 * Math.PI * f) / FRAMES;
export interface Pose { stride: number; swing: number; bob: number }
export const poseOf = (g: Gait, f: number): Pose => ({
  stride: Math.round(g.stride * Math.sin(turn(f))), swing: Math.round(g.swing * Math.sin(turn(f))), bob: Math.round(g.bob * Math.cos(turn(f))),
});

export interface Mesh { positions: V3[]; triangles: [number, number, number][] }
const FACES = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] as const;
export type Box = [lo: V3, hi: V3];
export function boxesOf(g: Gait, f: number): Box[] {
  const { stride, swing, bob } = poseOf(g, f);
  return [
    [[-2, 24 + bob, -8], [2, 44 + bob, 8]],
    [[-4, 44 + bob, -4], [4, 52 + bob, 4]],
    [[-3 - stride, 0, -7], [3 - stride, 24, -1]],
    [[-2 + stride, 4, 1], [2 + stride, 24, 7]],
    [[-2 + swing, 24 + bob, -12], [2 + swing, 42 + bob, -8]],
    [[-1 - swing, 30 + bob, 8], [1 - swing, 42 + bob, 12]],
  ];
}
export function walkerMesh(g: Gait, f: number): Mesh {
  const mesh: Mesh = { positions: [], triangles: [] };
  for (const [lo, hi] of boxesOf(g, f)) {
    const base = mesh.positions.length;
    for (let k = 0; k < 8; k++) mesh.positions.push([(k & 1 ? hi[0] : lo[0]) * UNIT, (k & 2 ? hi[1] : lo[1]) * UNIT, (k & 4 ? hi[2] : lo[2]) * UNIT]);
    for (const [a, b, c, d] of FACES) mesh.triangles.push([base + a, base + b, base + c], [base + a, base + c, base + d]);
  }
  return mesh;
}
export function silhouetteOf(g: Gait, f: number): string {
  const cells = new Set<string>();
  for (const [lo, hi] of boxesOf(g, f)) for (let x = lo[0]; x < hi[0]; x++) for (let y = lo[1]; y < hi[1]; y++) cells.add(`${x},${y}`);
  return [...cells].sort().join(' ');
}
export interface Asset { bytes: Buffer; sha: string }
export function gltfOf(m: Mesh): Asset {
  const pos = Buffer.alloc(m.positions.length * 12);
  const idx = Buffer.alloc(m.triangles.length * 12);
  m.positions.forEach((p, i) => p.forEach((v, k) => pos.writeFloatLE(v, i * 12 + k * 4)));
  m.triangles.forEach((t, i) => t.forEach((v, k) => idx.writeUInt32LE(v, i * 12 + k * 4)));
  const axis = (k: number): number[] => m.positions.map((p) => p[k]!);
  const doc = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: m.positions.length, type: 'VEC3', min: [0, 1, 2].map((k) => Math.min(...axis(k))), max: [0, 1, 2].map((k) => Math.max(...axis(k))) },
      { bufferView: 1, componentType: 5125, count: m.triangles.length * 3, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length }],
    buffers: [{ byteLength: pos.length + idx.length, uri: `data:application/octet-stream;base64,${Buffer.concat([pos, idx]).toString('base64')}` }],
  };
  const bytes = Buffer.from(JSON.stringify(doc));
  return { bytes, sha: sha256(bytes) };
}
const made = new Map<GaitName, Asset[]>();
export function framesOf(name: GaitName): Asset[] {
  const known = made.get(name);
  if (known) return known;
  const frames = Array.from({ length: FRAMES }, (_, f) => gltfOf(walkerMesh(GAITS[name], f)));
  made.set(name, frames);
  return frames;
}
export const allFrames = (): Asset[] => GAIT_NAMES.flatMap(framesOf);
export function fixtureProblems(): string[] {
  const out: string[] = [];
  const seen = new Map<string, string>();
  for (const name of GAIT_NAMES) {
    const frames = framesOf(name);
    if (frames.length !== FRAMES) out.push(`${name} holds ${frames.length} frames, not ${FRAMES}`);
    for (let f = 0; f < FRAMES; f++) {
      const side = silhouetteOf(GAITS[name], f);
      const twin = seen.get(side);
      if (twin) out.push(`${name}'s frame ${f} has the outline of ${twin} seen from the side`);
      seen.set(side, `${name}'s frame ${f}`);
    }
    const counts = new Set(Array.from({ length: FRAMES }, (_, f) => walkerMesh(GAITS[name], f)).map((m) => `${m.positions.length}/${m.triangles.length}`));
    if (counts.size !== 1) out.push(`${name}'s frames don't share one topology: ${[...counts].join(', ')}`);
  }
  return out;
}

export const FLICKS = 705_600_000;
export const stepFlicks = (k: number): number => k * (FLICKS / STEP_RATE);
export const SEED = 307;
export const WRITER = 'agent:sess-307';

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export const LOOK: JsonObject = {
  id: 'look-307-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #307 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #307 acceptance tests.' };
const REQUIRES: JsonObject = { modules: { scene3d: '^1', logic: '^1' } };
const TRANSPORT: JsonObject = { span: '12s', frame_rate: [60, 1] };
function ordered(items: Record<string, JsonObject>, layer: boolean): JsonObject {
  const out: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) out[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, ...(layer ? { layer: 'main' } : {}), ...item };
  return out;
}
export function sessionDoc(id: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #307 acceptance fixture.`, size: [...size], seed: SEED, camera: 'cam', transport: TRANSPORT,
    requires: REQUIRES, layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, ...extra, items: ordered(items, true),
  };
}
export interface Stored { sha: string; kind?: 'mesh' }
export function agentDoc(title: string, size: Size, items: Record<string, JsonObject>, assets: Record<string, Stored>, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #307 acceptance fixture.`, size: [...size], seed: SEED, camera: 'cam', transport: TRANSPORT,
    requires: REQUIRES, ...extra, items: ordered(items, false),
    assets: Object.fromEntries(Object.entries(assets).map(([name, a]) => [name, { sha256: a.sha, ...(a.kind ? { kind: a.kind } : {}), license: LICENSE }])),
  };
}

export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const DAY_SKY: JsonObject = { kind: 'sky@1', params: { top: [0.2, 0.3, 0.5, 1], low: [0.5, 0.55, 0.6, 1], ambient_top: [0.2, 0.2, 0.25], ambient_low: [0.1, 0.1, 0.1] } };
export const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } };
export const paint = (color: V3, lit = false): JsonObject =>
  ({ kind: 'material@1', params: lit ? { base_color: [...color, 1], metallic: 0, roughness: 0.8 } : { base_color: [...color, 1], unlit: true } });
export const groundUnder = (h: Herd): Record<string, JsonObject> => {
  const [width, depth] = [h.columns * h.spacing + 20, (h.slots / h.columns) * h.spacing + 20];
  return {
    ground_paint: paint([0.3, 0.32, 0.3], true),
    ground: { kind: 'mark.box@1', params: { size: [width, 0.25, depth] }, material: 'ground_paint', at: { pos: [-h.spacing / 2, -0.125, depth / 2 - 10 - h.spacing / 2] } },
  };
};
export const column = (array: string, as: string): JsonObject => ({ array, as });
export const logicItem = (h: Herd, program: string): JsonObject => ({
  kind: 'logic@1',
  params: {
    program, step_rate: STEP_RATE, reads: [], budget: { fuel: FUEL, memory: MEMORY_MIB },
    writes: Object.fromEntries(writesOf(h).map(([name, type, count]) => [name, { type, count }])),
  },
});

export const LOGIC = 'herd';
export const INSTANCER = 'crowd';
export const STAND = 'stand';
export const IMPOSTOR_BANDS: JsonObject = { bands: [{ below_px: 12, show: 'proxy', params: { impostor: { views: 8, size: 32 } } }], margin: 0.1 };
export const sequenceParams = (name: GaitName): JsonObject =>
  ({ frames: framesOf(name).map((a) => a.sha), frame_rate: FRAME_RATE, start: '0s', interpolate: 'linear' });
export function sequenceItems(bands: boolean, lit: boolean): Record<string, JsonObject> {
  const out: Record<string, JsonObject> = {};
  for (const name of GAIT_NAMES) {
    out[`${name}_paint`] = paint(GAITS[name].color, lit);
    out[name] = { kind: 'mesh.sequence@1', params: sequenceParams(name), material: `${name}_paint`, visible: false, ...(bands ? { lod: IMPOSTOR_BANDS } : {}) };
  }
  return out;
}
export const CYCLE: JsonObject = { phase: column(`${LOGIC}.phase`, 'f32'), rate: column(`${LOGIC}.rate`, 'f32') };
export interface CrowdOptions { camera: JsonObject; bands?: boolean; cycle?: boolean; stand?: boolean; lit?: boolean }
export function crowdItems(h: Herd, program: string, o: CrowdOptions): Record<string, JsonObject> {
  return {
    cam: o.camera,
    ...(o.lit ? { sky: DAY_SKY, sun: SUN, ...groundUnder(h) } : { sky: DARK_SKY }),
    ...sequenceItems(o.bands === true, o.lit === true),
    ...(o.stand ? { [STAND]: { kind: 'mesh.asset@1', params: { sha256: framesOf('walk')[0]!.sha, node: 0 }, material: 'idle_paint', visible: false } } : {}),
    [LOGIC]: logicItem(h, program),
    [INSTANCER]: {
      kind: 'instance@1',
      params: {
        of: [...GAIT_NAMES, ...(o.stand ? [STAND] : [])],
        live: column(`${LOGIC}.live`, 'bool'), gen: column(`${LOGIC}.gen`, 'u32'), pos: column(`${LOGIC}.pos`, 'f32'), proto: column(`${LOGIC}.proto`, 'u16'),
        ...(o.cycle === false ? {} : { cycle: CYCLE }),
      },
    },
  };
}
export const programAssets = (program: string): Record<string, Stored> => ({
  herd_program: { sha: program },
  ...Object.fromEntries(GAIT_NAMES.flatMap((name) => framesOf(name).map((a, f): [string, Stored] => [`${name}_${String(f).padStart(2, '0')}`, { sha: a.sha, kind: 'mesh' }]))),
});

export const CLOSE_SIZE: Size = [320, 256];
const EYE = 0.875;
export const closeUp = (at: V3): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [at[0], at[1] + EYE, at[2] - 10], target: [at[0], at[1] + EYE, at[2]], view_width: 2.5, near: 1, far: 11 } });
export const ABOVE_SIZE: Size = [256, 192];
export const ABOVE_WIDTH = 8;
export const above = (target: V3): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [target[0], target[1] + 50, target[2]], target, view_width: ABOVE_WIDTH, near: 1, far: 200 } });
export const abovePx = (target: V3, p: V3): [number, number] => {
  const scale = ABOVE_SIZE[0] / ABOVE_WIDTH;
  return [Math.floor(ABOVE_SIZE[0] / 2 + (p[0] - target[0]) * scale), Math.floor(ABOVE_SIZE[1] / 2 + (p[2] - target[2]) * scale)];
};
export const STREET_SIZE: Size = [480, 270];
export const street = (x = 0): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position: [x, 6, -14], target: [x, 1, 30], fov: 40, near: 0.5, far: 2000 } });
export const HD: Size = [1920, 1080];
export const overview = (): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position: [-18, 12, -20], target: [6, 1, 40], fov: 45, near: 0.5, far: 2000 } });

export const markAt = (h: Herd): V3 => posOf(h, MARK);
export const NEIGHBOUR = MARK + 1;

export function sequenceItemDoc(id: string, name: GaitName, at: V3, shown: boolean): JsonObject {
  return sessionDoc(id, CLOSE_SIZE, {
    cam: closeUp(at),
    sky: DARK_SKY,
    [`${name}_paint`]: paint(GAITS[name].color),
    ...(shown ? { [name]: { kind: 'mesh.sequence@1', params: sequenceParams(name), material: `${name}_paint`, at: { pos: [...at] } } } : {}),
  });
}
