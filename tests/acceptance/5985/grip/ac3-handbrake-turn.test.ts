import { describe, expect, it } from 'vitest';
import {
  AC, AT_SPEED, FRONT, REAR, TIMEOUT, WHEELS, bakedRun, brake, carWorld, caught, fmt, groundSpeed, handbrake, headingOffVelocity, locked, none,
  prebuild, rollingForward, steer, stepAt, type Baked, type JsonObject, type Planted, type WheelName,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[3];
const FROM = 20;
const FORCE = 20000;
const STEER = 5;
const LOCK_FROM = AT_SPEED + stepAt(0.1);
const ROLL_TO = AT_SPEED + stepAt(0.5);
const TURN_BY = AT_SPEED + stepAt(2);
const ROLLING = 0.5;
const SPUN = 90;
const KEPT = 2;

const rearHandbrakeWorld = (): JsonObject => carWorld({ inputs: ['launch', 'steer', 'brake', 'handbrake'], wheels: { rl: { handbrake: true }, rr: { handbrake: true } } });

function turned(planted?: Planted): Baked {
  return bakedRun(rearHandbrakeWorld(), TURN_BY, [...rollingForward(FROM), steer(AT_SPEED, STEER), handbrake(AT_SPEED, FORCE)], 'the handbrake turn from 20 m/s with steer 5°', planted);
}

const firstLocked = (b: Baked, n: WheelName, from: number, to: number): number => b.vehicle.findIndex((v, i) => i >= from && i <= to && locked(v, n));
const firstTurning = (b: Baked, n: WheelName, from: number, to: number): number => b.vehicle.findIndex((v, i) => i >= from && i <= to && !locked(v, n));

function turnFailures(b: Baked): { failures: string[]; most: number } {
  const failures: string[] = [];
  for (const n of REAR) {
    const k = firstTurning(b, n, LOCK_FROM, ROLL_TO);
    if (k >= 0) failures.push(`wheel kart#${n} turns at step ${k} under the handbrake of 20,000 N on the rear pair: not locked`);
  }
  for (const n of FRONT) {
    const k = firstLocked(b, n, LOCK_FROM, ROLL_TO);
    if (k >= 0) failures.push(`wheel kart#${n} is locked at step ${k} under the handbrake on the rear pair: it doesn't roll`);
  }
  const most = Math.max(...b.kart.slice(AT_SPEED + 1, TURN_BY + 1).map(headingOffVelocity));
  if (!(most > SPUN)) failures.push(`kart: its heading turns at most ${fmt(most)}° from its velocity within 2 s of the handbrake, not more than 90°`);
  return { failures, most };
}

describe(`${ID} a handbrake on the rear pair spins the car while the front wheels roll and steer; the same force as brake on all four keeps its heading`, () => {
  it(`${ID} at 20 m/s with steer 5°, a handbrake of 20,000 N locks both rear wheels while both front ones roll, and the heading turns more than 90° from the velocity within 2 s`, () => {
    const t = turnFailures(turned());
    console.log(`handbrake turn: heading turns at most ${fmt(t.most)}° from the velocity within 2 s`);
    none(t.failures, 'the handbrake turn');
  }, TIMEOUT);

  it(`${ID} the same force as brake on all four locks them all, and the heading stays within 2° of the velocity until the car stops`, () => {
    const steps = AT_SPEED + stepAt(4);
    const b = bakedRun(rearHandbrakeWorld(), steps, [...rollingForward(FROM), steer(AT_SPEED, STEER), brake(AT_SPEED, FORCE)], 'the brake of 20,000 N on all four from 20 m/s with steer 5°');
    const k = b.kart.findIndex((s, i) => i > AT_SPEED && groundSpeed(s) < ROLLING);
    const stops = k < 0 ? steps : k;
    const failures: string[] = [];
    if (k < 0) failures.push(`kart still moves at ${fmt(groundSpeed(b.kart[steps]!))} m/s 4 s after the brake`);
    for (const n of WHEELS) {
      const j = firstTurning(b, n, LOCK_FROM, stops);
      if (j >= 0) failures.push(`wheel kart#${n} turns at step ${j} under the brake of 20,000 N on all four: not locked`);
    }
    const off = b.kart.slice(AT_SPEED + 1, stops).map(headingOffVelocity);
    const most = Math.max(...off);
    if (!(most <= KEPT)) failures.push(`kart: its heading turns ${fmt(most)}° from its velocity at step ${AT_SPEED + 1 + off.indexOf(most)} before it stops, not within 2°`);
    console.log(`four-wheel lock: heading at most ${fmt(most)}° from the velocity before it stops`);
    none(failures, 'the brake on all four');
  }, TIMEOUT);

  it(`${ID} (twin: handbrake_on_every_braking_wheel) a handbrake shared by every braking wheel keeps the heading and fails, naming the body and the angle`, () => {
    const t = turnFailures(turned('handbrake_on_every_braking_wheel'));
    caught(t.failures, 'handbrake_on_every_braking_wheel');
    expect(t.failures.some((f) => f.startsWith(`kart: its heading turns at most ${fmt(t.most)}°`)), `handbrake_on_every_braking_wheel's failure names the body and the angle: ${t.failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
