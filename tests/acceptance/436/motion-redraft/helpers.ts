import { existsSync, readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { brief, isObject, putEvidence, run, sha256, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { accessorRows, animationsOf, nodesOf, readGlb, transformPoint, worldAt, type Glb, type M4, type V3 } from '../../434/motion/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  9: 'AC9 #436.8637c528',
  14: 'AC14 #436.f092a58c',
} as const;
export const TIMEOUT = 3_600_000;
export const FLICKS = 705_600_000;
export const PROFILE_REGISTRY = 'profile.engine@1';
export const PLAIN_PROFILE = 'gltf';
export type Planted = 'sequence_drops_odd_frames';

export const DOC = '01JB0436MR0000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];
export const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [3, 2.5, 5], target: [0, 0.8, 0], fov: 45 } };
export const CC0: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the #436 acceptance suite' };

export function sceneOf(id: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  Object.entries({ cam: CAMERA, ...items }).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, ...item }; });
  return {
    id, format: 1, profile: 'scene', title: id, description: `${id}: a #436 acceptance fixture.`, size: [640, 360], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, ...extra, items: withIds,
  };
}

export function scenarioOf(evidence: string, document: JsonObject, calls: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...extra,
    calls: [{ call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] }, ...calls],
  };
}
export const exportCall = (out: string, gltf: JsonObject): JsonObject =>
  ({ call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf });
export const registriesCall: JsonObject = { call: 'registries' };

export function presentedThen(bin: string, scenario: JsonObject): JsonObject[] {
  const replies = run(bin, scenario);
  const errors = (Array.isArray(replies[0]!['issues']) ? replies[0]!['issues'] : []).filter(isObject).filter((i) => i['severity'] === 'error');
  expect([replies[0]!['outcome'], errors], `the document is presented with no error: ${brief(replies[0], 3000)}`).toEqual(['presented', []]);
  return replies.slice(1);
}

export function exportedFile(reply: JsonObject, file: string, what: string): Glb {
  expect(reply['outcome'], `${what} is exported: ${brief(reply, 3000)}`).toBe('exported');
  expect(existsSync(file), `${what}: the export wrote ${file}`).toBe(true);
  return readGlb(readFileSync(file));
}

export function shippedProfiles(registries: JsonObject): JsonObject[] {
  const listed = (Array.isArray(registries['registries']) ? registries['registries'] : []).filter(isObject);
  const found = listed.find((r) => r['kind'] === 'registry' && r['name'] === PROFILE_REGISTRY);
  if (!found) return [];
  return (Array.isArray(found['entries']) ? found['entries'] : []).filter(isObject);
}

export const nodesNamedBy = (g: Glb, item: string): number[] =>
  nodesOf(g).flatMap((n, i) => (n['name'] === item || String(n['name'] ?? '').startsWith(`${item}#`) ? [i] : []));
export const animationMoving = (g: Glb, node: number, path: string): JsonObject | undefined =>
  animationsOf(g).find((a) => (Array.isArray(a['channels']) ? a['channels'] : []).filter(isObject).some((c) => isObject(c['target']) && c['target']['node'] === node && c['target']['path'] === path));

function rowsWithSparse(g: Glb, index: number): number[][] {
  const rows = accessorRows(g, index);
  const accessor = (g.json['accessors'] as JsonObject[])[index]!;
  const sparse = accessor['sparse'];
  if (!isObject(sparse)) return rows;
  const read = (part: JsonObject, of: JsonObject): number[][] => accessorRows({ json: { accessors: [{ ...part, ...of, count: sparse['count']! }], bufferViews: g.json['bufferViews']! }, bin: g.bin }, 0);
  const values = read(sparse['values'] as JsonObject, { type: accessor['type']!, componentType: accessor['componentType']!, normalized: accessor['normalized'] === true });
  read(sparse['indices'] as JsonObject, { type: 'SCALAR' }).forEach((r, k) => { rows[r[0]!] = values[k]!; });
  return rows;
}

export interface MeshPrimitive { positions: V3[]; targets: V3[][] }
export function primitivesOf(g: Glb, node: number): MeshPrimitive[] {
  const n = nodesOf(g)[node]!;
  if (n['mesh'] === undefined) return [];
  const mesh = (g.json['meshes'] as JsonObject[])[Number(n['mesh'])]!;
  return (mesh['primitives'] as JsonObject[]).map((p) => {
    const attributes = p['attributes'] as JsonObject;
    const targets = Array.isArray(p['targets']) ? p['targets'].filter(isObject) : [];
    return {
      positions: rowsWithSparse(g, Number(attributes['POSITION'])) as V3[],
      targets: targets.map((t) => (t['POSITION'] === undefined ? [] : (rowsWithSparse(g, Number(t['POSITION'])) as V3[]))),
    };
  });
}

export function weightsAt(g: Glb, node: number, animation: JsonObject, count: number, tau: number): number[] {
  const samplers = (animation['samplers'] as JsonObject[]);
  const channel = (animation['channels'] as JsonObject[]).find((c) => isObject(c['target']) && c['target']['node'] === node && c['target']['path'] === 'weights')!;
  const s = samplers[Number(channel['sampler'])]!;
  const input = rowsWithSparse(g, Number(s['input'])).map((r) => r[0]!);
  const flat = rowsWithSparse(g, Number(s['output'])).map((r) => r[0]!);
  const at = (k: number): number[] => flat.slice(k * count, (k + 1) * count);
  if (tau <= input[0]!) return at(0);
  if (tau >= input[input.length - 1]!) return at(input.length - 1);
  let i = 0;
  while (i + 1 < input.length && input[i + 1]! <= tau) i++;
  if (String(s['interpolation'] ?? 'LINEAR') === 'STEP') return at(i);
  const u = (tau - input[i]!) / (input[i + 1]! - input[i]!);
  const [a, b] = [at(i), at(i + 1)];
  return a.map((v, k) => v + (b[k]! - v) * u);
}

export function morphedWorldVertices(g: Glb, node: number, animation: JsonObject | undefined, tau: number): V3[] {
  const world: M4 = worldAt(g, node, animation, tau);
  const nodeWeights = (nodesOf(g)[node]!['weights'] as number[] | undefined);
  return primitivesOf(g, node).flatMap((p) => {
    const weights = animation && animationMoving(g, node, 'weights') === animation ? weightsAt(g, node, animation, p.targets.length, tau) : (nodeWeights ?? p.targets.map(() => 0));
    return p.positions.map((base, v) => {
      const local = [0, 1, 2].map((k) => base[k]! + p.targets.reduce((sum, t, j) => sum + (weights[j] ?? 0) * (t[v]?.[k] ?? 0), 0));
      return transformPoint(world, local);
    });
  });
}

export const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
export function farthestApart(from: readonly V3[], to: readonly V3[]): { gap: number; at: V3 | null } {
  let worst = { gap: 0, at: null as V3 | null };
  for (const p of from) {
    let near = Infinity;
    for (const q of to) near = Math.min(near, distance(p, q));
    if (near > worst.gap) worst = { gap: near, at: p };
  }
  return worst;
}

export function jsonGltf(positions: readonly V3[], triangles: readonly [number, number, number][]): Buffer {
  const pos = Buffer.alloc(positions.length * 12);
  const idx = Buffer.alloc(triangles.length * 12);
  positions.forEach((p, i) => p.forEach((v, k) => pos.writeFloatLE(v, i * 12 + k * 4)));
  triangles.forEach((t, i) => t.forEach((v, k) => idx.writeUInt32LE(v, i * 12 + k * 4)));
  const lo = [0, 1, 2].map((k) => Math.min(...positions.map((p) => Math.fround(p[k]!))));
  const hi = [0, 1, 2].map((k) => Math.max(...positions.map((p) => Math.fround(p[k]!))));
  return Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5125, count: triangles.length * 3, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length }],
    buffers: [{ byteLength: pos.length + idx.length, uri: `data:application/octet-stream;base64,${Buffer.concat([pos, idx]).toString('base64')}` }],
  }));
}

export const CLOTH = { cells: 16, spacing: 0.05, frames: 120, rate: 24, amplitude: 0.1, hz: 1.5, top: 1 } as const;
export function clothFrame(f: number): V3[] {
  const width = CLOTH.cells * CLOTH.spacing;
  const t = f / CLOTH.rate;
  const out: V3[] = [];
  for (let j = 0; j <= CLOTH.cells; j++) for (let i = 0; i <= CLOTH.cells; i++) {
    const x = i * CLOTH.spacing;
    const z = CLOTH.amplitude * (x / width) * Math.sin(2 * Math.PI * CLOTH.hz * t - (2 * Math.PI * x) / width);
    out.push([x, CLOTH.top - j * CLOTH.spacing, z]);
  }
  return out;
}
export function clothTriangles(): [number, number, number][] {
  const row = CLOTH.cells + 1;
  const out: [number, number, number][] = [];
  for (let j = 0; j < CLOTH.cells; j++) for (let i = 0; i < CLOTH.cells; i++) {
    const a = j * row + i;
    out.push([a, a + row, a + 1], [a + 1, a + row, a + row + 1]);
  }
  return out;
}
export function clothDocument(store: string): JsonObject {
  const triangles = clothTriangles();
  const frames = Array.from({ length: CLOTH.frames }, (_, f) => putEvidence(store, jsonGltf(clothFrame(f), triangles)));
  return sceneOf('cloth-436', {
    canvas: { kind: 'material@1', params: { base_color: [0.7, 0.2, 0.2, 1], roughness: 0.9 } },
    cloth: { kind: 'mesh.sequence@1', params: { frames, frame_rate: CLOTH.rate, start: '0s', interpolate: 'linear' }, material: 'canvas' },
  });
}
export const CLOTH_SAMPLED_FRAMES = Array.from({ length: 20 }, (_, k) => 6 * k + 3);

export const DEBRIS_RATE = 60;
export const DEBRIS_STEP_RATE = 120;
export const DEBRIS_STEPS = 240;
export const DEBRIS_SAMPLED_FRAMES = Array.from({ length: 20 }, (_, k) => 6 * k + 3);
export interface Piece { id: string; half: V3; pos: V3; linear: V3; angular: V3 }
export const PIECES: Piece[] = [
  { id: 'chunk0', half: [0.12, 0.07, 0.09], pos: [-0.3, 1.2, 0.1], linear: [0.8, 1.5, 0.2], angular: [3, -2, 5] },
  { id: 'chunk1', half: [0.08, 0.1, 0.06], pos: [0.2, 1.4, -0.2], linear: [-0.6, 2, 0.4], angular: [-4, 6, 1] },
  { id: 'chunk2', half: [0.1, 0.05, 0.12], pos: [0.05, 1.6, 0.3], linear: [0.3, 1, -0.7], angular: [2, 3, -6] },
  { id: 'chunk3', half: [0.06, 0.06, 0.06], pos: [-0.1, 1.0, -0.35], linear: [-0.9, 2.5, -0.1], angular: [7, 1, 2] },
];
export function debrisWorld(): JsonObject {
  const shapes: JsonObject = { ground: { kind: 'box', half: [5, 0.1, 5] } };
  const bodies: JsonObject = { ground: { kind: 'static', shapes: [{ shape: 'ground', contact_material: 'stone' }], pose: { pos: [0, -0.1, 0] } } };
  const outputs: JsonObject = {};
  for (const p of PIECES) {
    shapes[p.id] = { kind: 'box', half: [...p.half] };
    bodies[p.id] = { kind: 'dynamic', shapes: [{ shape: p.id, contact_material: 'stone' }], pose: { pos: [...p.pos] }, velocity: { linear: [...p.linear], angular: [...p.angular] } };
    outputs[p.id] = { from: p.id, read: 'pose', to: `items/${p.id}/at` };
  }
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: DEBRIS_STEP_RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 436, mode: 'dynamic',
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 64, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { stone: { friction: 0.6, restitution: 0.2, density: 2400 } },
    shapes, bodies, outputs,
  };
}
export function debrisDocument(): JsonObject {
  const items: Record<string, JsonObject> = { stone: { kind: 'material@1', params: { base_color: [0.5, 0.5, 0.48, 1], roughness: 0.9 } } };
  for (const p of PIECES) items[p.id] = { kind: 'mark.box@1', params: { size: p.half.map((h) => 2 * h) }, at: { pos: [...p.pos] }, material: 'stone' };
  return sceneOf('debris-436', items, { transport: { span: '2s', frame_rate: [DEBRIS_RATE, 1] }, worlds: { rubble: debrisWorld() } });
}

export function poseCorners(half: V3, pos: readonly number[], rot: readonly number[]): V3[] {
  const [x, y, z, w] = rot as [number, number, number, number];
  const turn = (v: V3): V3 => [
    (1 - 2 * (y * y + z * z)) * v[0] + 2 * (x * y - z * w) * v[1] + 2 * (x * z + y * w) * v[2],
    2 * (x * y + z * w) * v[0] + (1 - 2 * (x * x + z * z)) * v[1] + 2 * (y * z - x * w) * v[2],
    2 * (x * z - y * w) * v[0] + 2 * (y * z + x * w) * v[1] + (1 - 2 * (x * x + y * y)) * v[2],
  ];
  const out: V3[] = [];
  for (let k = 0; k < 8; k++) {
    const t = turn([k & 1 ? half[0] : -half[0], k & 2 ? half[1] : -half[1], k & 4 ? half[2] : -half[2]]);
    out.push([pos[0]! + t[0], pos[1]! + t[1], pos[2]! + t[2]]);
  }
  return out;
}

export function intoBody(pos: readonly number[], rot: readonly number[], v: V3): V3 {
  const [x, y, z, w] = rot as [number, number, number, number];
  const d: V3 = [v[0] - pos[0]!, v[1] - pos[1]!, v[2] - pos[2]!];
  return [
    (1 - 2 * (y * y + z * z)) * d[0] + 2 * (x * y + z * w) * d[1] + 2 * (x * z - y * w) * d[2],
    2 * (x * y - z * w) * d[0] + (1 - 2 * (x * x + z * z)) * d[1] + 2 * (y * z + x * w) * d[2],
    2 * (x * z + y * w) * d[0] + 2 * (y * z - x * w) * d[1] + (1 - 2 * (x * x + y * y)) * d[2],
  ];
}

export const meshNodesNamedBy = (g: Glb, item: string): number[] => nodesNamedBy(g, item).filter((n) => nodesOf(g)[n]!['mesh'] !== undefined);

export interface Issue { code: string; ids: string[]; raw: JsonObject }
export const issuesOf = (reply: JsonObject): Issue[] =>
  (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject).map((i) => ({ code: String(i['code']), ids: Array.isArray(i['ids']) ? i['ids'].map(String) : [], raw: i }));

export { brief, isObject, putEvidence, run, sha256, type Glb, type JsonObject, type JsonValue, type V3 };
