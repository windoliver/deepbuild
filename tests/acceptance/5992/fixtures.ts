import { carWorld, kart, SETTLED_Y, type JsonObject } from '../251/helpers.ts';

export type { JsonObject };
export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];
export interface Box3 { min: V3; max: V3 }

export const AC = {
  1: '#5992.28383a97', 2: '#5992.d8dcea15', 3: '#5992.95ca0f8e', 4: '#5992.6f1aec22', 5: '#5992.cab3ffc6', 6: '#5992.7ef0f1a4', 7: '#5992.71adc2c9',
} as const;

export const SEED = 5992;
export const RATE = 60;
export const RUNS = 20;
export const SPAN = 150;
export const G = 9.81;
export const FULL = 64;
export const THROTTLE_ACCEL = 4;
export const BRAKE_ACCEL = 8;
export const COAST_DRAG = 1;
export const TOP_SPEED = 30;
export const YAW_RATE = 60;
export const PITCH_RATE = 30;
export const ROLL_RATE = 90;
export const TURN_ACCEL = 12;
export const BANK_LIMIT = Math.atan(TURN_ACCEL / G);

export const CRAFT = 'craft';
export const LINE = 'line';
export const CRATE = 'crate';
export const PAD = 'pad';
export const POS = `${CRAFT}.pos`;
export const ROT = `${CRAFT}.rot`;
export const SPEED = `${CRAFT}.speed`;
export const BANK = `${CRAFT}.bank`;
export const THROTTLE_INDEX = 0;
export const BRAKE_INDEX = 1;

export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: { throttle: { keys: ['KeyW'], pad: ['r2'] }, brake: { keys: ['KeyS'], pad: ['l2'] } },
    contexts: { fly: ['throttle', 'brake'] },
    sticks: { left: { dead_zone: 0 }, right: { dead_zone: 0 } },
  },
};

export const R = 25;
export const STRAIGHT = 60;
export const RISE = 30;
export const EASE = 8;
export const HELIX_RADIUS = (R * R + (RISE / Math.PI) ** 2) / R;
const LAP = 2 * STRAIGHT + 2 * Math.PI * R;
const round6 = (p: number[]): V3 => p.map((v) => Math.round(v * 1e6) / 1e6) as V3;

export function courseLine(rise: number): V3[] {
  const slope = rise / (Math.PI * R);
  const ramp = (x: number): number => (x <= 0 ? 0 : x < 2 * EASE ? (x * x) / (4 * EASE) : x - EASE);
  const [up0, up1, down0, down1] = [STRAIGHT, STRAIGHT + Math.PI * R, 2 * STRAIGHT + Math.PI * R, LAP];
  const climbed = (s: number, from: number, to: number): number => slope * (ramp(s - from + EASE) - ramp(s - to + EASE));
  const height = (s: number): number => (s < EASE ? rise - climbed(s + LAP, down0, down1) : climbed(s, up0, up1) - climbed(s, down0, down1));
  const n = Math.round(LAP / 0.25);
  return Array.from({ length: n }, (_, i) => {
    const s = (LAP * i) / n;
    if (s < up0) return round6([0, height(s), s]);
    if (s < up1) { const t = (s - up0) / R; return round6([R - R * Math.cos(t), height(s), STRAIGHT + R * Math.sin(t)]); }
    if (s < down0) return round6([2 * R, height(s), STRAIGHT - (s - up1)]);
    const t = (s - down0) / R;
    return round6([R + R * Math.cos(t), height(s), -R * Math.sin(t)]);
  });
}

export const RAMP_SLOPE = 0.25;
export function rampLine(): V3[] {
  const y = (z: number): number => RAMP_SLOPE * z;
  const corners: V3[] = [[0, y(-20), -20], [0, y(100), 100], [80, y(100), 100], [80, y(-20), -20]];
  return corners.flatMap((a, k) => {
    const b = corners[(k + 1) % corners.length]!;
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.25);
    return Array.from({ length: n }, (_, i) => round6(a.map((v, j) => v + ((b[j]! - v) * i) / n)));
  });
}

const cube = (c: V3): Box3 => ({ min: c.map((v) => v - 4) as V3, max: c.map((v) => v + 4) as V3 });
export const GATE_NAMES = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8'];
export function courseGates(rise: number): Record<string, Box3> {
  const t = (5 * Math.PI) / 6;
  return {
    g1: cube([0, 0, 20]), g2: cube([0, 0, 45]), g3: cube([R, rise / 2, STRAIGHT + R]),
    g4: cube([2 * R, rise, 40]), g5: cube([2 * R, rise, 15]), g6: cube([R, rise / 2, -R]),
    g7: cube(round6([R + R * Math.cos(t), rise / 6, -R * Math.sin(t)])), g8: cube([0, 0, 5]),
  };
}
export const CLIMB_GATES = courseGates(RISE);
export const LEVEL_GATES = courseGates(0);
export const RAMP_G1 = cube([0, 8, 32]);
export const RAMP_GATES: Record<string, Box3> = { g1: RAMP_G1 };

export type Course = 'climb' | 'level' | 'ramp';
export const lineOf = (c: Course): V3[] => (c === 'climb' ? courseLine(RISE) : c === 'level' ? courseLine(0) : rampLine());

export interface Start { pos: V3; yaw: number; speed: number }
export const COURSE_START: Start = { pos: [0, 0, 0], yaw: 0, speed: 0 };
export const BANKING_START: Start = { pos: [0, 0, 0], yaw: 0, speed: 10 };
export const TURNED_START: Start = { pos: [2, 0, 0], yaw: -90, speed: 8 };

export type Kind = 'yawing' | 'banking' | 'rider';

export function curveItem(points: V3[]): JsonObject {
  return { kind: 'curve@1', params: { points, ids: points.map((_, k) => k), closed: true, mode: 'linear' } };
}
export const crateItem = (): JsonObject => ({ kind: 'mark.box@1', params: { size: [8, 8, 8] }, visible: false });
export const kartWorld = (): JsonObject => carWorld(kart([0, SETTLED_Y, -40]));

const actions = (kind: Kind): JsonObject => ({
  throttle: { control: PAD, action: 'throttle', args: 'none' },
  brake: { control: PAD, action: 'brake', args: 'none' },
  ...(kind === 'yawing' ? { yaw: { control: PAD, action: 'left', args: 'stick' } } : {}),
  ...(kind === 'banking' ? { roll: { control: PAD, action: 'left', args: 'stick' } } : {}),
  ...(kind === 'rider' ? {} : { pitch: { control: PAD, action: 'right', args: 'stick' } }),
});
export const rowsOf = (kind: Kind): number => Object.keys(actions(kind)).length;

export interface FormOf { rot?: string; beside?: 'vehicle' }
export function craftForm(kind: Kind, gates: Record<string, Box3>, o: FormOf = {}): JsonObject {
  return {
    units: { pos: POS, rot: o.rot ?? ROT, speed: SPEED, alive: `${CRAFT}.alive`, self: 0 },
    regions: gates as unknown as JsonObject,
    throttle: 'throttle', brake: 'brake',
    ...(kind === 'yawing' ? { yaw: { action: 'yaw', rate: YAW_RATE } } : {}),
    ...(kind === 'banking' ? { roll: { action: 'roll', rate: ROLL_RATE } } : {}),
    ...(kind === 'rider' ? {} : { pitch: { action: 'pitch', rate: PITCH_RATE } }),
    turn_accel: TURN_ACCEL,
  };
}
export function vehicleForm(gates: Record<string, Box3>): JsonObject {
  return {
    units: { pos: POS, yaw: BANK, speed: SPEED, alive: `${CRAFT}.alive`, self: 0 },
    body: 'kart', regions: gates as unknown as JsonObject,
    throttle: 'throttle', brake: 'brake', steer: 'yaw', steer_full: 30,
  };
}
export function craftIface(kind: Kind, gates: Record<string, Box3>, o: FormOf = {}): JsonObject {
  return {
    craft: craftForm(kind, gates, o),
    ...(o.beside === 'vehicle' ? { vehicle: vehicleForm(gates) } : {}),
    actions: actions(kind),
    ...(kind === 'banking' ? { values: { bank: { name: BANK, range: [-90, 90] } } } : {}),
    legal: { rows: `${CRAFT}.rows`, count: `${CRAFT}.count` },
  };
}
export function vehicleIface(gates: Record<string, Box3>): JsonObject {
  return { vehicle: vehicleForm(gates), actions: actions('yawing'), legal: { rows: `${CRAFT}.rows`, count: `${CRAFT}.count` } };
}

export interface PilotOf { turn_use?: number; wander?: number; line?: string }
export const pilot = (o: PilotOf = {}, more: JsonObject = {}): JsonObject => ({
  pilot: { line: o.line ?? LINE, ...(o.turn_use !== undefined ? { turn_use: o.turn_use } : {}), ...(o.wander !== undefined ? { wander: o.wander } : {}) },
  ...more,
});
export const driver = (): JsonObject => ({ driver: { line: LINE } });
export const gateGoal = (name: string, gates: string[], laps: number, more: JsonObject = {}): JsonObject => ({ name, when: { gates, laps }, ...more });

export const CAP = { 0.8: Math.sqrt(0.8 * TURN_ACCEL * HELIX_RADIUS) + 0.3, 0.5: Math.sqrt(0.5 * TURN_ACCEL * HELIX_RADIUS) + 0.3 } as const;
export const BANK_HELD = { deg: (Math.atan((0.8 * TURN_ACCEL) / G) * 180) / Math.PI, within: 3 };
export const BANDS = { fast: { turn_use: 0.8, best: [15.5, 19] as [number, number] }, slow: { turn_use: 0.5, best: [19, 24] as [number, number] }, share: [0.8, 1.0] as [number, number] };
export const FIRST_TURN_SPEED = Math.sqrt(2 * THROTTLE_ACCEL * STRAIGHT);
