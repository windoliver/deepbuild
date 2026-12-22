import { describe, expect, it } from 'vitest';
import {
  AT_SPEED, G, MASS, RADIUS, SLIDE, TIMEOUT, WHEELS, bakedRun, brake, carWorld, caught, farthest, fmt, groundSpeed, locked, named, near, none,
  prebuild, rollingForward, stepAt, type Planted, type VehicleState,
} from '../5985/grip/helpers.ts';

prebuild(['shipped']);

const ID = '#5985.583e5db0';
const FROM = 20;
const PAST_GRIP = 20000;
const UNDER_GRIP = 4000;
const DEFAULT_TYRE_INERTIA = 1;
const LOCKED_STOP = FROM ** 2 / (2 * SLIDE * G);
const ROLLING_STOP = ((MASS + (WHEELS.length * DEFAULT_TYRE_INERTIA) / RADIUS ** 2) * FROM ** 2) / (2 * UNDER_GRIP);
const UNLIMITED_STOP = (MASS * FROM ** 2) / (2 * PAST_GRIP);
const LOCKED_BY = AT_SPEED + stepAt(0.1);
const STILL = 0.05;
const SLIP_READ_AGAINST = 0.5;

interface Braked { failures: string[]; stop: number; untilStop: VehicleState[] }
function braked(force: number, want: number, planted?: Planted): Braked {
  const steps = AT_SPEED + stepAt(8);
  const b = bakedRun(carWorld({ inputs: ['launch', 'brake'] }), steps, [...rollingForward(FROM), brake(AT_SPEED, force)], `the brake of ${force} N from 20 m/s`, planted);
  const stop = farthest(b.kart, AT_SPEED);
  const last = groundSpeed(b.kart.at(-1)!);
  const failures: string[] = [];
  if (last > STILL) failures.push(`kart still moves at ${fmt(last)} m/s 8 s after a brake of ${force} N`);
  if (!near(stop, want, 0.03)) failures.push(`kart stops in ${fmt(stop)} m from 20 m/s under a brake of ${force} N, not ${fmt(want, 4)} m within 3%`);
  const slow = b.kart.findIndex((s, k) => k > AT_SPEED && groundSpeed(s) < SLIP_READ_AGAINST);
  return { failures, stop, untilStop: b.vehicle.slice(0, slow < 0 ? steps + 1 : slow) };
}

describe(`${ID} a brake past what the tyres hold locks the wheels and slides the car to rest, and one under it stops the car with its wheels rolling`, () => {
  it(`${ID} from 20 m/s a brake of 20,000 N locks each wheel, its spin rate 0 within 0.1 s, and the car stops in v² ÷ (2 × 0.8 × g) = 25.48 m, within 3%`, () => {
    expect(LOCKED_STOP.toFixed(2), 'v² ÷ (2 × 0.8 × g) as the issue prints it').toBe('25.48');
    const r = braked(PAST_GRIP, LOCKED_STOP);
    for (const n of WHEELS) {
      const k = r.untilStop.findIndex((v, i) => i >= LOCKED_BY && !locked(v, n));
      if (k >= 0) r.failures.push(`wheel kart#${n} turns at step ${k}, ${fmt((k - AT_SPEED) / stepAt(1))} s after a brake of 20,000 N: not locked`);
    }
    none(r.failures, 'the lockup from 20 m/s');
  }, TIMEOUT);

  it(`${ID} from 20 m/s a brake of 4,000 N, under what the tyres hold, stops the car in (m + Σ I_w ÷ r²) v² ÷ 2F = 52.2 m, within 3%, with no wheel locked`, () => {
    expect(ROLLING_STOP.toFixed(1), '(m + Σ I_w ÷ r²) v² ÷ 2F as the issue prints it').toBe('52.2');
    const r = braked(UNDER_GRIP, ROLLING_STOP);
    for (const n of WHEELS) {
      const k = r.untilStop.findIndex((v, i) => i > AT_SPEED && locked(v, n));
      if (k >= 0) r.failures.push(`wheel kart#${n} is locked at step ${k} under a brake of 4,000 N`);
    }
    none(r.failures, 'the brake under the limit from 20 m/s');
  }, TIMEOUT);

  it(`${ID} (twin: brake_unlimited_by_tyre) a module that leaves the brake unlimited by the tyre stops the car in 10.0 m and fails, naming the body and the distance`, () => {
    expect(UNLIMITED_STOP.toFixed(1), 'm v² ÷ 2F as the issue prints it').toBe('10.0');
    const r = braked(PAST_GRIP, LOCKED_STOP, 'brake_unlimited_by_tyre');
    caught(r.failures, 'brake_unlimited_by_tyre');
    named(r.failures, ['kart stops in', `${fmt(r.stop)} m`], 'brake_unlimited_by_tyre');
    expect(near(r.stop, UNLIMITED_STOP, 0.05), `the planted module stops the car in ${fmt(r.stop)} m, the issue's 10.0 m within 5%`).toBe(true);
  }, TIMEOUT);
});
