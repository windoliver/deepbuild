import { SETTLED_Y, carWorld, ground, kart, type JsonObject } from '../251/helpers.ts';
import { BRAKE_N, CONTROLS, DRIVE_N, G, OVAL_GATES, PAD, R, STEER_FULL, STRAIGHT, WIDTH, curveItem, ovalLine, type V3 } from '../923/fixtures.ts';

export type { JsonObject, V3 };
export { BRAKE_N, CONTROLS, DRIVE_N, G, PAD, R, STEER_FULL, WIDTH };

export const AC = {
  1: '#5990.59b147b9', 2: '#5990.456a907a', 3: '#5990.5dc4725e', 4: '#5990.0c71cbae', 5: '#5990.2fd74d1a', 6: '#5990.6596178b', 7: '#5990.7842d010',
} as const;

export const RACE_LIB = 'race.lib@1';
export const RACE_IMPORT = `lib:${RACE_LIB}`;
export const RACELIB_PACK = 'racelib';
export const REFERENCE = 'race.line';
export const PLANTS = {
  curvature: 'race_ignores_curvature',
  neverPasses: 'race_never_passes',
  carsAhead: 'race_ignores_cars_ahead',
  skill: 'race_ignores_skill',
  catchUp: 'race_ignores_catch_up',
  onLine: 'race_reports_on_line',
} as const;

export const SEED = 5990;
export const RUNS = 20;
export const LOGIC_HZ = 60;
export const ITEM = 'rivals';
export const LINE = 'line';
export const WORLD = 'track';
export const MAX_CARS = 16;
export const CAR_HALF_WIDTH = 0.8;
export const CAR_HALF_LENGTH = 1.5;
export const ON_COURSE = WIDTH / 2 - CAR_HALF_WIDTH;
export const LAP = 2 * STRAIGHT + 2 * Math.PI * R;
export const GAP = 8;
export const BEND_CAP = { 0.8: Math.sqrt(0.8 * G * R) + 0.3, 0.5: Math.sqrt(0.5 * G * R) + 0.3 } as const;
export const LAP_BAND = { 0.8: [16.5, 20] as [number, number], 0.5: [20, 25] as [number, number] } as const;
export const FIELD = { spread: [5, 15] as [number, number], share: [0.8, 1.0] as [number, number] };

export const carId = (i: number): string => `c${i}`;
export const STATES = { racing: 0, passing: 1, following: 2, waiting: 3 } as const;

export interface Car { at: [number, number]; yaw: number; skill: number; lineError?: number }
export type Role = 'raced' | 'held' | 'player';
export interface Grid { cars: Car[]; roles: Role[] }
export interface Query { player: number; lookAhead: number; gap: number; pass: number; catchUp: { lead: number; ease: number; push: number } | null }
export const QUERY: Query = { player: -1, lookAhead: 6, gap: GAP, pass: 2.5, catchUp: null };

export const LONE = (skill: number): Grid => ({ cars: [{ at: [0, 0], yaw: 0, skill }], roles: ['raced'] });
export const PAIR: Grid = { cars: [{ at: [0, 0], yaw: 0, skill: 0.8 }, { at: [0, 20], yaw: 0, skill: 0.3 }], roles: ['raced', 'raced'] };
const SEVEN_SKILLS = [0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5];
const abreast = (k: number): [number, number] => [k % 2 === 0 ? -1.5 : 1.5, 40 - 8 * Math.floor(k / 2)];
export const SEVEN = (lineError: number): Car[] => SEVEN_SKILLS.map((skill, k) => ({ at: abreast(k), yaw: 0, skill, lineError }));
export const FIELD_GRID: Grid = { cars: SEVEN(0.5), roles: SEVEN_SKILLS.map(() => 'raced') };
export const STOPPED_AT: [number, number] = [-2 * R, STRAIGHT / 2];
export const STOPPED_GRID: Grid = {
  cars: [...SEVEN(0.5), { at: STOPPED_AT, yaw: 180, skill: 0.5 }],
  roles: [...SEVEN_SKILLS.map((): Role => 'raced'), 'held'],
};
export const CHASE_GRID: Grid = { cars: [{ at: [1.5, 10], yaw: 0, skill: 0.8 }, { at: [-1.5, 10], yaw: 0, skill: 0.8 }], roles: ['player', 'raced'] };
export const CHASE_QUERY: Query = { ...QUERY, player: 0, catchUp: { lead: 60, ease: 0.25, push: 0.05 } };
export const PLAYER_ALONE: Grid = { cars: [{ at: [0, 0], yaw: 0, skill: 0.8 }], roles: ['player'] };

export const readsOf = (n: number): string[] => Array.from({ length: n }, (_, i) => [`${WORLD}.${carId(i)}.pos`, `${WORLD}.${carId(i)}.yaw`, `${WORLD}.${carId(i)}.speed`]).flat();
export const firesOf = (n: number): string[] => Array.from({ length: n }, (_, i) => [`${carId(i)}_brake`, `${carId(i)}_drive`, `${carId(i)}_steer`]).flat();

export function raceField(g: Grid): JsonObject {
  return {
    line: LINE, width: WIDTH,
    cars: g.cars.map((c, i) => ({ body: carId(i), skill: c.skill, drive_max: DRIVE_N, brake_max: BRAKE_N, line_error: c.lineError ?? 0 })),
  };
}

export function raceWorld(g: Grid): JsonObject {
  const bodies: JsonObject = { ground: ground() };
  const inputs: JsonObject = {};
  const outputs: JsonObject = {};
  g.cars.forEach((c, i) => {
    const id = carId(i);
    const pos: V3 = [c.at[0], SETTLED_Y, c.at[1]];
    bodies[id] = kart(pos, { pose: { pos, rot: [0, c.yaw, 0] }, sleep: false });
    for (const kind of ['brake', 'drive', 'steer']) inputs[`${id}_${kind}`] = { kind, targets: [id], on: { logic: ITEM } };
    for (const read of ['pos', 'yaw', 'speed']) outputs[`${id}_${read}`] = { from: id, read };
  });
  return carWorld(kart([0, SETTLED_Y, 0]), { bodies, inputs, outputs });
}

export const lineItem = (): JsonObject => curveItem(ovalLine());

export function playerIface(): JsonObject {
  return {
    vehicle: {
      units: { pos: `${ITEM}.ppos`, yaw: `${ITEM}.pyaw`, speed: `${ITEM}.pspeed`, alive: `${ITEM}.alive`, self: 0 },
      body: carId(0), regions: OVAL_GATES as unknown as JsonObject,
      throttle: 'throttle', brake: 'brake', steer: 'steer', steer_full: STEER_FULL,
    },
    actions: {
      throttle: { control: PAD, action: 'throttle', args: 'none' },
      brake: { control: PAD, action: 'brake', args: 'none' },
      steer: { control: PAD, action: 'left', args: 'stick' },
    },
    legal: { rows: `${ITEM}.rows`, count: `${ITEM}.count` },
  };
}

export const ARRAYS = ['x', 'z', 'yaw', 'v', 'along', 'lane', 'state'] as const;
export type ArrayName = typeof ARRAYS[number];
export const pathOf = (a: ArrayName): string => `${ITEM}.${a}`;
export const readsEveryArray = (): JsonObject => ({
  name: 'arrays_read',
  when: ARRAYS.map((a) => `${pathOf(a)}[0] == ${pathOf(a)}[0]`).join(' && '),
});

export function progressOnOval(x: number, z: number): number {
  const top = STRAIGHT;
  if (z >= top) return STRAIGHT + R * Math.min(Math.PI, Math.max(0, Math.atan2(z - top, x + R)));
  if (z < 0) return 2 * STRAIGHT + Math.PI * R + R * Math.min(Math.PI, Math.max(0, Math.atan2(-z, -(x + R))));
  return x > -R ? z : STRAIGHT + Math.PI * R + (STRAIGHT - z);
}
export function lineDistance(x: number, z: number): number {
  if (z >= STRAIGHT) return Math.abs(Math.hypot(x + R, z - STRAIGHT) - R);
  if (z < 0) return Math.abs(Math.hypot(x + R, z) - R);
  return Math.min(Math.abs(x), Math.abs(x + 2 * R));
}
export function bendThird(x: number, z: number): 'top' | 'bottom' | null {
  const deg = (a: number): number => (a * 180) / Math.PI;
  if (z > STRAIGHT) { const a = deg(Math.atan2(z - STRAIGHT, x + R)); return a >= 60 && a <= 120 ? 'top' : null; }
  if (z < 0) { const a = deg(Math.atan2(-z, x + R)); return a >= 60 && a <= 120 ? 'bottom' : null; }
  return null;
}
export function unwrapped(xs: readonly number[], zs: readonly number[]): number[] {
  const out: number[] = [];
  let total = 0;
  let last = 0;
  xs.forEach((x, k) => {
    const s = progressOnOval(x, zs[k]!);
    if (k === 0) total = s;
    else {
      let d = s - last;
      if (d > LAP / 2) d -= LAP;
      if (d < -LAP / 2) d += LAP;
      total += d;
    }
    last = s;
    out.push(total);
  });
  return out;
}

type P2 = [number, number];
function corners(x: number, z: number, yawDeg: number): P2[] {
  const t = (yawDeg * Math.PI) / 180;
  const f: P2 = [Math.sin(t), Math.cos(t)];
  const s: P2 = [Math.cos(t), -Math.sin(t)];
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + a! * CAR_HALF_LENGTH * f[0] + b! * CAR_HALF_WIDTH * s[0], z + a! * CAR_HALF_LENGTH * f[1] + b! * CAR_HALF_WIDTH * s[1]]);
}
function pointSegment(p: P2, a: P2, b: P2): number {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}
function overlaps(a: P2[], b: P2[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const [p, q] = [poly[i]!, poly[(i + 1) % 4]!];
      const n: P2 = [q[1] - p[1], p[0] - q[0]];
      const span = (pts: P2[]): [number, number] => { const d = pts.map((r) => r[0] * n[0] + r[1] * n[1]); return [Math.min(...d), Math.max(...d)]; };
      const [s, t] = [span(a), span(b)];
      if (s[1] < t[0] || t[1] < s[0]) return false;
    }
  }
  return true;
}
export function shapeGap(a: { x: number; z: number; yaw: number }, b: { x: number; z: number; yaw: number }): number {
  const [p, q] = [corners(a.x, a.z, a.yaw), corners(b.x, b.z, b.yaw)];
  if (overlaps(p, q)) return 0;
  let best = Infinity;
  for (const [u, v] of [[p, q], [q, p]] as [P2[], P2[]][]) for (const c of u) for (let i = 0; i < 4; i++) best = Math.min(best, pointSegment(c, v[i]!, v[(i + 1) % 4]!));
  return best;
}
