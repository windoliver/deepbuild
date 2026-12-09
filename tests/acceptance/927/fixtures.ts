import { createHash } from 'node:crypto';
import { box, sphere, world } from '../2009/helpers.ts';
import { HALF, MATERIALS, REST_Y, kart, vehicleInputs, wheelOutputs } from '../251/helpers.ts';
import { glb as skinnedGlb } from '../453/gltf.ts';
import { FPS, sceneDoc } from '../524/helpers.ts';
import { boxPart, heightField, joined, lBlock, namedGlb, roundedCrate, type Part } from './gltf.ts';
import type { JsonObject, Scened, V3 } from './helpers.ts';

const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const GROUND = { friction: 0.8, restitution: 0, density: 1000 };

export const ROAD_ITEM = 'road';
export const ROAD_SHAPE = 'paving';
export const LOOP = 'loop';
export const TRACK = 'track';
export const ROAD_RINGS = 256;
const loopPoints = (edited: boolean): V3[] => Array.from({ length: 8 }, (_, k) => {
  const a = (k * Math.PI) / 4;
  const out = edited && k === 2 ? 4 : 0;
  return [15 * Math.cos(a), 0.3 * Math.sin(2 * a), (12 + out) * Math.sin(a)];
});
export const roadItems = (edited = false): Record<string, JsonObject> => ({
  [LOOP]: { kind: 'curve@1', params: { points: loopPoints(edited), mode: 'catmull_rom', closed: true } },
  [ROAD_ITEM]: { kind: 'extrude@1', params: { outline: [[-0.2, -2], [0, -2], [0, 2], [-0.2, 2]], along: { curve: LOOP, range: [0, 1], rings: ROAD_RINGS }, caps: 'none' } },
});
export const roadDrawn = (edited = false): JsonObject => sceneDoc('A road on a closed loop', '4s', FPS, roadItems(edited), {});

export function roadWorld(start: V3, roadShape: JsonObject = { kind: 'mesh', from: { item: ROAD_ITEM } }): JsonObject {
  return world({
    contact_materials: MATERIALS,
    shapes: { [ROAD_SHAPE]: roadShape, chassis: box(HALF) },
    bodies: { [ROAD_SHAPE]: { kind: 'static', shapes: [{ shape: ROAD_SHAPE, contact_material: 'ground' }] }, kart: kart([start[0], start[1] + REST_Y + 0.05, start[2]]) },
    inputs: vehicleInputs({ reset: true }),
    outputs: wheelOutputs(),
    checkpoint: { every: 60 },
  });
}
export function roadScene(edited = false, roadShape?: JsonObject): Scened {
  const start = loopPoints(edited)[0]!;
  return { scene: sceneDoc('A road on a closed loop', '4s', FPS, roadItems(edited), { [TRACK]: roadWorld(start, roadShape) }), world: TRACK };
}

export interface Asset { sha: string; glb: Buffer; parts: Record<string, Part> }
const asset = (parts: Record<string, Part>): Asset => { const glb = namedGlb(parts); return { sha: sha256(glb), glb, parts }; };
const kept = (assets: Asset[]): JsonObject => ({ 'physics.assets': Object.fromEntries(assets.map((a) => [a.sha, a.glb.toString('base64')])) });

const wave = (x: number, z: number): number => 0.3 * Math.sin(x / 3) * Math.cos(z / 4);
export const LEVEL = asset({
  floor: heightField(20, 32, wave),
  floor_LOD1: heightField(20, 8, wave),
  pillar: boxPart([3, 0, 3], [4, 3, 4]),
});
export const CRATE_HALF: V3 = [0.5, 0.4, 0.3];
export const ROUNDED_CRATE = asset({ crate: roundedCrate(CRATE_HALF, 0.05, 8) });
export const TURN_DEG = 30;
export const TURNED_CRATE = asset({ crate: boxPart([-0.5, 0, -0.3], [0.5, 0.8, 0.3], TURN_DEG) });
export const CRATE_VOLUME = 8 * CRATE_HALF[0] * CRATE_HALF[1] * CRATE_HALF[2];
export const CHAIR_PARTS = ['seat', 'leg_1', 'leg_2', 'leg_3', 'leg_4'];
const leg = (x: number, z: number): Part => boxPart([x - 0.02, 0, z - 0.02], [x + 0.02, 0.45, z + 0.02]);
export const CHAIR = asset({
  seat: boxPart([-0.25, 0.45, -0.25], [0.25, 0.5, 0.25]),
  leg_1: leg(-0.23, -0.23), leg_2: leg(0.23, -0.23), leg_3: leg(0.23, 0.23), leg_4: leg(-0.23, 0.23),
});
export const BLOCK = asset({ block: lBlock() });
export const chairDrawn = (): Part => joined(CHAIR_PARTS.map((p) => CHAIR.parts[p]!));

export const fromAsset = (a: Asset, part: string | string[]): JsonObject => ({ asset: a.sha, part });

export function staticWorld(shapes: Record<string, JsonObject>, extra: { bodies?: JsonObject; shapes?: JsonObject } = {}): JsonObject {
  const bodies: JsonObject = {};
  for (const id of Object.keys(shapes)) bodies[id] = { kind: 'static', shapes: [{ shape: id, contact_material: 'ground' }] };
  return world({ contact_materials: { ground: GROUND, rubber: GROUND }, shapes: { ...shapes, ...(extra.shapes ?? {}) }, bodies: { ...bodies, ...(extra.bodies ?? {}) } });
}
export function assetScene(assets: Asset[], worlds: Record<string, JsonObject>, first = Object.keys(worlds)[0]!): Scened {
  return { scene: sceneDoc('Shapes from mesh assets', '4s', FPS, {}, worlds, kept(assets)), world: first };
}
export const on = (s: Scened, world: string): Scened => ({ scene: s.scene, world });

export const BALL = 0.2;
export const DROP_POINTS: [number, number][] = [0.2, 0.5, 0.8, 1.3, 1.7].flatMap((x) => [0.2, 0.6, 1.0, 1.4, 1.8].map((z): [number, number] => [x, z]));
export function blockScene(maxHulls = 4): Scened {
  const block = { kind: 'decompose', from: fromAsset(BLOCK, 'block'), max_hulls: maxHulls };
  const worlds: Record<string, JsonObject> = { block_w: staticWorld({ block }) };
  DROP_POINTS.forEach(([x, z], i) => {
    worlds[`drop_${i}`] = staticWorld({ block }, {
      shapes: { ground: box([10, 0.5, 10]), ball: sphere(BALL) },
      bodies: { ground: { kind: 'static', shapes: [{ shape: 'ground', contact_material: 'ground' }], pose: { pos: [1, -0.5, 1] } }, ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'rubber' }], pose: { pos: [x, 3, z] } } },
    });
  });
  return assetScene([BLOCK], worlds, 'block_w');
}

export const STILL = 'still';
export const MOVING = 'moving';
export const SKINNED = 'skinned';
export const LOGIC_MESH = 'grown';
const prism: JsonObject = { kind: 'extrude@1', params: { outline: [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]], depth: 0.5 } };
const SKIN_GLB = skinnedGlb({ prims: [{ positions: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], indices: [0, 2, 1, 0, 3, 2] }], skin: { joint: [0, 0, 0, 1] } });
export function sourcesScene(): Record<string, Scened> {
  const skinSha = sha256(SKIN_GLB);
  const items: Record<string, JsonObject> = {
    [STILL]: { ...prism, at: { pos: [-3, 0.25, 0] } },
    [MOVING]: { ...prism, at: { pos: [0, 0.25, 0] } },
    [SKINNED]: { kind: 'mesh.asset@1', params: { sha256: skinSha, node: 0 }, at: { pos: [3, 0, 0] } },
    [LOGIC_MESH]: { kind: 'mesh.logic@1', params: { logic: 'grower', chunks: 1, max_vertices: 64, max_indices: 192, positions: 'positions', indices: 'indices', counts: 'counts' } },
  };
  const ids = [STILL, MOVING, SKINNED, LOGIC_MESH];
  const worlds = Object.fromEntries(ids.map((id, i) => [`source_${i}`, staticWorld({ collider: { kind: 'mesh', from: { item: id } } })]));
  const scene = sceneDoc('Sources that move', '4s', FPS, items, worlds, {
    channels: { slide: { target: `items/${MOVING}/at/pos/0`, type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '4s', value: 2, interp: 'linear' } } } },
    'physics.assets': { [skinSha]: SKIN_GLB.toString('base64') },
  });
  return Object.fromEntries(ids.map((id, i) => [id, { scene, world: `source_${i}` }]));
}
