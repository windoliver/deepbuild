import type { JsonObject } from '../172/helpers.ts';

export type V3 = [number, number, number];
export interface Offsets { azimuth: number; elevation: number }
export interface Orbit { target: V3; azimuth: number; elevation: number; distance: number }
export interface Placed { position: V3; target: V3 }

export const DRAG: [number, number] = [200, 40];
export const DEGREES_PER_PX = 0.25;
export const PAUSED_AT = 2.3;
export const SIZE: [number, number] = [640, 360];
const AXES = [0, 1, 2] as const;
const KEYS: { t: number; position: V3; target: V3 }[] = [
  { t: 0, position: [6, 3, 8], target: [0, 0.5, 0] },
  { t: 2, position: [2, 4, 9], target: [1, 0.8, -0.5] },
  { t: 4, position: [-5, 2.5, 7], target: [-1, 1.2, 0.5] },
];

export function channelsAt(t: number): Placed {
  const after = Math.max(1, KEYS.findIndex((k) => k.t >= t));
  const [from, to] = [KEYS[after - 1]!, KEYS[after]!];
  const share = (t - from.t) / (to.t - from.t);
  const between = (field: 'position' | 'target'): V3 => AXES.map((i) => from[field][i] + (to[field][i] - from[field][i]) * share) as V3;
  return { position: between('position'), target: between('target') };
}

const degrees = (radians: number): number => (radians * 180) / Math.PI;
export function orbitOf({ position, target }: Placed): Orbit {
  const [x, y, z] = AXES.map((i) => position[i] - target[i]) as V3;
  const distance = Math.hypot(x, y, z);
  return { target, azimuth: degrees(Math.atan2(x, z)), elevation: degrees(Math.asin(y / distance)), distance };
}
export const turnedBy = (orbit: Orbit, by: Offsets): Orbit => ({ ...orbit, azimuth: orbit.azimuth + by.azimuth, elevation: orbit.elevation + by.elevation });

const idOf = (n: number): string => `01JB6302D${String(n).padStart(17, '0')}`;
const paint = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.8 } });
const slab = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'slab@1', role: 'part', params: { size: [...size] }, at: { pos: [...pos] }, material });

function yard(n: number, title: string, opening: Placed, channels: JsonObject | null): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: {
      kind: 'camera@1',
      params: { projection: 'perspective', position: [...opening.position], target: [...opening.target], fov: 40, near: 0.1, far: 200, user: { turn: DEGREES_PER_PX, tilt: DEGREES_PER_PX } },
    },
    sky: { kind: 'sky@1', params: { top: [0.55, 0.65, 0.8, 1], low: [0.8, 0.82, 0.85, 1], ambient_top: [0.5, 0.5, 0.5], ambient_low: [0.35, 0.35, 0.35] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 35, 0] } },
    stone: paint([0.55, 0.52, 0.47]), red: paint([0.8, 0.3, 0.15]), blue: paint([0.15, 0.3, 0.8]), green: paint([0.2, 0.6, 0.25]),
    floor: slab([14, 0.2, 14], [0, -0.2, 0], 'stone'),
    crate: slab([1.4, 1.4, 1.4], [0, 0, 0], 'red'),
    post: slab([0.5, 2.6, 0.5], [2.4, 0, -1], 'blue'),
    step: slab([2, 0.5, 1], [-2.6, 0, 1.6], 'green'),
  };
  return {
    format: 1, id: idOf(n), profile: 'scene', title, description: `${title}: a scene of the #6302 acceptance tests.`, size: [...SIZE], seed: 6302, camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', motion: '^1', input: '^1' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }])),
    controls: { home: { kind: 'press', class: 'viewer', label: 'Reset the view', role: 'button', verb: 'camera.reset', keys: { r: 1 } } },
    ...(channels ? { channels } : {}),
  };
}

export function movingYard(aside = 0): JsonObject {
  const shifted = (field: 'position' | 'target', axis: number, value: number): number => value + (field === 'position' && axis === 0 ? aside : 0);
  const channels = Object.fromEntries((['position', 'target'] as const).flatMap((field) => AXES.map((axis) => [`${field}_${'xyz'[axis]}`, {
    target: `items/cam/params/${field}/${axis}`, type: 'f32',
    keys: Object.fromEntries(KEYS.map((k, i) => [`k${i}`, { t: `${k.t}s`, value: shifted(field, axis, k[field][axis]), interp: 'linear' }])),
  }])));
  const opening = channelsAt(0);
  return yard(aside ? 2 : 1, 'A yard seen from a moving camera', { ...opening, position: [opening.position[0] + aside, opening.position[1], opening.position[2]] }, channels);
}

export const stillYard = (t: number): JsonObject => yard(10 + Math.round(t * 10), `The yard from where the camera is at ${t} s`, channelsAt(t), null);
