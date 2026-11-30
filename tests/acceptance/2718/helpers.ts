import { RATE, box, use, world, type JsonObject } from '../191/helpers.ts';
import { statesOf, type State } from '../2098/helpers.ts';

export { RATE, TIMEOUT, prebuild, type JsonObject } from '../191/helpers.ts';
export { ask, bake } from '../2098/helpers.ts';
export { statesOf, type State };

export const AC = '#2718.0bbaa7fa';

export const BOX = 'box';
export const MASS = 1;
export const HALF = 0.5;
export const INERTIA = (MASS * (HALF ** 2 + HALF ** 2)) / 3;
export const GRAB_POINT: [number, number, number] = [0.4, 0, 0];
export const FIXED: [number, number, number] = [0.4, 0.5, 0];
export const HZ = 2;
export const DAMPING_RATIO = 0.6;
export const MAX_ACCEL = 140;
export const SUBSTEPS = 4;
export const STEPS = 2 * RATE;

export function grabWorld(): JsonObject {
  return world({
    gravity: [0, 0, 0],
    substeps: SUBSTEPS,
    shapes: { cube: box([HALF, HALF, HALF]) },
    bodies: { [BOX]: { kind: 'dynamic', shapes: [use('cube')], pose: { pos: [0, 0, 0] }, mass: MASS, sleep: false } },
    inputs: {
      hold: { kind: 'grab', targets: [BOX], point: [...GRAB_POINT], hz: HZ, damping_ratio: DAMPING_RATIO, max_accel: MAX_ACCEL },
      pull: { kind: 'move', targets: [BOX] },
    },
  });
}
export const TRACK: JsonObject[] = [
  { step: 0, kind: 'grab', target: BOX, data: { point: [...GRAB_POINT] } },
  { step: 0, kind: 'move', target: BOX, data: { to: [...FIXED] } },
];

const DEG = 180 / Math.PI;
export function expectedTurn(steps: number): number[] {
  const w0 = 2 * Math.PI * HZ;
  const [k, c] = [w0 * w0, 2 * DAMPING_RATIO * w0];
  const h = 1 / RATE / SUBSTEPS;
  let [x, y, th, vx, vy, om] = [0, 0, 0, 0, 0, 0];
  const out = [0];
  for (let s = 0; s < steps; s += 1) {
    const [rx, ry] = [GRAB_POINT[0] * Math.cos(th) - GRAB_POINT[1] * Math.sin(th), GRAB_POINT[0] * Math.sin(th) + GRAB_POINT[1] * Math.cos(th)];
    const [px, py] = [x + rx, y + ry];
    const [pvx, pvy] = [vx - om * ry, vy + om * rx];
    let [ax, ay] = [k * (FIXED[0] - px) - c * pvx, k * (FIXED[1] - py) - c * pvy];
    const a = Math.hypot(ax, ay);
    if (a > MAX_ACCEL) [ax, ay] = [(ax * MAX_ACCEL) / a, (ay * MAX_ACCEL) / a];
    const [fx, fy] = [MASS * ax, MASS * ay];
    const torque = rx * fy - ry * fx;
    for (let j = 0; j < SUBSTEPS; j += 1) {
      vx += (fx / MASS) * h;
      vy += (fy / MASS) * h;
      om += (torque / INERTIA) * h;
      x += vx * h;
      y += vy * h;
      th += om * h;
    }
    out.push(om * DEG);
  }
  return out;
}

export const WITHIN = 0.02;

export function turnFailures(states: State[], expected: number[]): string[] {
  const peak = Math.max(...expected.map(Math.abs));
  const tol = WITHIN * peak;
  const out: string[] = [];
  for (let s = 1; s < states.length; s += 1) {
    const [wx, wy, wz] = states[s]!.angular;
    const want = expected[s]!;
    if (Math.abs(wz - want) > tol) {
      const how = Math.sign(wz) !== Math.sign(want) && wz !== 0 ? 'the other way from' : Math.abs(wz) > Math.abs(want) ? 'faster than' : 'slower than';
      out.push(`${BOX}: after step ${s} it turns at ${wz.toFixed(3)} deg/s about +z, ${how} the ${want.toFixed(3)} deg/s the grab's spring gives (within ${tol.toFixed(3)} deg/s)`);
    }
    if (Math.abs(wx) > tol || Math.abs(wy) > tol) out.push(`${BOX}: after step ${s} it turns about x or y, at ${wx.toFixed(3)} and ${wy.toFixed(3)} deg/s, where the grab's pull in the plane z = 0 turns it about +z alone`);
  }
  return out;
}
