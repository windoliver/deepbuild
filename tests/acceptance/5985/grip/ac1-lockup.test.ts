import { describe, expect, it } from 'vitest';
import {
  AC, AT_SPEED, G, MASS, SLIDE, TIMEOUT, WHEELS, bakedRun, brake, carWorld, caught, farthest, fmt, groundSpeed, locked, named, near, none,
  prebuild, rollingForward, spinRateOf, stepAt, type Baked, type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[1];
const FROM = 20;
const LOCKING = 20000;
const HELD = 4000;
const LOCKED_STOP = FROM ** 2 / (2 * SLIDE * G);
const HELD_STOP = (MASS * FROM ** 2) / (2 * HELD);
const UNLIMITED_STOP = (MASS * FROM ** 2) / (2 * LOCKING);
const LOCK_WITHIN = stepAt(0.1);
const STILL = 0.05;
const ROLLING = 0.5;

function braked(force: number, planted?: Planted): Baked {
  const steps = AT_SPEED + stepAt(force === LOCKING ? 4 : 7);
  return bakedRun(carWorld({ inputs: ['launch', 'brake'] }), steps, [...rollingForward(FROM), brake(AT_SPEED, force)], `the car braked at ${force} N from 20 m/s`, planted);
}

const firstUnder = (b: Baked, speed: number): number => {
  const k = b.kart.findIndex((s, i) => i > AT_SPEED && groundSpeed(s) < speed);
  return k < 0 ? b.kart.length - 1 : k;
};

function stopFailures(b: Baked, force: number, want: number): { failures: string[]; stop: number } {
  const stop = farthest(b.kart, AT_SPEED);
  const failures: string[] = [];
  if (!near(stop, want, 0.03)) failures.push(`kart stops ${fmt(stop)} m on from 20 m/s under a brake of ${force} N, not ${fmt(want, 4)} m within 3%`);
  const last = groundSpeed(b.kart.at(-1)!);
  if (last > STILL) failures.push(`kart still moves at ${fmt(last)} m/s at the end of the run under a brake of ${force} N`);
  return { failures, stop };
}

function lockFailures(b: Baked): string[] {
  const stopped = firstUnder(b, STILL);
  return WHEELS.flatMap((n) => {
    const k = b.vehicle.findIndex((v, i) => i >= AT_SPEED + LOCK_WITHIN && i <= stopped && !locked(v, n));
    return k < 0 ? [] : [`wheel kart#${n} turns at spin rate ${fmt(spinRateOf(b.vehicle[k]!, n))} at step ${k}, 0.1 s or more after the brake of 20,000 N and before the car stops at step ${stopped}`];
  });
}

function rollFailures(b: Baked): string[] {
  const slow = firstUnder(b, ROLLING);
  return WHEELS.flatMap((n) => {
    const k = b.vehicle.findIndex((v, i) => i > AT_SPEED && i < slow && locked(v, n));
    return k < 0 ? [] : [`wheel kart#${n} locks at step ${k} under a brake of 4,000 N, the car still at ${fmt(groundSpeed(b.kart[k]!))} m/s`];
  });
}

describe(`${ID} a brake past what the tyres hold locks every wheel and the car slides to rest at the sliding grip; one under it stops the car at m v² ÷ 2F`, () => {
  it(`${ID} from 20 m/s a brake of 20,000 N locks each wheel within 0.1 s and stops the car in 25.48 m, within 3%`, () => {
    const b = braked(LOCKING);
    const { failures, stop } = stopFailures(b, LOCKING, LOCKED_STOP);
    console.log(`brake 20,000 N from 20 m/s: stops in ${fmt(stop)} m`);
    none([...lockFailures(b), ...failures], 'the lockup from 20 m/s');
  }, TIMEOUT);

  it(`${ID} from 20 m/s a brake of 4,000 N stops the car in 50.0 m, within 3%, with no wheel locked`, () => {
    const b = braked(HELD);
    const { failures, stop } = stopFailures(b, HELD, HELD_STOP);
    console.log(`brake 4,000 N from 20 m/s: stops in ${fmt(stop)} m`);
    none([...rollFailures(b), ...failures], 'the brake under what the tyres hold');
  }, TIMEOUT);

  it(`${ID} (twin: brake_unlimited_by_tyre) a brake the tyre doesn't limit stops the car in 10.0 m and fails, naming the body and the distance`, () => {
    const b = braked(LOCKING, 'brake_unlimited_by_tyre');
    const { failures, stop } = stopFailures(b, LOCKING, LOCKED_STOP);
    const all = [...lockFailures(b), ...failures];
    caught(all, 'brake_unlimited_by_tyre');
    named(all, ['kart stops', `${fmt(stop)} m on`], 'brake_unlimited_by_tyre\'s failure names the body and the distance');
    expect(near(stop, UNLIMITED_STOP, 0.05), `the planted brake stops the car in ${fmt(stop)} m, the issue's 10.0 m within 5%`).toBe(true);
  }, TIMEOUT);
});
