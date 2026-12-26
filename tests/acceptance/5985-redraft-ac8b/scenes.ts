export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

export const G = 9.81;
export const STEP_RATE = 120;
export const WORLD = 'lab';
export const CAR = 'car';
export const SIZE: [number, number] = [640, 360];
export const FOV = 50;
export const REST_TAIL_S = 0.5;
export const FIRST_FRAME = 1;
const FLICKS = 705_600_000;
const PRE_ROLL_S = 0.5;
export const BRAKE_STEP = PRE_ROLL_S * STEP_RATE;

const MASS = 1000;
const WHEELBASE = 2.5;
const TRACK = 1.6;
const RADIUS = 0.3;
const REST = 0.3;
const HZ = 2;
const SAG = G / (2 * Math.PI * HZ) ** 2;
export const CENTRE_HEIGHT = 0.5;
const MOUNT_HEIGHT = REST + RADIUS - SAG - CENTRE_HEIGHT;
const CHASSIS_HALF: V3 = [0.9, 0.25, 2];
export const WHEELS = ['fl', 'fr', 'rl', 'rr'] as const;
export type Wheel = (typeof WHEELS)[number];

export interface Scene {
  name: string;
  title: string;
  floor: 'road' | 'ice';
  friction: number;
  speed: number;
  span: number;
  fps: number;
  stop: number | null;
  eye: V3;
  aim: V3;
  track: JsonObject[];
}

const entry = (step: number, kind: string, data: JsonObject): JsonObject => ({ step, kind, target: CAR, data });
const lockup = (speed: number): JsonObject[] => [
  entry(BRAKE_STEP, 'launch', { linear: [0, 0, speed] }),
  entry(BRAKE_STEP, 'brake', { force: 20_000 }),
];
const slideOf = (speed: number, friction: number): number => speed ** 2 / (2 * 0.8 * friction * G);
const BESIDE: { eye: V3; aim: V3 } = { eye: [-8.5, 3.4, 3], aim: [0, 0.4, 0] };
const ABOVE: { eye: V3; aim: V3 } = { eye: [-9, 10, -2], aim: [0, 0.2, 0] };

export const SCENES: Scene[] = [
  {
    name: 'handbrake-turn', title: 'Handbrake turn from 20 m/s', floor: 'road', friction: 1, speed: 20, span: 9, fps: 20, stop: null, ...ABOVE,
    track: [
      entry(BRAKE_STEP, 'launch', { linear: [0, 0, 20] }),
      entry(BRAKE_STEP, 'steer', { angle: 5 }),
      entry(BRAKE_STEP, 'handbrake', { force: 20_000 }),
    ],
  },
  { name: 'lockup', title: 'Lockup from 20 m/s', floor: 'road', friction: 1, speed: 20, span: 4.5, fps: 20, stop: slideOf(20, 1), ...BESIDE, track: lockup(20) },
  { name: 'ice-lockup', title: 'Lockup from 10 m/s on the ice floor', floor: 'ice', friction: 0.1, speed: 10, span: 15, fps: 10, stop: slideOf(10, 0.1), ...BESIDE, track: lockup(10) },
];

const wheel = (name: Wheel): JsonObject => ({
  at: [name.endsWith('l') ? TRACK / 2 : -TRACK / 2, MOUNT_HEIGHT, name.startsWith('f') ? WHEELBASE / 2 : -WHEELBASE / 2],
  radius: RADIUS, suspension: { rest: REST, travel: 0.2, hz: HZ, damping_ratio: 0.3 }, grip: 1,
  tyre: { slide: 0.8 }, contact_material: 'tyre',
  ...(name.startsWith('f') ? { steers: true } : { drives: true, handbrake: true }),
});

function worldOf(s: Scene): JsonObject {
  const input = (kind: string): JsonObject => ({ kind, targets: [CAR] });
  const outputs: JsonObject = { hull: { from: CAR, read: 'pose', to: 'items/hull/at' } };
  for (const w of WHEELS) outputs[`hub_${w}`] = { from: `${CAR}#${w}`, read: 'pose', to: `items/hub_${w}/at` };
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: STEP_RATE, substeps: 4, gravity: [0, -G, 0], seed: 5985, mode: 'dynamic',
    capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' }, checkpoint: { every: 60 },
    contact_materials: { [s.floor]: { friction: 0.5, restitution: 0 }, tyre: { friction: 0.5, restitution: 0 }, shell: { friction: 0.3, restitution: 0 } },
    contact_pairs: [{ between: ['tyre', s.floor], friction: s.friction }],
    shapes: { floor: { kind: 'box', half: [200, 0.1, 200] }, chassis: { kind: 'box', half: CHASSIS_HALF } },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: s.floor }], pose: { pos: [0, -0.1, 0] } },
      [CAR]: {
        kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], mass: MASS, sleep: false,
        pose: { pos: [0, CENTRE_HEIGHT, 0] }, velocity: { linear: [0, 0, s.speed] },
        vehicle: { wheels: Object.fromEntries(WHEELS.map((w) => [w, wheel(w)])), steer_max: 35 },
      },
    },
    inputs: { launch: input('launch'), steer: input('steer'), brake: input('brake'), handbrake: input('handbrake') },
    outputs,
  };
}

const GRID = 5;
const LINE_WIDTH = 0.2;
const LINE_TOP = 0.005;
const PATH_HEIGHT = 0.1;
const ALONG = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((i) => (i + 0.5) * GRID);
const across = (span: number): number[] => Array.from({ length: Math.ceil(span / GRID) + 5 }, (_, i) => (i - 3) * GRID);
const reach = (s: Scene): number => s.speed * PRE_ROLL_S + s.speed ** 2 / (2 * 0.4 * s.friction * G);

export interface Mark { id: string; at: V3 }
export function marksOf(s: Scene): Mark[] {
  const cross = across(reach(s));
  return [
    ...cross.flatMap((z) => ALONG.map((x): Mark => ({ id: `across_${z}`, at: [x + GRID / 4, LINE_TOP, z] }))),
    ...ALONG.flatMap((x) => cross.map((z): Mark => ({ id: `along_${x}`, at: [x, LINE_TOP, z + GRID / 2] }))),
  ];
}

const material = (base_color: number[], roughness: number, metallic = 0): JsonObject => ({ kind: 'material@1', params: { base_color: [...base_color, 1], roughness, metallic } });
const box = (size: V3, pos: V3, mat: string, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat, ...extra });

function itemsOf(s: Scene, brakeLine: number): Record<string, JsonObject> {
  const cross = across(reach(s));
  const depth = cross[cross.length - 1]! - cross[0]!;
  const middle = (cross[cross.length - 1]! + cross[0]!) / 2;
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: s.eye, target: s.aim, fov: FOV, near: 0.1, far: 400 } },
    sky: { kind: 'sky@1', params: { top: [0.25, 0.42, 0.75, 1], low: [0.7, 0.78, 0.88, 1], ambient_top: [0.38, 0.4, 0.44], ambient_low: [0.16, 0.16, 0.16] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 2.6, color: [1, 0.97, 0.92], shadow: true }, at: { rot: [-50, -50, 0] } },
    road: material([0.2, 0.2, 0.215], 0.95),
    ice: material([0.5, 0.68, 0.8], 0.6),
    line: s.floor === 'ice' ? material([0.08, 0.2, 0.42], 0.9) : material([0.78, 0.78, 0.76], 0.9),
    amber: material([0.95, 0.55, 0.02], 0.8),
    green: material([0.02, 0.5, 0.16], 0.8),
    paint: material([0.78, 0.05, 0.03], 0.45),
    glass: material([0.03, 0.04, 0.06], 0.25),
    white: material([0.9, 0.9, 0.88], 0.5),
    rubber: material([0.025, 0.025, 0.03], 0.9),
    alloy: material([0.62, 0.64, 0.68], 0.5),
    floor: box([400, 0.2, 400], [0, -0.1, 0], s.floor),
  };
  for (const z of cross) items[`across_${z}`] = box([ALONG[ALONG.length - 1]! - ALONG[0]!, 2 * LINE_TOP, LINE_WIDTH], [0, 0, z], 'line');
  for (const x of ALONG) items[`along_${x}`] = box([LINE_WIDTH, 2 * LINE_TOP, depth], [x, 0, middle], 'line');
  items['brake_line'] = box([12, 0.02, 0.35], [0, 0, brakeLine], 'amber');
  if (s.stop !== null) items['stop_line'] = box([12, 0.02, 0.35], [0, 0, brakeLine + s.stop], 'green');
  items['print'] = box([0.02, 0.01, 0.02], [0, PATH_HEIGHT, 0], 'line');
  items['path'] = { kind: 'mark.line@1', params: { trail: { of: 'print', span: s.span, segments: 64, width: 5, taper: 0, fade: 0, window: { since: { on: { list: 'markers.cue' } } } }, paint: { fill: { role: s.floor === 'ice' ? 'ink' : 'sand' } } } };
  items['hull'] = box([1.24, 0.42, 4], [0, CENTRE_HEIGHT, 0], 'paint');
  items['cabin'] = box([1.04, 0.36, 1.5], [0, 0.38, -0.45], 'glass', { parent: 'hull' });
  items['roof'] = box([1.06, 0.05, 1.2], [0, 0.58, -0.45], 'paint', { parent: 'hull' });
  items['nose'] = box([1.26, 0.44, 0.35], [0, 0, 1.84], 'white', { parent: 'hull' });
  items['stripe'] = box([0.3, 0.02, 1.4], [0, 0.215, 1], 'white', { parent: 'hull' });
  for (const w of WHEELS) {
    items[`hub_${w}`] = box([0.3, 0.06, 0.06], [0, RADIUS, 0], 'rubber');
    items[`tyre_${w}`] = { kind: 'mark.cylinder@1', parent: `hub_${w}`, params: { size: [2 * RADIUS, 0.24, 2 * RADIUS] }, at: { rot: [0, 0, 90] }, material: 'rubber' };
    items[`rim_${w}`] = { kind: 'mark.cylinder@1', parent: `hub_${w}`, params: { size: [0.42, 0.26, 0.42] }, at: { rot: [0, 0, 90] }, material: 'alloy' };
    items[`spoke_${w}`] = box([0.28, 0.61, 0.09], [0, 0, 0], 'amber', { parent: `hub_${w}` });
  }
  return items;
}

const CAR_PARTS = new Set(['hull', 'cabin', 'roof', 'nose', 'stripe', ...WHEELS.flatMap((w) => [`hub_${w}`, `tyre_${w}`, `rim_${w}`, `spoke_${w}`])]);
export const isCar = (id: string | null): boolean => id !== null && CAR_PARTS.has(id);
export const wheelOf = (id: string | null): Wheel | null => WHEELS.find((w) => id !== null && /^(tyre|rim|spoke)_/.test(id) && id.endsWith(`_${w}`)) ?? null;
const LAID = new Set(['brake_line', 'stop_line', 'print', 'path']);
export const isLaid = (id: string | null): boolean => id !== null && LAID.has(id);
export const isFloor = (id: string | null): boolean => id === 'floor';

export interface CarState { pos: readonly number[]; linear: readonly number[]; angular: readonly number[] }
export interface View { eye: V3; aim: V3 }
export const stepOf = (s: Scene, frame: number): number => (frame * STEP_RATE) / s.fps;
export const viewAt = (s: Scene, car: CarState): View => ({
  eye: [s.eye[0] + car.pos[0]!, s.eye[1], s.eye[2] + car.pos[2]!],
  aim: [s.aim[0] + car.pos[0]!, s.aim[1], s.aim[2] + car.pos[2]!],
});

export const groundSpeed = (c: CarState): number => Math.hypot(c.linear[0]!, c.linear[2]!);
export function restStep(states: readonly CarState[]): number | null {
  const still = (c: CarState): boolean => groundSpeed(c) < 0.05 && Math.abs(c.angular[1]!) < 0.05;
  let k = states.length;
  while (k > 0 && still(states[k - 1]!)) k--;
  return k === states.length ? null : k;
}

export function sceneOf(s: Scene, states: readonly CarState[] | null): JsonObject {
  const items: JsonObject = {};
  const brakeLine = states?.[BRAKE_STEP]?.pos[2] ?? s.speed * PRE_ROLL_S;
  Object.entries(itemsOf(s, brakeLine)).forEach(([id, item], i) => { items[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }; });
  const followed = (target: string, place: (car: CarState) => V3): JsonObject => ({
    target, type: 'vec3',
    keys: Object.fromEntries(Array.from({ length: s.span * s.fps + 1 }, (_, n) => [`k${String(n).padStart(4, '0')}`, { t: (n * FLICKS) / s.fps, value: place(states![stepOf(s, n)]!), interp: 'linear' }])),
  });
  return {
    format: 1, profile: 'scene', title: s.title, description: `${s.title}: a #5985 acceptance scene.`, size: SIZE, camera: 'cam',
    transport: { span: `${s.span}s`, frame_rate: [s.fps, 1] }, requires: { modules: { scene3d: '^1' } },
    worlds: { [WORLD]: worldOf(s) }, items,
    markers: { brake: { kind: 'cue', t: `${PRE_ROLL_S}s` } },
    ...(states ? {
      channels: {
        eye: followed('items/cam/params/position', (car) => viewAt(s, car).eye),
        aim: followed('items/cam/params/target', (car) => viewAt(s, car).aim),
        print: followed('items/print/at/pos', (car) => [car.pos[0]!, PATH_HEIGHT, car.pos[2]!]),
      },
    } : {}),
  };
}
