import { rotate as turned } from '../1297/helpers.ts';
import { rotate } from '../251/helpers.ts';
import { BIKE, BIKE_BASE, CENTRE_HEIGHT, FRONT, REAR, WHEEL_RADIUS, type JsonObject, type V3 } from '../5986/laps/bike.ts';
import * as earlier from '../5986/laps/scenes.ts';

export { FIRST_FRAME, SCENE_WORLD, SIZE, WHEELIE, bends, type Scene } from '../5986/laps/scenes.ts';

export interface Placed { pos: readonly number[]; rot: readonly number[] }

interface Part { size: V3; pos: V3; pitch?: number; material: string }
const AXLE = WHEEL_RADIUS - CENTRE_HEIGHT;
const WHEEL_Z = BIKE_BASE / 2;
const BAR: V3 = [0, 0.42, 0.27];
const PIVOT: V3 = [0, -0.4, -0.1];
const HULL = 'hull';
function strut(side: 1 | -1, top: V3, wheelZ: number, deep: number): Part {
  const [up, along] = [top[1] - AXLE, top[2] - wheelZ];
  return { size: [0.034, Math.hypot(up, along), deep], pos: [side * 0.08, (top[1] + AXLE) / 2, (top[2] + wheelZ) / 2], pitch: (Math.atan2(along, up) * 180) / Math.PI, material: 'alloy' };
}
const axle = (z: number): Part => ({ size: [0.204, 0.12, 0.1], pos: [0, AXLE, z], material: 'dark' });
const PARTS: Record<string, Part> = {
  [HULL]: { size: [0.2, 0.34, 0.8], pos: [0, 0, 0], material: 'paint' },
  tank: { size: [0.26, 0.18, 0.42], pos: [0, 0.24, 0.05], material: 'paint' },
  seat: { size: [0.24, 0.09, 0.6], pos: [0, 0.2, -0.42], material: 'dark' },
  tail: { size: [0.16, 0.12, 0.2], pos: [0, 0.22, -0.76], material: 'white' },
  lamp: { size: [0.18, 0.2, 0.1], pos: [0, 0.22, 0.43], material: 'white' },
  head: { size: [0.22, 0.1, 0.16], pos: [0, 0.1, 0.41], material: 'alloy' },
  engine: { size: [0.24, 0.32, 0.44], pos: [0, -0.32, 0.02], material: 'dark' },
  bar: { size: [0.7, 0.04, 0.04], pos: BAR, material: 'dark' },
  fork_left: strut(1, BAR, WHEEL_Z, 0.06),
  fork_right: strut(-1, BAR, WHEEL_Z, 0.06),
  arm_left: strut(1, PIVOT, -WHEEL_Z, 0.08),
  arm_right: strut(-1, PIVOT, -WHEEL_Z, 0.08),
  [`axle_${FRONT}`]: axle(WHEEL_Z),
  [`axle_${REAR}`]: axle(-WHEEL_Z),
};
const ON_ITS_SIDE: V3 = [0, 0, 90];

function bikeItems(): Record<string, JsonObject> {
  const items: Record<string, JsonObject> = {};
  for (const [id, { size, pos, pitch, material }] of Object.entries(PARTS)) {
    items[id] = { kind: 'mark.box@1', params: { size }, at: id === HULL ? { pos: [0, CENTRE_HEIGHT, 0] } : { pos, ...(pitch ? { rot: [pitch, 0, 0] } : {}) }, material, ...(id === HULL ? {} : { parent: HULL }) };
  }
  for (const w of [FRONT, REAR]) {
    const hub = `hub_${w}`;
    items[hub] = { kind: 'mark.box@1', params: { size: [0.11, 0.05, 0.05] }, at: { pos: [0, WHEEL_RADIUS, 0] }, material: 'dark' };
    items[`tyre_${w}`] = { kind: 'mark.sphere@1', parent: hub, params: { size: [0.11, 2 * WHEEL_RADIUS, 2 * WHEEL_RADIUS] }, material: 'rubber' };
    items[`rim_${w}`] = { kind: 'mark.cylinder@1', parent: hub, params: { size: [0.36, 0.114, 0.36] }, at: { rot: ON_ITS_SIDE }, material: 'alloy' };
    items[`spoke_${w}`] = { kind: 'mark.box@1', parent: hub, params: { size: [0.12, 0.34, 0.06] }, material: 'amber' };
  }
  return items;
}
export const isBike = (id: string | undefined): boolean => id !== undefined && id in bikeItems();

export function sceneOf(s: earlier.Scene, states: Parameters<typeof earlier.sceneOf>[1]): JsonObject {
  const scene = earlier.sceneOf(s, states);
  const surroundings = Object.entries(scene['items'] as JsonObject).filter(([id]) => !earlier.isBike(id));
  const bike = Object.entries(bikeItems()).map(([id, item], i) => [id, { id, name: id, order: `b${String(i).padStart(3, '0')}`, ...item }]);
  return { ...scene, items: Object.fromEntries([...surroundings, ...bike]) as JsonObject };
}

function solidAsDrawn(world: JsonObject): JsonObject {
  const bodies = world['bodies'] as Record<string, JsonObject>;
  const shapes: JsonObject = { wheel: { kind: 'cylinder', radius: 0.18, half_height: 0.06 } };
  const uses: JsonObject[] = [WHEEL_Z, -WHEEL_Z].map((z) => ({ shape: 'wheel', contact_material: 'shell', offset: { pos: [0, AXLE, z], rot: ON_ITS_SIDE } }));
  for (const [id, { size, pos, pitch }] of Object.entries(PARTS)) {
    shapes[id] = { kind: 'box', half: size.map((side) => side / 2) };
    uses.push({ shape: id, contact_material: 'shell', offset: { pos, rot: [pitch ?? 0, 0, 0] } });
  }
  const bike = bodies[BIKE]!;
  return {
    ...world, capacity: { ...(world['capacity'] as JsonObject), shapes: 32, contacts: 256 }, shapes: { ...(world['shapes'] as JsonObject), ...shapes },
    bodies: { ...bodies, [BIKE]: { ...bike, centre_of_mass: [0, 0, 0], shapes: [...(bike['shapes'] as JsonObject[]), ...uses] } },
  };
}
export const FALL: earlier.Scene = { ...earlier.FALL, eye: [1.37, 1.17, 3.84], world: solidAsDrawn(earlier.FALL.world) };

const SEEN_UNDER = 0.02;

function lowest(item: JsonObject, held: Placed): number {
  const at = item['parent'] === undefined ? {} : ((item['at'] ?? {}) as { pos?: V3; rot?: V3 });
  const size = (item['params'] as { size: V3 }).size;
  const up = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((axis) => rotate(held.rot, turned(at.rot ?? [0, 0, 0], axis))[1]);
  const [x, y, z] = up.map((u, i) => (u * size[i]!) / 2) as V3;
  const centre = held.pos[1]! + rotate(held.rot, at.pos ?? [0, 0, 0])[1];
  if (item['kind'] === 'mark.box@1') return centre - Math.abs(x) - Math.abs(y) - Math.abs(z);
  if (item['kind'] === 'mark.cylinder@1') return centre - Math.abs(y) - Math.hypot(x, z);
  return centre - Math.hypot(x, y, z);
}

export function sunkParts(name: string, scene: JsonObject, places: Record<string, readonly Placed[]>): string[] {
  return Object.entries(scene['items'] as Record<string, JsonObject>).flatMap(([id, item]) => {
    const holder = String(item['parent'] ?? id);
    const heights = (places[holder] ?? []).map((at) => lowest(item, at));
    if (!heights.length) return [];
    const last = heights.length - 1;
    const step = holder === HULL ? heights.reduce((least, height, k) => (height < heights[least]! ? k : least), last) : last;
    return heights[step]! >= -SEEN_UNDER ? [] : [`${name}: ${id} lies ${(-heights[step]!).toFixed(3)} m under the floor at step ${step}`];
  });
}
