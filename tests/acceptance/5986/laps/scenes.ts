import { ovalLine, type V3 } from '../../923/fixtures.ts';
import { rotate } from '../../251/helpers.ts';
import type { Pose } from '../../5985/engine/helpers.ts';
import { BALANCE, BIKE, CENTRE_HEIGHT, FRONT, NO_STAND, REAR, STEP_RATE, WHEEL_RADIUS, bikeBody, entry, flatWorld, type JsonObject } from './bike.ts';

export const SCENE_WORLD = 'track';
export const SIZE: [number, number] = [640, 360];
export const FIRST_FRAME = 1;
const FLICKS = 705_600_000;
const DEG = 180 / Math.PI;

export interface Scene { name: string; title: string; span: number; fps: number; follow: 'heading' | 'place'; eye: V3; aim: V3; world: JsonObject; track: JsonObject[] }

const START_LEAN = 1;
const RAMP_FROM = 60;
const RAMP_TO_N = 1900;
const RAMP_EVERY = 6;
const HELD_STEPS = 36;
const RAMP_STEPS = (RAMP_TO_N / 500) * STEP_RATE;
const ramp = (): JsonObject[] => [
  ...Array.from({ length: Math.ceil(RAMP_STEPS / RAMP_EVERY) + 1 }, (_, i) => entry(RAMP_FROM + i * RAMP_EVERY, 'drive', { force: Math.min(RAMP_TO_N, (500 * i * RAMP_EVERY) / STEP_RATE) })),
  entry(RAMP_FROM + RAMP_STEPS + HELD_STEPS, 'drive', { force: 0 }),
];

export const WHEELIE: Scene = { name: 'wheelie', title: 'A bike lifts its front wheel under power', span: 7, fps: 20, follow: 'place', eye: [-5.2, 1.3, 0.6], aim: [0, 0.75, 0.2], world: flatWorld(bikeBody({ balance: BALANCE })), track: ramp() };
export const FALL: Scene = {
  name: 'fall-at-rest', title: 'A bike with no stand falls at rest', span: 4, fps: 20, follow: 'place', eye: [1.6, 1.3, 4.6], aim: [0.2, 0.5, 0],
  world: flatWorld(bikeBody({ pos: [CENTRE_HEIGHT * Math.sin(START_LEAN / DEG), CENTRE_HEIGHT * Math.cos(START_LEAN / DEG), 0], rot: [0, 0, -START_LEAN], balance: NO_STAND })), track: [],
};
export const bends = (oval: JsonObject, track: readonly JsonObject[]): Scene => {
  const span = 20;
  const inputs = Object.fromEntries(['drive', 'steer', 'brake'].map((kind) => [kind, { kind, targets: [BIKE] }]));
  return { name: 'bends', title: 'A bike leans through the oval\'s bends', span, fps: 15, follow: 'heading', eye: [0.9, 1.9, -4.6], aim: [0, 0.7, 1], world: { ...oval, inputs }, track: track.filter((e) => Number(e['step']) < span * STEP_RATE) };
};

const material = (base_color: number[], roughness: number): JsonObject => ({ kind: 'material@1', params: { base_color: [...base_color, 1], roughness, metallic: 0 } });
const box = (size: V3, pos: V3, mat: string, more: JsonObject = {}, rot?: V3): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos, ...(rot ? { rot } : {}) }, material: mat, ...more });

function floorLines(): Record<string, JsonObject> {
  const [x0, x1, z0, z1] = [-70, 30, -50, 100];
  const out: Record<string, JsonObject> = {};
  for (let x = x0; x <= x1; x += 5) out[`along_${x}`] = box([0.08, 0.01, z1 - z0], [x + 2.5, 0, (z0 + z1) / 2], 'line');
  for (let z = z0; z <= z1; z += 5) out[`across_${z}`] = box([x1 - x0, 0.01, 0.08], [(x0 + x1) / 2, 0, z], 'line');
  return out;
}
function ovalDashes(): Record<string, JsonObject> {
  const line = ovalLine();
  return Object.fromEntries(line.flatMap((p, i) => {
    if (i % 2) return [];
    const q = line[(i + 1) % line.length]!;
    return [[`dash_${i}`, box([0.16, 0.016, 1.2], [(p[0] + q[0]) / 2, 0, (p[2] + q[2]) / 2], 'amber', {}, [0, Math.atan2(q[0] - p[0], q[2] - p[2]) * DEG, 0])]];
  }));
}

const PARTS = new Set(['hull', 'seat', 'tank', 'lamp', 'bar', 'fork', 'tail']);
const isWheel = (id: string): boolean => /^(hub|tyre|rim|spoke)_/.test(id);
export const isBike = (id: string | undefined): boolean => id !== undefined && (PARTS.has(id) || isWheel(id));

function itemsOf(s: Scene): Record<string, JsonObject> {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: s.eye, target: s.aim, fov: 50, near: 0.1, far: 400 } },
    sky: { kind: 'sky@1', params: { top: [0.25, 0.42, 0.75, 1], low: [0.7, 0.78, 0.88, 1], ambient_top: [0.38, 0.4, 0.44], ambient_low: [0.16, 0.16, 0.16] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 2.6, color: [1, 0.97, 0.92], shadow: true }, at: { rot: [-50, -50, 0] } },
    road: material([0.2, 0.2, 0.215], 0.95), line: material([0.45, 0.45, 0.46], 0.9), amber: material([0.95, 0.55, 0.02], 0.8), paint: material([0.78, 0.05, 0.03], 0.45),
    dark: material([0.04, 0.04, 0.05], 0.6), white: material([0.9, 0.9, 0.88], 0.5), rubber: material([0.025, 0.025, 0.03], 0.9), alloy: material([0.62, 0.64, 0.68], 0.5),
    ground: box([400, 0.2, 400], [0, -0.1, 0], 'road'),
    ...floorLines(), ...(s.name === 'bends' ? ovalDashes() : {}),
    hull: box([0.2, 0.34, 0.8], [0, CENTRE_HEIGHT, 0], 'paint'),
    tank: box([0.26, 0.18, 0.42], [0, 0.24, 0.18], 'paint', { parent: 'hull' }),
    seat: box([0.24, 0.09, 0.6], [0, 0.2, -0.32], 'dark', { parent: 'hull' }),
    tail: box([0.16, 0.12, 0.2], [0, 0.22, -0.68], 'white', { parent: 'hull' }),
    lamp: box([0.2, 0.2, 0.1], [0, 0.2, 0.56], 'white', { parent: 'hull' }),
    bar: box([0.7, 0.04, 0.04], [0, 0.36, 0.44], 'dark', { parent: 'hull' }),
    fork: box([0.1, 0.72, 0.08], [0, -0.1, 0.56], 'alloy', { parent: 'hull' }, [-20, 0, 0]),
  };
  for (const w of [FRONT, REAR]) {
    items[`hub_${w}`] = box([0.16, 0.05, 0.05], [0, WHEEL_RADIUS, 0], 'dark');
    items[`tyre_${w}`] = { kind: 'mark.cylinder@1', parent: `hub_${w}`, params: { size: [2 * WHEEL_RADIUS, 0.12, 2 * WHEEL_RADIUS] }, at: { rot: [0, 0, 90] }, material: 'rubber' };
    items[`rim_${w}`] = { kind: 'mark.cylinder@1', parent: `hub_${w}`, params: { size: [0.42, 0.13, 0.42] }, at: { rot: [0, 0, 90] }, material: 'alloy' };
    items[`spoke_${w}`] = box([0.14, 0.58, 0.06], [0, 0, 0], 'amber', { parent: `hub_${w}` });
  }
  return items;
}

function placed(s: Scene, at: Pose, offset: V3): V3 {
  const nose = rotate(at.rot, [0, 0, 1]);
  const yaw = s.follow === 'heading' ? Math.atan2(nose[0], nose[2]) : 0;
  const [x, y, z] = offset;
  return [at.pos[0] + x * Math.cos(yaw) + z * Math.sin(yaw), y, at.pos[2] - x * Math.sin(yaw) + z * Math.cos(yaw)];
}

export function sceneOf(s: Scene, states: readonly Pose[] | null): JsonObject {
  const items: JsonObject = {};
  Object.entries(itemsOf(s)).forEach(([id, item], i) => { items[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }; });
  const followed = (target: string, offset: V3): JsonObject => ({
    target, type: 'vec3',
    keys: Object.fromEntries(Array.from({ length: s.span * s.fps + 1 }, (_, n) => [`k${String(n).padStart(4, '0')}`, { t: (n * FLICKS) / s.fps, value: placed(s, states![(n * STEP_RATE) / s.fps]!, offset), interp: 'linear' }])),
  });
  const outputs: JsonObject = { hull: { from: BIKE, read: 'pose', to: 'items/hull/at' } };
  for (const w of [FRONT, REAR]) outputs[`hub_${w}`] = { from: `${BIKE}#${w}`, read: 'pose', to: `items/hub_${w}/at` };
  return {
    format: 1, profile: 'scene', title: s.title, description: `${s.title}: a #5986 acceptance scene.`, size: SIZE, camera: 'cam',
    transport: { span: `${s.span}s`, frame_rate: [s.fps, 1] }, requires: { modules: { scene3d: '^1' } },
    worlds: { [SCENE_WORLD]: { ...s.world, outputs } }, items,
    ...(states ? { channels: { eye: followed('items/cam/params/position', s.eye), aim: followed('items/cam/params/target', s.aim) } } : {}),
  };
}
