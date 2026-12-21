import { project } from '../484/helpers.ts';
import {
  G, RATE, REAR, STEP, WHEEL_NAMES, box, world, type JsonObject, type State, type VehicleState, type WheelName,
} from '../251/helpers.ts';
import { LOOK } from '../524/helpers.ts';

export type V3 = [number, number, number];
export type Floor = 'tarmac' | 'ice';
export interface Take { name: string; what: string; floor: Floor; speed: number; inputs: JsonObject[]; locks: WheelName[]; steps: number }

export const FPS = 24;
export const STEPS_A_FRAME = RATE / FPS;
const LAUNCHED = 120;
export const FILMED = 150;
export const BRAKED = 240;
export const LOCKED_BY = BRAKED + 30;
const AT_REST = 0.05;
const HELD_STILL = 120;

const entry = (step: number, kind: string, data: JsonObject): JsonObject => ({ step, kind, target: 'car', data });
export const TAKES: Take[] = [
  { name: 'handbrake-turn', what: 'the handbrake turn', floor: 'tarmac', speed: 20, inputs: [entry(BRAKED, 'steer', { angle: 5 }), entry(BRAKED, 'handbrake', { force: 20_000 })], locks: REAR, steps: BRAKED + 1320 },
  { name: 'lockup', what: 'the lockup', floor: 'tarmac', speed: 20, inputs: [entry(BRAKED, 'brake', { force: 20_000 })], locks: WHEEL_NAMES, steps: BRAKED + 720 },
  { name: 'lockup-on-ice', what: 'the lockup on the ice floor', floor: 'ice', speed: 10, inputs: [entry(BRAKED, 'brake', { force: 20_000 })], locks: WHEEL_NAMES, steps: BRAKED + 2160 },
];
export const trackOf = (take: Take): JsonObject[] => [entry(LAUNCHED, 'launch', { linear: [0, 0, take.speed] }), ...take.inputs];

const CENTRE_Y = 0.5;
const RADIUS = 0.3;
const REST = 0.3;
const MOUNT_Y = REST - G / (2 * Math.PI * 2) ** 2 + RADIUS - CENTRE_Y;
const AT: Record<WheelName, V3> = { fl: [0.8, MOUNT_Y, 1.25], fr: [-0.8, MOUNT_Y, 1.25], rl: [0.8, MOUNT_Y, -1.25], rr: [-0.8, MOUNT_Y, -1.25] };
const wheel = (name: WheelName): JsonObject => ({
  at: AT[name], radius: RADIUS, suspension: { rest: REST, travel: 0.2, hz: 2, damping_ratio: 0.3 }, grip: 1, tyre: { slide: 0.8 }, contact_material: 'rubber',
  ...(REAR.includes(name) ? { drives: true, handbrake: true } : { steers: true }),
});
const FRICTION: Record<Floor, number> = { tarmac: 1, ice: 0.1 };

export function worldOf({ floor, speed }: Take): JsonObject {
  const input = (kind: string): JsonObject => ({ kind, targets: ['car'] });
  return world({
    contact_materials: { rubber: { friction: 0.5, density: 1000 }, [floor]: { friction: 0.5, density: 1000 }, shell: { friction: 0.5, density: 1000 } },
    contact_pairs: [{ between: ['rubber', floor], friction: FRICTION[floor] }],
    shapes: { floor: box([200, 0.5, 200]), chassis: box([0.9, 0.25, 2]) },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: floor }], pose: { pos: [0, -0.5, 0] } },
      car: {
        kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], mass: 1000, sleep: false, pose: { pos: [0, CENTRE_Y, 0] },
        velocity: { linear: [0, 0, speed] }, vehicle: { wheels: Object.fromEntries(WHEEL_NAMES.map((n) => [n, wheel(n)])) },
      },
    },
    inputs: Object.fromEntries(['launch', 'steer', 'brake', 'handbrake'].map((kind) => [kind, input(kind)])),
  });
}
export const bakeOf = (take: Take, w: JsonObject, track: JsonObject[]): JsonObject =>
  ({ call: 'bake', world: w, track, steps: take.steps, frame_rate: `${RATE}/1`, read: ['car'] });

export const alongGround = (s: State): number => Math.hypot(s.linear[0]!, s.linear[2]!);
export const travelled = (a: State, b: State): number => Math.hypot(b.pos[0]! - a.pos[0]!, b.pos[2]! - a.pos[2]!);
export const spinRates = (v: VehicleState): Record<WheelName, number> => Object.fromEntries(v.wheels.map((w) => [w.name, w.spinRate])) as Record<WheelName, number>;

export interface Film { from: number; frames: number; stopped: number; states: State[] }
export function filmOf(states: State[]): Film | null {
  const moving = states.findLastIndex((s) => alongGround(s) > AT_REST);
  const stopped = moving + 1;
  const last = Math.ceil((stopped + HELD_STILL) / STEPS_A_FRAME);
  const from = FILMED / STEPS_A_FRAME;
  return last * STEPS_A_FRAME < states.length ? { from, frames: last - from + 1, stopped, states } : null;
}
export const stateAt = (film: Film, frame: number): State => film.states[frame * STEPS_A_FRAME]!;
const filmed = (film: Film): State[] => Array.from({ length: film.frames }, (_, i) => stateAt(film, film.from + i));

export type View = 'beside' | 'course';
export const VIEWS: Record<View, { size: [number, number]; fov: number; far: number }> = { beside: { size: [800, 350], fov: 40, far: 60 }, course: { size: [800, 220], fov: 30, far: 600 } };
export interface Camera { position: V3; target: V3; fov: number; size: [number, number] }
const BESIDE: V3 = [-9.5, 5, 4.5];
const RAISED = (35 * Math.PI) / 180;
const EDGE = 0.04;

function besideAt(s: State): Camera {
  const [x, , z] = s.pos as V3;
  const { size, fov } = VIEWS.beside;
  return { size, fov, position: [x + BESIDE[0], BESIDE[1], z + BESIDE[2]], target: [x, CENTRE_Y, z] };
}
function overCourse(film: Film): Camera {
  const { size, fov } = VIEWS.course;
  const span = (axis: 0 | 2): [number, number] => { const v = filmed(film).map((s) => s.pos[axis]!); return [Math.min(...v), Math.max(...v)]; };
  const middle = (axis: 0 | 2): number => (span(axis)[0] + span(axis)[1]) / 2;
  const target: V3 = [middle(0), CENTRE_Y, middle(2)];
  const reach = filmed(film).flatMap(({ pos }) => [-2.3, 2.3].flatMap((dx) => [0, 1.2].flatMap((y) => [-2.3, 2.3].map((dz): V3 => [pos[0]! + dx, y, pos[2]! + dz]))));
  const from = (distance: number): Camera => ({ size, fov, target, position: [target[0] - distance * Math.cos(RAISED), target[1] + distance * Math.sin(RAISED), target[2]] });
  const holds = (camera: Camera): boolean => reach.every((p) => {
    const [x, y, depth] = project(camera, p);
    return depth > 0 && x > EDGE * size[0] && x < (1 - EDGE) * size[0] && y > EDGE * size[1] && y < (1 - EDGE) * size[1];
  });
  let distance = 10;
  while (!holds(from(distance))) distance *= 1.02;
  return from(distance);
}
export const cameraOf = (film: Film, view: View): ((frame: number) => Camera) => {
  if (view === 'beside') return (frame) => besideAt(stateAt(film, frame));
  const over = overCourse(film);
  return () => over;
};

const material = (rgb: V3, shadow = 'auto'): JsonObject => ({ kind: 'material@1', params: { base_color: [...rgb, 1], metallic: 0, roughness: 0.9, specular_level: 0, shadow } });
const FLOORS: Record<Floor, { ground: V3; line: V3 }> = {
  tarmac: { ground: [0.2, 0.2, 0.21], line: [0.75, 0.75, 0.72] },
  ice: { ground: [0.5, 0.72, 0.85], line: [0.06, 0.2, 0.45] },
};
const LINES_EVERY = 5;
const slab = (size: V3, pos: V3, paint: string, parent?: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: paint, ...(parent ? { parent } : {}) });

function lines(film: Film): Record<string, JsonObject> {
  const path = filmed(film);
  const start = film.states[BRAKED]!.pos[2]!;
  const stripes = (axis: 0 | 2, origin: number): number[] => {
    const v = path.map((s) => (s.pos[axis]! - origin) / LINES_EVERY);
    const [from, to] = [Math.floor(Math.min(...v)) - 1, Math.ceil(Math.max(...v)) + 1];
    return Array.from({ length: to - from + 1 }, (_, i) => origin + (from + i) * LINES_EVERY);
  };
  const [xs, zs] = [stripes(0, 0), stripes(2, start)];
  const [width, length] = [xs.at(-1)! - xs[0]!, zs.at(-1)! - zs[0]!];
  const [midX, midZ] = [xs[0]! + width / 2, zs[0]! + length / 2];
  return {
    ...Object.fromEntries(zs.map((z, i) => [`line_across_${i}`, slab([width, 0.02, 0.14], [midX, 0, z], 'line')])),
    ...Object.fromEntries(xs.map((x, i) => [`line_along_${i}`, slab([0.14, 0.02, length], [x, 0, midZ], 'line')])),
    line_brake: slab([width, 0.03, 0.5], [midX, 0, start], 'brake_mark'),
  };
}

const CAR: Record<string, JsonObject> = {
  car_body: slab([1.28, 0.36, 4], [0, 0, 0], 'paint'),
  car_cabin: slab([1.12, 0.4, 1.7], [0, 0.38, -0.45], 'glass', 'car_body'),
  car_nose: slab([1.3, 0.14, 0.3], [0, 0.12, 1.9], 'white', 'car_body'),
  ...Object.fromEntries(WHEEL_NAMES.flatMap((n) => [
    [`car_hub_${n}`, { kind: 'mark.box@1', params: { size: [0.04, 0.04, 0.04] }, material: 'tyre' }],
    [`car_tyre_${n}`, { kind: 'mark.cylinder@1', parent: `car_hub_${n}`, params: { size: [2 * RADIUS, 0.26, 2 * RADIUS] }, at: { rot: [0, 0, 90] }, material: 'tyre' }],
    [`car_spoke_${n}`, slab([0.3, 0.31, 0.1], [0, 0.155, 0], 'white', `car_hub_${n}`)],
  ])),
};

export function sceneOf(take: Take, film: Film, view: View, w: JsonObject): JsonObject {
  const camera = cameraOf(film, view);
  const first = camera(film.from);
  const shown = Array.from({ length: film.frames }, (_, i) => film.from + i);
  const follows = (field: 'position' | 'target'): JsonObject => ({
    target: `items/cam/params/${field}`, type: 'vec3',
    keys: Object.fromEntries(shown.map((frame) => [`k${String(frame).padStart(4, '0')}`, { t: frame * STEPS_A_FRAME * STEP, value: camera(frame)[field], interp: 'linear' }])),
  });
  const { ground, line } = FLOORS[take.floor];
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: first.position, target: first.target, fov: first.fov, near: 1, far: VIEWS[view].far } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.4, 0.55, 1], low: [0.6, 0.65, 0.7, 1], ambient_top: [0.5, 0.53, 0.58], ambient_low: [0.25, 0.25, 0.25] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 2.6, color: [1, 0.97, 0.92], shadow: true }, at: { rot: [-52, -35, 0] } },
    ground: material(ground, 'none'), line: material(line, 'none'), brake_mark: material([0.75, 0.04, 0.04], 'none'),
    paint: material([0.9, 0.27, 0.02]), glass: material([0.03, 0.05, 0.09]), white: material([0.9, 0.9, 0.88]), tyre: material([0.015, 0.015, 0.017]),
    floor: { kind: 'plate@1', params: { grid: [1, 1], size: [400, 400] }, material: 'ground' },
    ...lines(film), ...CAR,
  };
  const outputs = Object.fromEntries([
    ['body', { from: 'car', read: 'pose', to: 'items/car_body/at' }],
    ...WHEEL_NAMES.map((n) => [`hub_${n}`, { from: `car#${n}`, read: 'pose', to: `items/car_hub_${n}/at` }]),
  ]) as JsonObject;
  return {
    format: 1, id: `${take.name}-${view}`, profile: 'scene', title: take.what, description: `${take.what}, seen ${view === 'beside' ? 'from beside the car' : 'over its whole course'}.`,
    size: first.size, camera: 'cam', transport: { span: `${take.steps / RATE}s`, frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1' } },
    layers: { main: { writer: 'agent:sess-5985', title: 'main', order: 'a0' } }, worlds: { road: { ...w, outputs } },
    ...(view === 'beside' ? { channels: { cam_position: follows('position'), cam_target: follows('target') } } : {}),
    items: Object.fromEntries(Object.entries(items).map(([id, item], i) => [id, { id, name: id, order: `a${String(i).padStart(3, '0')}`, layer: 'main', ...item }])),
  };
}
export const drawCall = (doc: string, film: Film, view: View, track: JsonObject[]): JsonObject => ({
  call: 'view3d', look: LOOK, doc, size: VIEWS[view].size, fps: FPS, from: film.from, frames: film.frames, capture: 'every', targets: ['final', 'ids'], tracks: { road: track },
});
