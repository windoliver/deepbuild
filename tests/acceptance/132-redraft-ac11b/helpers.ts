import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, arr, isObject, obj, show, world, type JsonObject, type JsonValue } from '../522/helpers.ts';

export const CRITERION = '#132.fd5ffd1b';

export const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

export type V3 = [number, number, number];

export const WALL_HALF: V3 = [1.5, 1, 0.1];
export const WALL_PIECES = 300;
export const FRACTURE_PARAMS: JsonObject = { method: 'voronoi', sites: WALL_PIECES, seed: 132, hulls: { max_points: 32 } };
export const BRICK_COLOR = [0.7, 0.3, 0.2, 1];

const pad4 = (n: number): number => (n + 3) & ~3;

export function wallGlb(half: V3): Buffer {
  const [x, y, z] = half;
  const positions = new Float32Array([-x, 0, -z, x, 0, -z, x, 2 * y, -z, -x, 2 * y, -z, -x, 0, z, x, 0, z, x, 2 * y, z, -x, 2 * y, z]);
  const indices = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5]);
  const pb = Buffer.from(positions.buffer);
  const ib = Buffer.from(indices.buffer);
  const json = {
    asset: { version: '2.0', generator: 'deepbuild acceptance 132' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'wall', mesh: 0 }],
    materials: [{ name: 'brick', pbrMetallicRoughness: { baseColorFactor: BRICK_COLOR, metallicFactor: 0, roughnessFactor: 0.8 } }],
    meshes: [{ name: 'wall', primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min: [-x, 0, -z], max: [x, 2 * y, z] },
      { bufferView: 1, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pb.length, target: 34962 }, { buffer: 0, byteOffset: pb.length, byteLength: ib.length, target: 34963 }],
    buffers: [{ byteLength: pb.length + ib.length }],
  };
  let text = Buffer.from(JSON.stringify(json), 'utf8');
  text = Buffer.concat([text, Buffer.alloc(pad4(text.length) - text.length, 0x20)]);
  const bin = Buffer.concat([pb, ib]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (len: number, type: number): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([head, chunk(text.length, 0x4e4f534a), text, chunk(bin.length, 0x004e4942), bin]);
}

export function putInStore(store: string, bytes: Uint8Array): { sha: string; path: string } {
  const sha = sha256(bytes);
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  const path = join(store, sha.slice(0, 2), sha.slice(2));
  writeFileSync(path, bytes);
  return { sha, path };
}

export interface FractureAsset { id: string; pieces: number; source: { sha: string; path: string } }

export function fractureIntoStore(store: string, mesh: Buffer, params: JsonObject): FractureAsset {
  const tool = join(REPO, 'packages', 'jobs', 'asset-tools', 'mesh', 'run-fracture.mjs');
  const run = spawnSync(process.execPath, [tool], { cwd: REPO, input: JSON.stringify({ params, inputs: { mesh: mesh.toString('base64') } }), encoding: 'utf8', maxBuffer: 1 << 30 });
  expect(run.status, `the fracture job runs: stderr ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = obj(JSON.parse(run.stdout) as JsonValue, 'the fracture job\'s answer');
  expect(answer['refused'], `the fracture job doesn't refuse the wall: ${show(answer['refused'])}`).toBeUndefined();
  const outputs = obj(answer['outputs'], 'the fracture job\'s outputs');
  const bytesOf = (name: string): Buffer => Buffer.from(String(outputs[name]), 'base64');
  const fracture = bytesOf('fracture');
  const asset = obj(JSON.parse(fracture.toString('utf8')) as JsonValue, 'the fracture JSON');
  putInStore(store, bytesOf('pieces'));
  const source = putInStore(store, bytesOf('source'));
  const id = putInStore(store, fracture).sha;
  return { id, pieces: arr(asset['pieces'], 'the fracture\'s pieces').length, source };
}

export const STEP_RATE = 120;
export const FPS = 120;
export const STEPS = 120;
export const SPAN = '1s';
export const SIZE: [number, number] = [320, 180];
export const BALL_AT: V3 = [0, 1, -1.5];
export const BALL_VELOCITY: V3 = [0, 0, 8];

export function wallWorld(asset: string): JsonObject {
  return world({
    seed: 132,
    step_rate: STEP_RATE,
    gravity: [0, 0, 0],
    capacity: { bodies: 1024, shapes: 1024, joints: 0, contacts: 16384, particles: 0 },
    contact_materials: { brick: { friction: 0.6, restitution: 0, density: 500 }, steel: { friction: 0.4, restitution: 0, density: 7800 } },
    shapes: { ball: { kind: 'sphere', radius: 0.25 } },
    bodies: { ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'steel' }], pose: { pos: BALL_AT }, velocity: { linear: BALL_VELOCITY }, mass: 40, ccd: true, sleep: false } },
    breakables: { wall: { pieces: asset, load: 'contact', at: { pos: [0, 0, 0] }, contact_material: 'brick', strength: { per_level: [50] }, max_active: WALL_PIECES } },
  });
}

const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 1, 5], target: [0, 1, 0], fov: 50, near: 0.1, far: 100 } };
const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, shadow: false }, at: { rot: [-35, 30, 0] } };

export function sceneOf(title: string, items: Record<string, JsonObject>, worlds: JsonObject): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries({ cam: CAMERA, sun: SUN, ...items })) withIds[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #132 acceptance fixture.`, size: SIZE, camera: 'cam',
    transport: { span: SPAN, frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1' } }, ...(Object.keys(worlds).length ? { worlds } : {}),
    items: withIds,
  };
}

export const wallScene = (asset: string): JsonObject => sceneOf('Breaking wall', {}, { lab: wallWorld(asset) });

export const sourceAloneScene = (source: string): JsonObject =>
  sceneOf('Source mesh alone', { wall: { kind: 'mesh.asset@1', params: { sha256: source, node: 0 }, at: { pos: [0, 0, 0] } } }, {});

export function firstBreakStep(reply: JsonObject, what: string): number | null {
  expect(reply['ok'], `${what} is baked: ${show(reply)}`).toBe(true);
  const steps = arr(reply['occurrences'], `${what}: occurrences`)
    .filter((r) => isObject(r) && r['kind'] === 'break')
    .map((r) => (r as JsonObject)['step'] as number);
  return steps.length ? Math.min(...steps) : null;
}

export interface Shown { frame: number; pixelHash: string; breakable: JsonValue | undefined }

export function framesOf(reply: JsonObject, from: number, count: number, what: string): Shown[] {
  expect(reply['code'], `${what} is drawn, not refused: ${JSON.stringify(reply).slice(0, 1500)}`).toBeUndefined();
  const frames = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  expect(frames.map((f) => f['frame']), `${what}: frames ${from} to ${from + count - 1}`).toEqual(Array.from({ length: count }, (_, k) => from + k));
  return frames.map((f) => {
    const h = f['pixel_hash'];
    expect(typeof h === 'string' && h.length > 0, `${what}: frame ${String(f['frame'])} has its pixel_hash, got ${show(h)}`).toBe(true);
    const b = f['breakables'];
    return { frame: f['frame'] as number, pixelHash: h as string, breakable: isObject(b) ? b['lab.wall'] : undefined };
  });
}
