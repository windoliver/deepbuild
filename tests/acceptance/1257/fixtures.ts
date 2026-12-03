import { DOC, FOLLOW, depthOf, focalOf, project, secondsOf, type Box, type Frame, type JsonObject, type Pose, type Size, type V3 } from './helpers.ts';

export const SPEED = 12;
export const CIRCLE = 50;
export const OMEGA = SPEED / CIRCLE;
export const HALF = 1;
export const BOUNDING_RADIUS = Math.sqrt(3) * HALF;
export const RADII = [3, 8, 20] as const;
export const DISTANCE = { close: RADII[0] * BOUNDING_RADIUS, mid: RADII[1] * BOUNDING_RADIUS, wide: RADII[2] * BOUNDING_RADIUS } as const;
export const EASE = 0.55;
export const CLEAR = 0.25;
export const ORBIT = { azimuth: 30, elevation: 25, distance: 120 } as const;
export const FOV = 40;
export const FRAME: Size = [960, 540];
export const BRIDGE_HEIGHT = 6;
export const DECK: Box = { item: 'bridge', min: [-8, BRIDGE_HEIGHT, 20], max: [8, BRIDGE_HEIGHT + 1, 80] };
export const GROUND: Box = { item: 'road', min: [-200, 0, -200], max: [200, 0, 200] };
export const UNDER_BRIDGE_AT = Math.PI / 2 / OMEGA;

export const truckCenter = (t: number): V3 => [CIRCLE * Math.cos(OMEGA * t), HALF, CIRCLE * Math.sin(OMEGA * t)];
export const truckBox = (t: number): Box => {
  const c = truckCenter(t);
  return { item: 'truck', min: [c[0] - HALF, 0, c[2] - HALF], max: [c[0] + HALF, 2 * HALF, c[2] + HALF] };
};

const ordered = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }]));
const lit = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.8, double_sided: true } });
const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 35, 0] } };
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.55, 0.65, 0.8, 1], low: [0.8, 0.82, 0.85, 1], ambient_top: [0.5, 0.5, 0.5], ambient_low: [0.35, 0.35, 0.35] } };
const slab = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'slab@1', role: 'part', params: { size }, at: { pos }, material });

export interface CameraAt { target: V3; azimuth: number; elevation: number; distance: number }
export interface Options { size?: Size; span?: string; bridge?: boolean; lift?: boolean; camera?: CameraAt }
export interface Fixture { id: string; size: Size; document: JsonObject }
export function circling(n: number, o: Options = {}): Fixture {
  const size = o.size ?? FRAME;
  const cam = o.camera ?? { target: [0, HALF, 0] as V3, ...ORBIT };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: cam.target, orbit: { azimuth: cam.azimuth, elevation: cam.elevation, distance: cam.distance }, fov: FOV, near: 0.1, far: 2000 } },
    sky: SKY, sun: SUN, asphalt: lit([0.25, 0.25, 0.27]), paint: lit([0.8, 0.3, 0.15]), concrete: lit([0.62, 0.6, 0.55]),
    road: { kind: 'plate@1', params: { grid: [1, 1], size: [GROUND.max[0] - GROUND.min[0], GROUND.max[2] - GROUND.min[2]] }, material: 'asphalt' },
    truck: slab([2 * HALF, 2 * HALF, 2 * HALF], [CIRCLE, 0, 0], 'paint'),
    ...(o.bridge ? { bridge: slab([DECK.max[0] - DECK.min[0], 1, DECK.max[2] - DECK.min[2]], [0, BRIDGE_HEIGHT, (DECK.min[2] + DECK.max[2]) / 2], 'concrete') } : {}),
    ...(o.lift ? { sign: slab([1, 1, 1], [0, 0, -10], 'concrete') } : {}),
  };
  const drivers: JsonObject = {
    around_x: { target: 'items/truck/at/pos/0', expr: `${CIRCLE} * cos(${OMEGA} * t)`, vars: { t: 'time' } },
    around_z: { target: 'items/truck/at/pos/2', expr: `${CIRCLE} * sin(${OMEGA} * t)`, vars: { t: 'time' } },
    ...(o.lift ? { raise: { target: 'items/sign/at/pos/1', expr: 'h', vars: { h: 'controls/lift/value' } } } : {}),
  };
  const document: JsonObject = {
    format: 1, id: DOC(n), profile: 'scene', title: o.bridge ? 'A truck circling under a bridge' : 'A truck circling a 50 m ring road',
    description: 'A fixture of the camera follow acceptance tests: a 2 m cube driving a 50 m circle at 12 m/s.', size, seed: 1257, camera: 'cam',
    transport: { span: o.span ?? '40s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', input: '^1', motion: '^1' } },
    items: ordered(items), drivers,
    controls: {
      [FOLLOW]: { kind: 'press', class: 'viewer', label: 'Ride along', role: 'button', verb: 'camera.follow', follow: { distance: 'mid', radii: [...RADII], ease: EASE, clear: CLEAR } },
      ...(o.lift ? { lift: { kind: 'slider', class: 'document', label: 'Lift', role: 'slider', range: [0, 2], default: 0, increment: 0.5 } } : {}),
    },
  };
  return { id: DOC(n), size, document };
}

export function settle(residual: number): number {
  let lo = 0;
  let hi = 20;
  for (let k = 0; k < 200; k++) {
    const x = (lo + hi) / 2;
    if ((1 + x) * Math.exp(-x) > residual) lo = x; else hi = x;
  }
  return (lo + hi) / 2 / EASE;
}
export function springStep(change: number, h: number, residual: number): number {
  const w = settle(residual);
  const f = (t: number): number => (1 + w * t) * Math.exp(-w * t);
  let most = 0;
  for (let k = 0; k <= 4000; k++) {
    const t = (k / 4000) * 4 * EASE;
    most = Math.max(most, f(t) - f(t + h));
  }
  return Math.abs(change) * most;
}

export function offCenterPx(f: Frame, size: Size): number {
  const p = project(f.pose, size, truckCenter(secondsOf(f.t)));
  return p ? Math.hypot(p[0] - size[0] / 2, p[1] - size[1] / 2) : Infinity;
}
export function radiusPx(f: Frame, size: Size): number {
  const c = truckCenter(secondsOf(f.t));
  return (focalOf(f.pose, size) * BOUNDING_RADIUS) / depthOf(f.pose, c);
}
export const midRadiusPx = (pose: Pose, size: Size): number => (focalOf(pose, size) * BOUNDING_RADIUS) / DISTANCE.mid;
