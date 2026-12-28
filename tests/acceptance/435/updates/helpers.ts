import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DOC, GREY_SKY, SUN, assetEntry, camera, decodePng, isObject, meanRgb, payload, runShow, scenario, sha256, shown, sub,
  type Image, type JsonObject, type JsonValue, type Scene, type V3,
} from '../../1729/helpers.ts';

export { DOC, renderBackCall, requireMetal, seed, shown, showCall, sub, useBins, useDir, none, type JsonObject } from '../../1729/helpers.ts';

export const AC = {
  19: 'AC19 #435.0b3df1fe',
  20: 'AC20 #435.c09de723',
  21: 'AC21 #435.790ba974',
  22: 'AC22 #435.ee47f121',
  23: 'AC23 #435.1b5400e5',
} as const;

export type Planted = 'ids_in_file_order' | 'override_dropped_silently' | 'override_repointed' | 'unnamed_by_index' | 'rekeys_every_import';

interface Mesh { positions: number[]; normals: number[]; indices: number[] }
interface Node { name?: string; mesh: Mesh; at: V3 }

function box(size: V3): Mesh {
  const h = size.map((s) => s / 2) as V3;
  const faces: [V3, V3, V3][] = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  ];
  const mesh: Mesh = { positions: [], normals: [], indices: [] };
  for (const [n, u, v] of faces) {
    const base = mesh.positions.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      for (let k = 0; k < 3; k++) mesh.positions.push((n[k]! + a * u[k]! + b * v[k]!) * h[k]!);
      mesh.normals.push(...n);
    }
    mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return mesh;
}

function sphere(radius: number): Mesh {
  const mesh: Mesh = { positions: [], normals: [], indices: [] };
  const rings = 12; const segments = 16;
  for (let r = 0; r <= rings; r++) for (let s = 0; s <= segments; s++) {
    const theta = (Math.PI * r) / rings; const phi = (2 * Math.PI * s) / segments;
    const n: V3 = [Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi)];
    mesh.normals.push(...n);
    mesh.positions.push(...n.map((c) => c * radius));
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < segments; s++) {
    const a = r * (segments + 1) + s; const b = a + segments + 1;
    mesh.indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return mesh;
}

function cone(radius: number, height: number): Mesh {
  const mesh: Mesh = { positions: [], normals: [], indices: [] };
  const segments = 16; const slope = radius / height; const len = Math.hypot(1, slope);
  for (let s = 0; s < segments; s++) {
    const phi = (2 * Math.PI * s) / segments; const next = (2 * Math.PI * (s + 1)) / segments; const mid = (phi + next) / 2;
    const base = mesh.positions.length / 3;
    mesh.positions.push(0, height / 2, 0, radius * Math.sin(phi), -height / 2, radius * Math.cos(phi), radius * Math.sin(next), -height / 2, radius * Math.cos(next));
    for (const a of [mid, phi, next]) mesh.normals.push(Math.sin(a) / len, slope / len, Math.cos(a) / len);
    mesh.indices.push(base, base + 1, base + 2);
    const floor = mesh.positions.length / 3;
    mesh.positions.push(0, -height / 2, 0, radius * Math.sin(next), -height / 2, radius * Math.cos(next), radius * Math.sin(phi), -height / 2, radius * Math.cos(phi));
    for (let k = 0; k < 3; k++) mesh.normals.push(0, -1, 0);
    mesh.indices.push(floor, floor + 1, floor + 2);
  }
  return mesh;
}

function padded(bytes: Buffer, fill: number): Buffer {
  const pad = (4 - (bytes.length % 4)) % 4;
  return pad ? Buffer.concat([bytes, Buffer.alloc(pad, fill)]) : bytes;
}

function glb(nodes: Node[], sceneOrder: number[]): Buffer {
  const chunks: Buffer[] = []; const views: JsonObject[] = []; const accessors: JsonObject[] = []; const meshes: JsonObject[] = [];
  let offset = 0;
  const view = (bytes: Buffer, target: number): number => {
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    chunks.push(padded(bytes, 0));
    offset += padded(bytes, 0).length;
    return views.length - 1;
  };
  for (const { mesh } of nodes) {
    const positions = Buffer.from(new Float32Array(mesh.positions).buffer);
    const normals = Buffer.from(new Float32Array(mesh.normals).buffer);
    const indices = Buffer.from(new Uint16Array(mesh.indices).buffer);
    const count = mesh.positions.length / 3;
    const axis = (k: number): number[] => mesh.positions.filter((_, i) => i % 3 === k).map((v) => Math.fround(v));
    const min = [0, 1, 2].map((k) => Math.min(...axis(k))); const max = [0, 1, 2].map((k) => Math.max(...axis(k)));
    accessors.push({ bufferView: view(positions, 34962), componentType: 5126, count, type: 'VEC3', min, max });
    accessors.push({ bufferView: view(normals, 34962), componentType: 5126, count, type: 'VEC3' });
    accessors.push({ bufferView: view(indices, 34963), componentType: 5123, count: mesh.indices.length, type: 'SCALAR' });
    const a = accessors.length;
    meshes.push({ primitives: [{ attributes: { POSITION: a - 3, NORMAL: a - 2 }, indices: a - 1, material: 0, mode: 4 }] });
  }
  const bin = Buffer.concat(chunks);
  const json = {
    asset: { version: '2.0', generator: 'deepbuild acceptance #435' },
    scene: 0,
    scenes: [{ nodes: sceneOrder }],
    nodes: nodes.map((n, i) => ({ ...(n.name === undefined ? {} : { name: n.name }), mesh: i, translation: n.at })),
    meshes,
    materials: [{ name: 'clay', pbrMetallicRoughness: { baseColorFactor: [0.5, 0.5, 0.5, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: bin.length }],
  };
  const text = padded(Buffer.from(JSON.stringify(json)), 0x20);
  const chunk = (type: number, body: Buffer): Buffer => {
    const head = Buffer.alloc(8); head.writeUInt32LE(body.length, 0); head.writeUInt32LE(type, 4);
    return Buffer.concat([head, body]);
  };
  const body = Buffer.concat([chunk(0x4e4f534a, text), chunk(0x004e4942, bin)]);
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([header, body]);
}

export const GATE_AT: Record<'frame' | 'handle' | 'panel' | 'latch' | 'hinge', V3> = { frame: [-1.5, 0, 0], handle: [1.5, 0.9, 0], panel: [0, 0, 0], latch: [1.5, -0.9, 0], hinge: [-0.9, 0.9, 0] };
export const PANEL_V2_AT: V3 = [0.1, 0, 0];
const GATE_MESH = { frame: box([0.2, 2, 0.2]), handle: box([0.3, 0.3, 0.3]), panel: box([1.2, 1.2, 0.1]), latch: box([0.25, 0.25, 0.25]), hinge: box([0.2, 0.4, 0.2]) };
const gateNode = (name: keyof typeof GATE_MESH, at: V3 = GATE_AT[name]): Node => ({ name, mesh: GATE_MESH[name], at });

export const GATE_V1_NODES = ['frame', 'handle', 'panel', 'latch'] as const;
export const GATE_V2_NODES = ['frame', 'hinge', 'panel', 'latch'] as const;
export const gateV1 = (): Buffer => glb(GATE_V1_NODES.map((n) => gateNode(n)), [0, 1, 2, 3]);
export const gateV2 = (): Buffer => glb([gateNode('frame'), gateNode('hinge'), gateNode('panel', PANEL_V2_AT), gateNode('latch')], [0, 2, 3, 1]);

export const SHAPES_AT: Record<'cube' | 'sphere' | 'cone', V3> = { cube: [-1.5, 0, 0], sphere: [0, 0, 0], cone: [1.5, 0, 0] };
const SHAPE_MESH = { cube: box([0.8, 0.8, 0.8]), sphere: sphere(0.5), cone: cone(0.5, 1) };
const shapeNode = (shape: keyof typeof SHAPE_MESH): Node => ({ mesh: SHAPE_MESH[shape], at: SHAPES_AT[shape] });
export const SHAPES_V1_NODES = ['cube', 'sphere', 'cone'] as const;
export const SHAPES_V2_NODES = ['sphere', 'cone'] as const;
export const shapesV1 = (): Buffer => glb(SHAPES_V1_NODES.map(shapeNode), [0, 1, 2]);
export const shapesV2 = (): Buffer => glb(SHAPES_V2_NODES.map(shapeNode), [0, 1]);

export const RED = [1, 0, 0, 1];
export const GREEN = [0, 1, 0, 1];

export function documentOf(title: string, item: string, sha: string, overrides?: JsonObject): JsonObject {
  const scene: Scene = {
    title,
    items: {
      cam: camera([0, 0, 6], [0, 0, 0], 40), sky: GREY_SKY, sun: SUN,
      [item]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 }, ...(overrides ? { overrides } : {}) }, at: { pos: [0, 0, 0] } },
    },
    assets: { [item]: assetEntry(sha, 'mesh') },
  };
  return payload(scene);
}

export function shows(bin: string, root: string, store: string, calls: JsonObject[], what: string, planted?: Planted): JsonObject[] {
  const home = sub(root, planted ? `home-${planted}` : 'home');
  const saved = process.env['HOME'];
  process.env['HOME'] = home;
  try {
    return runShow(bin, { ...scenario(store, [DOC(1)], calls), ...(planted ? { planted } : {}) }, what);
  } finally {
    if (saved === undefined) delete process.env['HOME'];
    else process.env['HOME'] = saved;
  }
}

export interface Imported { asset: string; sha256: string; key: JsonValue; decoded: JsonValue; ids: Map<string, string>; compare: JsonObject | null }

export function importOf(reply: JsonObject, asset: string, failures: string[], what: string): Imported | null {
  const list = Array.isArray(reply['imports']) ? reply['imports'] : null;
  const entry = list?.find((e) => isObject(e) && e['asset'] === asset);
  if (!isObject(entry)) {
    failures.push(`${what}: the reply has no imports entry for the asset ${asset}: ${shown(reply)}`);
    return null;
  }
  const ids = new Map<string, string>();
  for (const row of Array.isArray(entry['ids']) ? entry['ids'] : []) if (isObject(row)) ids.set(String(row['path']), String(row['id']));
  return { asset, sha256: String(entry['sha256']), key: entry['key'] ?? null, decoded: entry['decoded'] ?? null, ids, compare: isObject(entry['compare']) ? entry['compare'] : null };
}

export const issuesOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : []);

export function pictureOf(reply: JsonObject, store: string, what: string): Image | string {
  const snaps = Array.isArray(reply['snapshots']) ? reply['snapshots'] : [];
  const first = snaps[0];
  if (reply['outcome'] !== 'presented' || !isObject(first)) return `${what} is not presented with a snapshot: ${shown(reply)}`;
  const sha = String(first['sha256']);
  const path = join(store, sha.slice(0, 2), sha.slice(2));
  if (!/^[0-9a-f]{64}$/.test(sha) || !existsSync(path)) return `${what}'s snapshot ${sha} is not in the evidence store`;
  return decodePng(readFileSync(path));
}

export function snapshotHash(reply: JsonObject): string | null {
  const first = Array.isArray(reply['snapshots']) ? reply['snapshots'][0] : undefined;
  return reply['outcome'] === 'presented' && isObject(first) && typeof first['sha256'] === 'string' ? first['sha256'] : null;
}

export function storeHolds(store: string, sha: string): boolean {
  const path = join(store, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) && sha256(readFileSync(path)) === sha;
}

const FOCAL = 160 / Math.tan((20 * Math.PI) / 180);
export function colourAt(im: Image, at: V3, half: number): [number, number, number] {
  const x = 160 + (FOCAL * at[0]) / (6 - at[2]); const y = 120 - (FOCAL * at[1]) / (6 - at[2]);
  return meanRgb(im, [Math.round(x - half), Math.round(y - half), Math.round(x + half), Math.round(y + half)]);
}
export const isRed = (c: [number, number, number]): boolean => c[0] - Math.max(c[1], c[2]) >= 0.15;
export const isGreen = (c: [number, number, number]): boolean => c[1] - Math.max(c[0], c[2]) >= 0.15;
export const rgb = (c: [number, number, number]): string => `(${c.map((v) => v.toFixed(3)).join(', ')})`;

export function proof(label: string, value: JsonValue): void {
  console.log(`PROOF #435 ${label}: ${JSON.stringify(value)}`);
}
