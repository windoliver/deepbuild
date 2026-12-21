import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export interface Pose { pos: number[]; rot: number[] }

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #436 acceptance tests.' };

export function keepInStore(store: string, bytes: Buffer): string {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}
export const meshAsset = (sha: string): JsonObject => ({ sha256: sha, kind: 'mesh', license: LICENSE });
export const imageAsset = (sha: string): JsonObject => ({ sha256: sha, kind: 'image', license: LICENSE });

export const CLOTH = 'cloth';
export const CLOTH_CLIP = 'flutter';
export const CLOTH_FRAMES = 120;
export const CLOTH_RATE = 30;
const ACROSS = 12;
const DOWN = 8;
const WIDTH = 1.2;
const DROP = 0.8;
const SWING = 0.14;

function clothFrame(frame: number): V3[] {
  const time = frame / CLOTH_RATE;
  const out: V3[] = [];
  for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= ACROSS; i++) {
    const reach = i / ACROSS;
    const fall = (j / DOWN) * DROP;
    const wave = Math.sin(2 * Math.PI * (1.5 * reach - 2.5 * time) + 0.6 * fall);
    out.push([Math.fround(reach * WIDTH * (1 - 0.02 * wave)), Math.fround(1.6 - fall - 0.06 * reach * Math.sin(Math.PI * time)), Math.fround(SWING * reach * wave)]);
  }
  return out;
}
export const clothBake = (): V3[][] => Array.from({ length: CLOTH_FRAMES }, (_, frame) => clothFrame(frame));

export function clothAt(bake: V3[][], frame: number): V3[] {
  const before = Math.min(Math.floor(frame + 1e-9), bake.length - 1);
  const mix = frame - before;
  const after = bake[Math.min(before + 1, bake.length - 1)]!;
  return mix < 1e-9 ? bake[before]! : bake[before]!.map((p, v) => [0, 1, 2].map((k) => p[k]! + (after[v]![k]! - p[k]!) * mix) as V3);
}

function glbOf(indices: number[], frames: V3[][], names: (k: number) => string, extras: JsonObject): Buffer {
  const chunks = [Buffer.from(new Uint32Array(indices).buffer), ...frames.map((frame) => Buffer.from(new Float32Array(frame.flat()).buffer))];
  let offset = 0;
  const bufferViews = chunks.map((bytes, k) => {
    const view = { buffer: 0, byteOffset: offset, byteLength: bytes.length, target: k === 0 ? 34963 : 34962 };
    offset += bytes.length;
    return view;
  });
  const bounds = (frame: V3[], pick: (...n: number[]) => number): number[] => [0, 1, 2].map((k) => Math.fround(pick(...frame.map((p) => p[k]!))));
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: frames.map((_, f) => f) }],
    nodes: frames.map((_, f) => ({ name: names(f), mesh: f })),
    meshes: frames.map((_, f) => ({ primitives: [{ attributes: { POSITION: f + 1 }, indices: 0, mode: 4 }] })),
    accessors: [
      { bufferView: 0, componentType: 5125, count: indices.length, type: 'SCALAR' },
      ...frames.map((frame, f) => ({ bufferView: f + 1, componentType: 5126, count: frame.length, type: 'VEC3', min: bounds(frame, Math.min), max: bounds(frame, Math.max) })),
    ],
    bufferViews, buffers: [{ byteLength: offset }], ...extras,
  };
  const text = Buffer.from(JSON.stringify(json), 'utf8');
  const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const chunk = (bytes: Buffer, type: number): Buffer => { const head = Buffer.alloc(8); head.writeUInt32LE(bytes.length, 0); head.writeUInt32LE(type, 4); return Buffer.concat([head, bytes]); };
  const body = Buffer.concat([chunk(padded, 0x4e4f534a), chunk(Buffer.concat(chunks), 0x004e4942)]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}

export function sequenceGlb(bake: V3[][]): Buffer {
  const indices: number[] = [];
  const row = ACROSS + 1;
  for (let j = 0; j < DOWN; j++) for (let i = 0; i < ACROSS; i++) {
    const at = j * row + i;
    indices.push(at, at + row, at + row + 1, at, at + row + 1, at + 1);
  }
  return glbOf(indices, bake, (f) => `frame_${String(f).padStart(4, '0')}`, { extras: { sequence: { frame_rate: CLOTH_RATE, start: 0, frames: bake.length } } });
}

const camera = (position: V3, target: V3): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 45 } });

export function sceneOf(id: string, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  const withIds: JsonObject = {};
  let k = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(k++).padStart(4, '0')}`, ...item };
  return {
    id, format: 1, profile: 'scene', title: id, description: `${id}: a #436 acceptance fixture.`, size: [640, 360], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, ...extra, items: withIds,
  };
}

export const clothDocument = (sha: string): JsonObject => sceneOf('cloth-436', {
  cam: camera([0.6, 1.4, 3], [0.6, 1.2, 0]),
  linen: { kind: 'material@1', params: { base_color: [0.7, 0.68, 0.6, 1], roughness: 0.9 } },
  [CLOTH]: { kind: 'mesh.sequence@1', params: { asset: sha, interpolate: 'linear' }, material: 'linen' },
}, { transport: { span: '4s', frame_rate: [CLOTH_RATE, 1] }, assets: { cloth_bake: meshAsset(sha) } });

export const WORLD = 'lab';
export const DEBRIS_CLIP = 'burst';
export const DEBRIS_RATE = 60;
export const DEBRIS_FRAMES = 120;
export const STEPS_A_FRAME = 2;
const SHARDS = 8;
const BLOCK: V3 = [0.5, 0.5, 0.1];
const BLOCK_AT: V3 = [0, 0.5, 0];

export interface Shard { id: string; hull: V3[] }
export interface Fractured { pieces: Buffer; shards: Shard[] }

function blockGlb(): Buffer {
  const [x, y, z] = BLOCK;
  const corners: V3[] = [[-x, 0, -z], [x, 0, -z], [x, 2 * y, -z], [-x, 2 * y, -z], [-x, 0, z], [x, 0, z], [x, 2 * y, z], [-x, 2 * y, z]];
  return glbOf([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5], [corners], () => 'block', {});
}

export function fracturedBlock(): Fractured {
  const tool = join(REPO, 'packages', 'jobs', 'asset-tools', 'mesh', 'run-fracture.mjs');
  const params = { method: 'voronoi', sites: SHARDS, seed: 436, hulls: { max_points: 32 } };
  const ran = spawnSync(process.execPath, [tool], { cwd: REPO, input: JSON.stringify({ params, inputs: { mesh: blockGlb().toString('base64') } }), encoding: 'utf8', maxBuffer: 1 << 28 });
  if (ran.status !== 0) throw Error(`the fracture job's tool exits ${String(ran.status)}: ${(ran.stderr ?? '').slice(-1500)}`);
  const answer = JSON.parse(ran.stdout) as { refused?: unknown; outputs: Record<string, string> };
  if (answer.refused !== undefined) throw Error(`the fracture job refuses the block: ${JSON.stringify(answer.refused)}`);
  const listed = JSON.parse(Buffer.from(answer.outputs['fracture']!, 'base64').toString('utf8')) as { pieces: { name: string; hull: V3[] }[] };
  return { pieces: Buffer.from(answer.outputs['pieces']!, 'base64'), shards: listed.pieces.map((p) => ({ id: p.name, hull: p.hull })) };
}

const box = (half: V3): JsonObject => ({ kind: 'box', half });
export function debrisDocument(made: Fractured, sha: string): JsonObject {
  const dynamic = (shape: string, more: JsonObject): JsonObject => ({ kind: 'dynamic', shapes: [{ shape, contact_material: 'stone' }], ...more });
  const items: Record<string, JsonObject> = {
    cam: camera([2, 1.5, 4], [0, 0.6, 0]),
    stone: { kind: 'material@1', params: { base_color: [0.5, 0.48, 0.45, 1], roughness: 0.8 } },
  };
  const shapes: JsonObject = { floor: box([6, 0.25, 6]), ball: { kind: 'sphere', radius: 0.15 } };
  const bodies: JsonObject = {
    ground: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'stone' }], pose: { pos: [0, -0.25, 0] } },
    ball: dynamic('ball', { pose: { pos: [0.05, 1.1, -0.9] }, velocity: { linear: [0, 0, 6] }, mass: 20, sleep: false }),
  };
  const outputs: JsonObject = {};
  made.shards.forEach(({ id, hull }, node) => {
    items[id] = { kind: 'mesh.asset@1', params: { sha256: sha, node }, material: 'stone', at: { pos: BLOCK_AT } };
    shapes[id] = { kind: 'convex', points: hull };
    bodies[id] = dynamic(id, { pose: { pos: BLOCK_AT }, sleep: false });
    outputs[id] = { from: id, read: 'pose', to: `items/${id}/at` };
  });
  return sceneOf('debris-436', items, {
    transport: { span: '2s', frame_rate: [DEBRIS_RATE, 1] }, assets: { shards: meshAsset(sha) },
    worlds: {
      [WORLD]: {
        kind: 'physics.world@1', dimensions: 3, step_rate: DEBRIS_RATE * STEPS_A_FRAME, substeps: 4, gravity: [0, -9.81, 0], seed: 436, mode: 'dynamic',
        capacity: { bodies: 16, shapes: 16, joints: 0, contacts: 512, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' }, checkpoint: { every: 60 },
        contact_materials: { stone: { friction: 0.6, restitution: 0.1, density: 2000 } }, shapes, bodies, outputs,
      },
    },
  });
}
