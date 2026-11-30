// Test-side tools for the #2718 acceptance tests (README: The surface under test). They drive the physics runner
// `deep-physics` (JSON lines in, one reply per line) through #191's release build, as #2098's suite does, and add only
// this issue's world, its track and its judge. Nothing here stands in for the backend or the grab: every body state
// read here is the program's own, and the expected turn rate is worked here from the grab's spring as the design
// defines it (README: The expected rate), never read from the program under test.
//
// No function here asserts. What a program answers and what the judge finds wrong with it both come back as text, so
// the test's failing assertion is in its own file. Only a process that can't be run at all throws, `BLOCKED:` or
// `INCONCLUSIVE:` first, as the base's suites do: nothing unrun passes.

import { RATE, box, use, world, type JsonObject } from '../191/helpers.ts';
import { statesOf, type State } from '../2098/helpers.ts';

export { RATE, TIMEOUT, prebuild, type JsonObject } from '../191/helpers.ts';
export { ask, bake } from '../2098/helpers.ts';
export { statesOf, type State };

/** The criterion's ID (scripts/proof-change.mjs's `criterionId`: the first eight hex digits of the SHA-256 of its text). */
export const AC = '#2718.0bbaa7fa';

// ---------------------------------------------------------------------------------------------------
// The world: a 1 kg box, a 1 m cube, at rest at the origin with no gravity, nothing near it, kept awake. Its only
// input is a grab 0.4 m off its centre along +x, held from step 0 and moved at once to a fixed point 0.5 m along +y
// from where it took hold, so the pull is across the 0.4 m lever and the box turns about +z.

export const BOX = 'box';
export const MASS = 1;
/** The cube's half extent, m: about each axis through its centre its inertia is m × (b² + c²) ÷ 3 = 1/6 kg·m². */
export const HALF = 0.5;
export const INERTIA = (MASS * (HALF ** 2 + HALF ** 2)) / 3;
/** The grab's point on the box, in its own frame, m: 0.4 m off its centre. */
export const GRAB_POINT: [number, number, number] = [0.4, 0, 0];
/** The fixed point the grab pulls toward, m, in the world. */
export const FIXED: [number, number, number] = [0.4, 0.5, 0];
/** The grab's spring, the design's defaults written out (canvas primitives: Input track entries). */
export const HZ = 2;
export const DAMPING_RATIO = 0.6;
export const MAX_ACCEL = 140;
/** The world's substeps (#191's `world` default), which the reference integrates through as the world does. */
export const SUBSTEPS = 4;
/** Two seconds. */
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
/** The track: the grab and its move to the fixed point, both stamped step 0, so both apply at the start of the first step. */
export const TRACK: JsonObject[] = [
  { step: 0, kind: 'grab', target: BOX, data: { point: [...GRAB_POINT] } },
  { step: 0, kind: 'move', target: BOX, data: { to: [...FIXED] } },
];

// ---------------------------------------------------------------------------------------------------
// The expected rate (README: The expected rate): the design's grab spring on a rigid 1 kg cube, integrated step by
// step here. At each step's start the spring's acceleration at the held point p is ω₀² (to − p) − 2ζω₀ v(p), with
// ω₀ = 2π × hz, capped at max_accel; its force, mass × that, acts at p for that step alone, giving the torque
// (p − centre) × force about the centre. The box moves in the plane z = 0 and turns about +z only.

const DEG = 180 / Math.PI;
/** The box's turn rate about +z after each step, deg/s, the built state first. */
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

/** The judge's tolerance at each step, deg/s: 2% of the fastest turn the spring gives over the run (README). */
export const WITHIN = 0.02;

/**
 * Everything wrong with "turns at the rate the grab's spring gives over 2 s": after each step the box's turn rate
 * about +z is the reference's within 2% of the reference's fastest, and it turns about +z alone. One line per step
 * that misses, each naming the body and the step, and whether it turns faster or slower than the spring gives.
 */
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
