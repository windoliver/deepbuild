import { createHash } from 'node:crypto';
import { GROUND_OFFSET, HEIGHT, character } from '../../../tests/acceptance/936-redraft-b/fixtures.ts';
import { unpackGlb } from '../../../tests/acceptance/936-redraft-b/gltf.ts';

type JsonObject = Record<string, unknown>;
export interface MadeSet { given: Buffer; asset: Buffer; capsuleRadius: number }
export type SetName = 'crate' | 'painted' | 'baked' | 'courier' | 'hinged' | 'centred';
export const CELL: [number, number] = [480, 270];
export const SWING_S = 8;
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
type Glb = ReturnType<typeof unpackGlb>;
const meshNodesUnder = (g: Glb, node: number): number[] => [...(g.json.nodes[node].mesh === undefined ? [] : [node]), ...(g.json.nodes[node].children ?? []).flatMap((k: number) => meshNodesUnder(g, k))];
const lodNode = (g: Glb, lod: number): number => g.json.scenes[g.json.scene ?? 0].nodes.find((n: number) => String(g.json.nodes[n].name).endsWith(`_LOD${lod}`));
export const CRATE_HEIGHT = 1.04;
const T_POSE_RADIUS = character(HEIGHT / 7.5).bounds;

type Vec = [number, number, number];
const box = (size: Vec, pos: Vec, role = 'muted'): JsonObject => ({ kind: 'mark.box@1', params: { size, paint: { fill: { role } } }, at: { pos } });
const givenAt = (bytes: Buffer, pos: Vec): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: sha256(bytes), node: meshNodesUnder(unpackGlb(bytes), 0)[0] ?? 0 }, at: { pos, rot: [0, 0, 0] } });
function lodAt(set: MadeSet, lod: number, [x, y, z]: Vec): JsonObject {
  const g = unpackGlb(set.asset);
  const top = lod === 0 ? 0 : lodNode(g, lod);
  const root = g.json.nodes[top];
  const turn = (2 * Math.atan2(root.rotation[1], root.rotation[3]) * 180) / Math.PI;
  const [tx, ty, tz] = root.translation as Vec;
  return { kind: 'mesh.asset@1', params: { sha256: sha256(set.asset), node: meshNodesUnder(g, top)[0]! }, at: { pos: [x + tx, y + ty, z + tz], rot: [0, turn, 0] } };
}
function scene(title: string, look: { position: Vec; target: Vec; fov: number }, things: Record<string, JsonObject>, channels?: JsonObject): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', ...look } },
    sky: { kind: 'sky@1', params: { top: [0.5, 0.62, 0.8, 1], low: [0.78, 0.8, 0.84, 1], ambient_top: [0.5, 0.52, 0.56], ambient_low: [0.22, 0.2, 0.18] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.97, 0.92] }, at: { rot: [-45, 35, 0] } },
    ...things,
  };
  return {
    format: 1, profile: 'scene', title, description: `${title}: #936 evidence.`, size: CELL, camera: 'cam', transport: { span: `${SWING_S}s` },
    requires: { modules: { scene3d: '^1', ...(channels && { motion: '^1' }) } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }])),
    ...(channels && { channels }),
  };
}
const swing = (item: string): JsonObject => ({
  target: `items/${item}/at/rot/1`, type: 'f32',
  keys: Object.fromEntries([[0, -90], [SWING_S / 2, 90], [SWING_S, -90]].map(([t, value], k) => [`k${k}`, { t: `${t}s`, value: value!, interp: 'linear' }])),
});
const frameAt = (x: number, side: string): Record<string, JsonObject> => ({
  [`${side}-floor`]: box([2.2, 0.1, 2.6], [x + 0.45, -0.05, 0]),
  [`${side}-jamb-hinge`]: box([0.06, 2.1, 0.1], [x - 0.09, 1.05, -0.02], 'accent'),
  [`${side}-jamb-latch`]: box([0.06, 2.1, 0.1], [x + 0.96, 1.05, -0.02], 'accent'),
  [`${side}-header`]: box([1.11, 0.06, 0.1], [x + 0.435, 2.13, -0.02], 'accent'),
});

export interface Cell { key: string; document: JsonObject; moving: boolean }
export function cells({ crate, painted, baked, courier, hinged, centred }: Record<SetName, MadeSet>): Cell[] {
  const floor = (w: number): JsonObject => box([w, 0.02, 3], [0, -0.01, 0]);
  const disc = (radius: number, height: number, y: number, role: string): JsonObject => ({ kind: 'mark.cylinder@1', params: { size: [2 * radius, height, 2 * radius], paint: { fill: { role } } }, at: { pos: [0, y, 0] } });
  const row = (set: MadeSet): Record<string, JsonObject> => ({
    floor: floor(7), given: givenAt(set.given, [-2.25, CRATE_HEIGHT / 2, 0]), lod0: lodAt(set, 0, [-0.75, 0, 0]), lod1: lodAt(set, 1, [0.75, 0, 0]), lod2: lodAt(set, 2, [2.25, 0, 0]),
  });
  const crates = { position: [0, 2.6, 8.4] as Vec, target: [0, 0.45, 0] as Vec, fov: 40 };
  return [
    { key: 'crate', moving: false, document: scene('The crate given, then its three LODs', crates, row(crate)) },
    { key: 'painted', moving: false, document: scene('The same crate with a plank texture, then its three LODs', crates, row(painted)) },
    { key: 'baked', moving: false, document: scene('A crate of three materials given, then baked into one atlas, with its LODs', crates, row(baked)) },
    { key: 'courier', moving: false, document: scene('A courier made facing −X, then the set turned to +Z with its LODs', { position: [0, 2.1, 12.4], target: [0, 0.85, 0], fov: 46 }, {
      floor: floor(11), given: givenAt(courier.given, [-4, -GROUND_OFFSET, 0]), lod0: lodAt(courier, 0, [-2, 0, 0]), lod1: lodAt(courier, 1, [0, 0, 0]), lod2: lodAt(courier, 2, [2, 0, 0]), lod3: lodAt(courier, 3, [4, 0, 0]),
    }) },
    { key: 'capsule', moving: false, document: scene('The courier on the footprint of the capsule the set holds, inside the one its T-pose bounds would give', { position: [1.6, 3.9, 5.2], target: [0, 0.72, 0], fov: 40 }, {
      floor: floor(3), bounds: disc(T_POSE_RADIUS, 0.02, 0.01, 'ink'), fit: disc(courier.capsuleRadius, 0.02, 0.03, 'ground'), courier: lodAt(courier, 0, [0, 0.04, 0]),
    }) },
    { key: 'door', moving: true, document: scene('Two doors swung on the same hinge, −90° to 90° and back', { position: [0.45, 4.4, 7.4], target: [0.45, 0.7, 0], fov: 44 }, {
      ...frameAt(-1.35, 'left'), ...frameAt(1.35, 'right'), hinged: lodAt(hinged, 0, [-1.35, 0.01, 0]), centred: lodAt(centred, 0, [1.35, 0.01, 0]),
    }, { hinge: swing('hinged'), centre: swing('centred') }) },
  ];
}
