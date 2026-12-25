import { LOOK, forGpu } from '../524/helpers.ts';
import { HALF, RADIUS as WHEEL_RADIUS, RATE as WORLD_RATE, SETTLED_Y, WHEEL_NAMES } from '../251/helpers.ts';
import { CAR, GATE_NAMES, HALF_HEIGHT, RADIUS, REGIONS, TOWN, WALKER, centreOf, halfOf, loopLine, townWorld, type Box3, type JsonObject, type Vec3 } from '../5979/fixtures.ts';
import { anchorAt, type Posed, type Sitter } from '../5979/helpers.ts';

export { WORLD_RATE };
export type Size = [number, number];
export const STILL: Size = [960, 540];
export const RECORDING: Size = [480, 270];
export const CANVAS_FPS = 60;
export const RECORDING_FPS = 12;
export const STEPS_A_FRAME = WORLD_RATE / CANVAS_FPS;
export const STEPS_A_PICTURE = WORLD_RATE / RECORDING_FPS;

const FLICKS = 705_600_000;
const STILL_FROM: Vec3 = [3.4, 2.2, 7.2];
const FOLLOW_FROM: Vec3 = [5.5, 4, -7.5];
const FOLLOW_HEIGHT = 1;
const FOLLOW_CALM = WORLD_RATE / 2;
const PAINT = 0.02;

export interface Shot { position: Vec3; target: Vec3 }
export interface View { shot: Shot; channels?: JsonObject }

const lit = (color: Vec3, roughness = 0.8): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness, metallic: 0 } });
const box = (size: Vec3, pos: Vec3, material: string, more: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material, ...more });
const ball = (radius: number, pos: Vec3, material: string, parent: string): JsonObject =>
  ({ kind: 'mark.sphere@1', params: { size: [2 * radius, 2 * radius, 2 * radius] }, at: { pos }, material, parent });

const PAINTS: Record<string, JsonObject> = {
  field: lit([0.33, 0.38, 0.3], 0.95), chalk: lit([0.82, 0.82, 0.76]), gate_paint: lit([0.62, 0.56, 0.4]), stop_paint: lit([0.36, 0.48, 0.66]), goal_paint: lit([0.86, 0.66, 0.2]),
  coat: lit([0.86, 0.32, 0.12]), skin: lit([0.95, 0.76, 0.6]), shell: lit([0.12, 0.3, 0.6], 0.5), trim: lit([0.16, 0.18, 0.22]), tyre: lit([0.05, 0.05, 0.06], 0.9), hub: lit([0.7, 0.72, 0.75], 0.5),
};

const painted = (region: Box3, material: string): JsonObject => {
  const [half, centre] = [halfOf(region), centreOf(region)];
  return box([2 * half[0], PAINT, 2 * half[2]], [centre[0], PAINT / 2, centre[2]], material);
};
function loopDashes(): Record<string, JsonObject> {
  const line = loopLine();
  return Object.fromEntries(line.flatMap((a, k): [string, JsonObject][] => {
    if (k % 3) return [];
    const b = line[(k + 1) % line.length]!;
    const yaw = (Math.atan2(b[0] - a[0], b[2] - a[2]) * 180) / Math.PI;
    const dash = box([0.15, PAINT, 1.4], [(a[0] + b[0]) / 2, PAINT, (a[2] + b[2]) / 2], 'chalk');
    return [[`dash_${k}`, { ...dash, at: { ...(dash['at'] as JsonObject), rot: [0, yaw, 0] } }]];
  }));
}
function characterItems(): Record<string, JsonObject> {
  return {
    torso: { kind: 'mark.cylinder@1', params: { size: [2 * RADIUS, 2 * HALF_HEIGHT, 2 * RADIUS] }, material: 'coat' },
    head: ball(RADIUS, [0, HALF_HEIGHT, 0], 'skin', 'torso'),
    feet: ball(RADIUS, [0, -HALF_HEIGHT, 0], 'coat', 'torso'),
  };
}
function carItems(): Record<string, JsonObject> {
  const on = { parent: 'chassis' };
  const wheels = WHEEL_NAMES.flatMap((n): [string, JsonObject][] => [
    [`hub_${n}`, { kind: 'mark.box@1', params: { size: [0.27, 0.12, 0.12] }, material: 'hub' }],
    [`tyre_${n}`, { kind: 'mark.cylinder@1', parent: `hub_${n}`, params: { size: [2 * WHEEL_RADIUS, 0.25, 2 * WHEEL_RADIUS] }, at: { rot: [0, 0, 90] }, material: 'tyre' }],
  ]);
  return {
    chassis: { kind: 'mark.box@1', params: { size: HALF.map((h) => 2 * h) }, material: 'shell' },
    tub: box([1.5, 0.3, 1.7], [0, -0.28, 0], 'trim', on),
    bonnet: box([1.4, 0.18, 0.9], [0, 0.24, 0.98], 'shell', on),
    boot: box([1.4, 0.22, 0.85], [0, 0.26, -1], 'shell', on),
    seat_back: box([1.3, 0.55, 0.12], [0, 0.42, -0.42], 'trim', on),
    ...Object.fromEntries(wheels),
  };
}

export function townScene(name: string, seconds: number, view: View): JsonObject {
  const world = townWorld({ on: false });
  const poseTo = (from: string, item: string): JsonObject => ({ from, read: 'pose', to: `items/${item}/at` });
  const outputs = {
    torso: poseTo(WALKER, 'torso'), chassis: poseTo(CAR, 'chassis'),
    ...Object.fromEntries(WHEEL_NAMES.map((n) => [`hub_${n}`, poseTo(`${CAR}#${n}`, `hub_${n}`)])),
  };
  const ground = (world['bodies'] as Record<string, JsonObject>)['ground']!['pose'] as JsonObject;
  const { half } = (world['shapes'] as Record<string, JsonObject>)['ground'] as { half: Vec3 };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: view.shot.position, target: view.shot.target, fov: 50, near: 0.1, far: 400 } },
    sky: { kind: 'sky@1', params: { top: [0.35, 0.5, 0.75, 1], low: [0.75, 0.82, 0.9, 1], ambient_top: [0.35, 0.4, 0.45], ambient_low: [0.15, 0.15, 0.15] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 2.4, color: [1, 0.97, 0.92], shadow: true, shadow_far: 80 }, at: { rot: [-50, 30, 0] } },
    ...PAINTS,
    ground: box(half.map((h) => 2 * h) as Vec3, ground['pos'] as Vec3, 'field'),
    ...Object.fromEntries(GATE_NAMES.map((g) => [`pad_${g}`, painted(REGIONS[g]!, 'gate_paint')])),
    pad_stop: painted(REGIONS['stop']!, 'stop_paint'), pad_goal: painted(REGIONS['goal']!, 'goal_paint'),
    ...loopDashes(), ...carItems(), ...characterItems(),
  };
  const ordered = Object.fromEntries(Object.entries(items).map(([id, item], i) => [id, { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }]));
  return {
    format: 1, profile: 'scene', title: name, description: `${name}: the walker bot's run in the town of #5979.`, size: STILL, camera: 'cam',
    transport: { span: `${seconds}s`, frame_rate: [CANVAS_FPS, 1] }, requires: { modules: { scene3d: '^1' } },
    worlds: { [TOWN]: { ...world, outputs } }, ...(view.channels ? { channels: view.channels } : {}), items: ordered,
  };
}

export const besideTheCar = (walker: Posed, car: Posed): View => ({
  shot: { position: anchorAt(car, STILL_FROM), target: [0, 1, 2].map((k) => (walker.pos[k]! + car.pos[k]!) / 2) as Vec3 },
});

function calmed(walker: Sitter[], step: number): Vec3 {
  const near = walker.slice(Math.max(0, step - FOLLOW_CALM), step + FOLLOW_CALM + 1);
  const mean = (axis: 0 | 2): number => near.reduce((sum, w) => sum + w.pos[axis], 0) / near.length;
  return [mean(0), FOLLOW_HEIGHT, mean(2)];
}
export function followingTheWalker(walker: Sitter[], pictures: number): View {
  const aims = Array.from({ length: pictures }, (_, f) => calmed(walker, f * STEPS_A_PICTURE));
  const from = (aim: Vec3): Vec3 => aim.map((v, k) => v + FOLLOW_FROM[k]!) as Vec3;
  const keyed = (field: 'position' | 'target', points: Vec3[]): [string, JsonObject][] => [0, 1, 2].map((axis) => [`cam_${field}_${axis}`, {
    target: `items/cam/params/${field}/${axis}`, type: 'f32',
    keys: Object.fromEntries(points.map((p, f) => [`k${f}`, { t: (f * FLICKS) / RECORDING_FPS, value: p[axis]!, interp: 'linear' }])),
  }]);
  return { shot: { position: from(aims[0]!), target: aims[0]! }, channels: Object.fromEntries([...keyed('position', aims.map(from)), ...keyed('target', aims)]) };
}

export const headAndFeet = (walker: Posed): Vec3[] => [1, -1].map((side) => anchorAt(walker, [0, side * (HALF_HEIGHT + RADIUS), 0]));
export const carCorners = (car: Posed): Vec3[] =>
  [-1, 1].flatMap((x) => [-SETTLED_Y, HALF[1]].flatMap((y) => [-1, 1].map((z) => anchorAt(car, [x * HALF[0], y, z * HALF[2]]))));

export const stillCall = (doc: string, step: number, project: Vec3[], track: JsonObject[]): JsonObject => ({
  call: 'view3d', look: LOOK, doc, size: STILL, fps: CANVAS_FPS, from: step / STEPS_A_FRAME, frames: 1, capture: [step / STEPS_A_FRAME], targets: ['final'], project, tracks: { [TOWN]: track },
});
export const recordingCall = (doc: string, pictures: number, track: JsonObject[]): JsonObject => ({
  call: 'view3d', look: LOOK, doc, size: RECORDING, fps: RECORDING_FPS, from: 0, frames: pictures, capture: 'every', targets: ['final'], tracks: { [TOWN]: track },
});
export const asHeld = (scene: JsonObject): JsonObject => forGpu(scene, String(scene['title']));
