import { DARK_SKY, camera as sessionCamera, matte, sessionDoc } from '../446/helpers.ts';
import { rng, shaOf, type JsonObject, type Vec3 } from './helpers.ts';

export const CUBE = { size: [1, 1, 1] as Vec3, pos: [0.5, 1.5, 0.5] as Vec3 };
export const CARD = { size: [1, 0, 1] as Vec3, pos: [0, 2, 0] as Vec3 };
export const SUN45: Vec3 = [-90, 0, 45];
export const SUN60: Vec3 = [-90, 0, 30];
export const LAMP: Vec3 = [0, 4, 0];
export const VILLAGE_SUN: Vec3 = [-50, -120, 0];
export const VILLAGE_LAMP: Vec3 = [0, 30, 0];

const box = (size: Vec3, pos: Vec3): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos } });
const sun = (rot: Vec3, casters: string): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true, casters }, at: { rot } });
const point = (pos: Vec3, casters: string, range: number): JsonObject => ({ kind: 'light.point@1', params: { power: 200, color: [1, 1, 1], shadow: true, radius: 0.02, range, casters }, at: { pos } });
export const FLOOR_ITEM = box([14, 0.1, 10], [1, -0.05, 0.5]);

export const cubeItems = (): Record<string, JsonObject> => ({ floor: FLOOR_ITEM, cube: box(CUBE.size, CUBE.pos), sun45: sun(SUN45, 'blocks'), sun60: sun(SUN60, 'blocks') });
export const CUBE_EXTRA: JsonObject = { collections: { blocks: { members: ['cube'] } } };

export const cardItems = (): Record<string, JsonObject> => ({ floor: FLOOR_ITEM, card: box(CARD.size, CARD.pos), lamp: point(LAMP, 'cards', 100) });
export const CARD_EXTRA: JsonObject = { collections: { cards: { members: ['card'] } }, light_policy: { shadowed: { points: 1 } } };

export const MOVER_EXTRA: JsonObject = { ...CUBE_EXTRA, drivers: { slide: { target: 'items/cube/at/pos/0', expr: 'x', vars: { x: 'mover.x' } } } };

export const FAN_TRIANGLES = 1025;
export function fanGltf(triangles: number): Buffer {
  const positions: number[] = [0, 0, 0];
  for (let i = 0; i <= triangles; i++) positions.push(0.5 * Math.cos((Math.PI * i) / triangles), 0, 0.5 * Math.sin((Math.PI * i) / triangles));
  const normals = positions.map((_, i) => (i % 3 === 1 ? 1 : 0));
  const indices: number[] = [];
  for (let i = 0; i < triangles; i++) indices.push(0, i + 2, i + 1);
  const f32 = (v: number[]): Buffer => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeFloatLE(x, 4 * i)); return b; };
  const u32 = (v: number[]): Buffer => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32LE(x, 4 * i)); return b; };
  const parts = [f32(positions), f32(normals), u32(indices)];
  const offsets = [0, parts[0]!.length, parts[0]!.length + parts[1]!.length];
  const bin = Buffer.concat(parts);
  const xs = [0, 1, 2].map((a) => positions.filter((_, i) => i % 3 === a));
  const doc = {
    asset: { version: '2.0', generator: 'deepbuild tests/acceptance/6006' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'fan', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min: xs.map((c) => Math.min(...c)), max: xs.map((c) => Math.max(...c)) },
      { bufferView: 1, componentType: 5126, count: normals.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: parts.map((p, i) => ({ buffer: 0, byteOffset: offsets[i], byteLength: p.length })),
    buffers: [{ byteLength: bin.length, uri: `data:application/octet-stream;base64,${bin.toString('base64')}` }],
  };
  return Buffer.from(JSON.stringify(doc));
}
export function refusalItems(fan: Buffer): Record<string, JsonObject> {
  return {
    ...cubeItems(),
    panel: { kind: 'light.area@1', params: { power: 800, color: [1, 1, 1], shape: 'rect', size: [0.5, 0.5], shadow: true, casters: 'blocks' }, at: { pos: [-3, 3, 0.5], rot: [-90, 0, 0] } },
    fan: { kind: 'mesh.asset@1', params: { sha256: shaOf(fan), node: { scene: 0 } }, at: { pos: [6, 1.5, 0.5] } },
    sun_big: sun(SUN45, 'big'),
  };
}
export const REFUSAL_EXTRA: JsonObject = { collections: { blocks: { members: ['cube'] }, big: { members: ['fan'] } } };

export interface House { id: string; size: Vec3; pos: Vec3 }
const eighth = (v: number): number => Math.round(v * 8) / 8;
export function village(): House[] {
  const next = rng(6006);
  const houses: House[] = [];
  for (let i = 0; i < 40; i++) {
    const col = i % 8; const row = Math.floor(i / 8);
    const w = eighth(1.5 + 1.5 * next()); const d = eighth(1.5 + 1.5 * next()); const h = eighth(2 + 2.5 * next());
    const x = eighth(-21 + 6 * col + 2 * next() - 1); const z = eighth(-12 + 6 * row + 2 * next() - 1);
    houses.push({ id: `house${String(i).padStart(2, '0')}`, size: [w, h, d], pos: [x, h / 2, z] });
  }
  return houses;
}
export function villageItems(): Record<string, JsonObject> {
  const items: Record<string, JsonObject> = { ground: box([60, 0.1, 40], [0, -0.05, 0]) };
  for (const h of village()) items[h.id] = box(h.size, h.pos);
  items['sun'] = sun(VILLAGE_SUN, 'houses');
  items['lamp'] = point(VILLAGE_LAMP, 'houses', 500);
  return items;
}
export const villageExtra = (): JsonObject => ({ collections: { houses: { members: village().map((h) => h.id) } }, light_policy: { shadowed: { points: 1 } } });

const grey = { material: 'grey' };
const sessionItems = (items: Record<string, JsonObject>, cam: JsonObject): Record<string, JsonObject> => {
  const out: Record<string, JsonObject> = { cam, sky: DARK_SKY, grey: matte(0.8) };
  for (const [id, item] of Object.entries(items)) out[id] = item['kind'] === 'mark.box@1' ? { ...item, ...grey } : item;
  return out;
};
export const SESSION_SIZE: [number, number] = [960, 640];
export const cubeSession = (): JsonObject => {
  const items = cubeItems();
  delete items['sun60'];
  return sessionDoc('shade-cube', SESSION_SIZE, sessionItems(items, sessionCamera([2, 9, 8], [2, 0, 0.5], 50)), CUBE_EXTRA);
};
export const cardSession = (): JsonObject => sessionDoc('shade-card', SESSION_SIZE, sessionItems(cardItems(), sessionCamera([0, 9, 7], [0, 0, 0], 50)), CARD_EXTRA);
export const villageSession = (): JsonObject => {
  const items = villageItems();
  delete items['lamp'];
  return sessionDoc('shade-village', SESSION_SIZE, sessionItems(items, sessionCamera([0, 45, 30], [0, 0, 0], 50)), { collections: { houses: { members: village().map((h) => h.id) } } });
};
