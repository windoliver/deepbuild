import { describe, expect, it } from 'vitest';
import {
  AC, BODY, RATE, REAR_MIDDLE, TIMEOUT, TRACK, bakeCall, car, carWorld, caught, circleRadius, fmt, kartStates, near, none, prebuild, refusal, run,
  shift, spinRate, steer, throttle, vehicleStates, worldPoint, type Differential, type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[6];
const STEER = 14.04;
const STEPS = 6 * RATE;
const FROM = 3 * RATE;
const OUTER = `${BODY}#rr`;
const INNER = `${BODY}#rl`;

function circleRun(differential: Differential, planted?: Planted): { problem: string; failures: string[]; ratio: number | null } {
  const w = carWorld(car({ velocity: [0, 0, 5], differential }));
  const r = run([bakeCall(w, [shift(0, 1), throttle(0, 0.05), steer(0, STEER)], STEPS)], planted);
  if (r.problem) return { problem: r.problem, failures: [], ratio: null };
  const reply = r.replies[0]!;
  const what = `the ${differential} differential on the circle`;
  const refused = refusal(reply, what);
  if (refused) return { problem: '', failures: [refused], ratio: null };
  const states = kartStates(reply, STEPS + 1, what).slice(FROM);
  const vehicles = vehicleStates(reply, STEPS + 1, what).slice(FROM);
  const radius = circleRadius(states.map((s) => { const p = worldPoint(s, REAR_MIDDLE); return [p[0], p[2]] as [number, number]; }));
  const mean = (name: 'rl' | 'rr'): number => vehicles.reduce((t, v) => t + spinRate(v, name, what), 0) / vehicles.length;
  const ratio = mean('rr') / mean('rl');
  const want = differential === 'open' ? (radius + TRACK / 2) / (radius - TRACK / 2) : 1;
  const rule = differential === 'open' ? `(R + w ÷ 2) ÷ (R − w ÷ 2) = ${fmt(want)} for the R = ${fmt(radius)} m it traces` : 'its equal';
  return { problem: '', ratio, failures: near(ratio, want, 0.005) ? [] : [`${what}: the outer rear wheel ${OUTER} spins ${fmt(ratio)} × the inner ${INNER}, not ${rule}, within 0.5%`] };
}

describe(`${ID} on a circle of 10 m an open differential spins the outer rear wheel faster than the inner by (R + w ÷ 2) ÷ (R − w ÷ 2), and a locked one holds them equal`, () => {
  it(`${ID} an open differential spins the outer rear wheel 1.174 × the inner, (R + w ÷ 2) ÷ (R − w ÷ 2) for the R it traces, within 0.5%`, () => {
    const r = circleRun('open');
    none(r.problem ? [r.problem] : r.failures, 'the open differential on the circle');
  }, TIMEOUT);

  it(`${ID} a locked differential holds the two rear wheels to one spin on the same circle`, () => {
    const r = circleRun('locked');
    none(r.problem ? [r.problem] : r.failures, 'the locked differential on the circle');
  }, TIMEOUT);

  it(`${ID} (twin: open_differential_held_equal) an open differential that holds them equal reads 1.000 and fails, naming both wheels`, () => {
    const r = circleRun('open', 'open_differential_held_equal');
    expect(r.problem, 'deep-physics runs the planted differential').toBe('');
    caught(r.failures, 'open_differential_held_equal');
    expect(Math.abs((r.ratio ?? 0) - 1), `the planted differential reads 1.000, got ${String(r.ratio)}`).toBeLessThan(0.0005);
    expect(r.failures.some((x) => x.includes(OUTER) && x.includes(INNER)), `a failure names ${OUTER} and ${INNER}: ${r.failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
