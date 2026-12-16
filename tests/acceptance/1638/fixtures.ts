import { DOC, VIEW, type JsonObject, type V3 } from './helpers.ts';

export const FOV = 40;
const ordered = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
const lit = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.8, double_sided: true } });
const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 35, 0] } };
const sky = (top: V3, low: V3): JsonObject => ({ kind: 'sky@1', params: { top: [...top, 1], low: [...low, 1], ambient_top: [0.5, 0.5, 0.5], ambient_low: [0.35, 0.35, 0.35] } });
const GRADED_SKY = sky([0.55, 0.65, 0.8], [0.8, 0.82, 0.85]);
export const PLAIN_SKY = sky([0.6, 0.7, 0.8], [0.6, 0.7, 0.8]);
const slab = (size: V3, pos: V3, material: string, more: JsonObject = {}): JsonObject => ({ kind: 'slab@1', role: 'part', params: { size: [...size] }, at: { pos: [...pos] }, material, ...more });

interface Fixture { id: string; document: JsonObject }
interface SceneOptions { modules?: string[]; controls?: JsonObject; drivers?: JsonObject; sky?: JsonObject }
function scene(n: number, title: string, camera: JsonObject, items: Record<string, JsonObject>, o: SceneOptions = {}): Fixture {
  const document: JsonObject = {
    format: 1, id: DOC(n), profile: 'scene', title, description: `${title}: a fixture of the #1638 acceptance tests.`, size: [...VIEW], seed: 1638, camera: 'cam',
    transport: { span: '120s', frame_rate: [60, 1] }, requires: { modules: Object.fromEntries(['scene3d', ...(o.modules ?? [])].map((m) => [m, '^1'])) },
    items: ordered({ cam: camera, sky: o.sky ?? GRADED_SKY, sun: SUN, stone: lit([0.55, 0.52, 0.47]), paint: lit([0.8, 0.3, 0.15]), ...items }),
    ...(o.drivers ? { drivers: o.drivers } : {}),
    ...(o.controls ? { controls: o.controls } : {}),
  };
  return { id: DOC(n), document };
}

export const ORBIT = { target: [0, 0.5, 0] as V3, azimuth: 30, elevation: 20, distance: 8 };
export const TURN = 0.25;
export function turntable(n: number, user: JsonObject, o: { orbit?: Partial<typeof ORBIT>; mark?: boolean; sky?: JsonObject; bare?: boolean } = {}): Fixture {
  const orbit = { ...ORBIT, ...o.orbit };
  const camera: JsonObject = {
    kind: 'camera@1',
    params: { projection: 'perspective', target: [...orbit.target], orbit: { azimuth: orbit.azimuth, elevation: orbit.elevation, distance: orbit.distance }, fov: FOV, near: 0.1, far: 500, user: { turn: TURN, tilt: TURN, ...user } },
  };
  return scene(n, 'A crate on a turntable', camera, {
    ...(o.bare ? {} : { floor: slab([20, 0.2, 20], [0, -0.2, 0], 'stone') }),
    crate: slab([1, 1, 1], [0, 0, 0], 'paint'),
  }, {
    ...(o.sky ? { sky: o.sky } : {}),
    ...(o.mark ? { modules: ['input'], controls: { mark: { kind: 'toggle', class: 'document', label: 'Mark', role: 'switch', default: false } } } : {}),
  });
}

export const WALK = { eye: 1.6, radius: 0.3, speed: 1.4 };
const WALL_HEIGHT = 2.6;
const HOUSE_SOLIDS: [string, V3, V3][] = [
  ['floor', [12, 0.2, 16], [0, -0.2, 0]],
  ['wall-north', [12, WALL_HEIGHT, 0.2], [0, 0, -7.9]],
  ['wall-south', [12, WALL_HEIGHT, 0.2], [0, 0, 7.9]],
  ['wall-west', [0.2, WALL_HEIGHT, 16], [-5.9, 0, 0]],
  ['wall-east', [0.2, WALL_HEIGHT, 16], [5.9, 0, 0]],
  ['hall-west', [5.3, WALL_HEIGHT, 0.2], [-3.15, 0, 0]],
  ['hall-east', [5.3, WALL_HEIGHT, 0.2], [3.15, 0, 0]],
  ['lintel', [1, 0.5, 0.2], [0, 2.1, 0]],
];
const HOUSE_START: V3 = [-2, WALK.eye, 5];
export function house(n: number): Fixture {
  const camera: JsonObject = {
    kind: 'camera@1',
    params: { projection: 'perspective', position: [...HOUSE_START], target: [-2, 1, 0], fov: 60, near: 0.05, far: 200, user: { turn: TURN, tilt: TURN, move: { walk: { ...WALK } } } },
  };
  return scene(n, 'A two-room house to walk through', camera, Object.fromEntries(HOUSE_SOLIDS.map(([id, size, pos]) => [id, slab(size, pos, id === 'floor' ? 'stone' : 'paint')])));
}

export const FLY_SPEED = 5;
export const FIELD_BOUNDS: { min: V3; max: V3 } = { min: [-20, -0.2, -20], max: [20, 4, 20] };
const FIELD_START = { position: [0, 2, 10] as V3, target: [0, 0, 0] as V3 };
export function field(n: number): Fixture {
  const camera: JsonObject = {
    kind: 'camera@1',
    params: { projection: 'perspective', position: [...FIELD_START.position], target: [...FIELD_START.target], fov: 60, near: 0.05, far: 500, user: { turn: TURN, tilt: TURN, move: { fly: { speed: FLY_SPEED } }, pan: { bounds: 'content', margin: 0 } } },
  };
  const pillars = Object.fromEntries([[10, 10], [-10, 10], [10, -10], [-10, -10]].map(([x, z], k) => [`pillar-${k}`, slab([1, 4, 1], [x!, 0, z!], 'paint')]));
  return scene(n, 'An open field with four pillars', camera, { floor: slab([40, 0.2, 40], [0, -0.2, 0], 'stone'), ...pillars });
}

const CUBE_SIZE = 0.4;
const CUBE_EYE: V3 = [0, 12, 16];
const cubeId = (k: number): string => `cube-${String(k).padStart(3, '0')}`;
export interface Cube { id: string; authored: V3; evaluated: V3; hidden: boolean; clear: boolean; driven: boolean }
export const CUBES: Cube[] = Array.from({ length: 200 }, (_, k) => {
  const authored: V3 = [-9.5 + (k % 20), 0, -4.5 + Math.floor(k / 20)];
  const driven = k % 13 === 6;
  return { id: cubeId(k), authored, evaluated: [authored[0] + (driven ? 0.5 : 0), authored[1], authored[2]], hidden: k % 7 === 3, clear: k % 11 === 5, driven };
});
export const centreOf = (c: V3): V3 => [c[0], c[1] + CUBE_SIZE / 2, c[2]];
export function cubes(n: number): Fixture {
  const camera: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [...CUBE_EYE], target: [0, 0, 0], fov: FOV, near: 0.1, far: 500 } };
  const items: Record<string, JsonObject> = {};
  for (const c of CUBES) items[c.id] = slab([CUBE_SIZE, CUBE_SIZE, CUBE_SIZE], c.authored, 'paint', { ...(c.hidden ? { visible: false } : {}), ...(c.clear ? { adjust: { opacity: 0 } } : {}) });
  const drivers = Object.fromEntries(CUBES.filter((c) => c.driven).map((c) => [`shift-${c.id}`, { target: `items/${c.id}/at/pos/0`, expr: `${c.evaluated[0]} + 0 * t`, vars: { t: 'time' } }]));
  return scene(n, 'Two hundred cubes', camera, items, { modules: ['motion'], drivers });
}
