import { describe, expect, it } from 'vitest';
import {
  AC, AT_SPEED, G, SLIDE, TIMEOUT, WHEELS, bakedRun, brake, carWorld, caught, farthest, fmt, groundSpeed, near, none, prebuild, rollingForward, rowsOf,
  shapeUnder, stepAt, type Floor, type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[4];
const FROM = 10;
const FORCE = 20000;
const ICE_STOP = FROM ** 2 / (2 * SLIDE * 0.1 * G);
const ROAD_STOP = FROM ** 2 / (2 * SLIDE * 1 * G);
const STILL = 0.05;

interface Lockup { failures: string[]; stop: number }
function lockup(floor: Floor, want: number, planted?: Planted): Lockup {
  const steps = AT_SPEED + stepAt(floor === 'ice_sheet' ? 15 : 3);
  const w = carWorld({ floor, inputs: ['launch', 'brake'] });
  const what = `the lockup from 10 m/s on the floor ${floor}`;
  const b = bakedRun(w, steps, [...rollingForward(FROM), brake(AT_SPEED, FORCE)], what, planted);
  const stop = farthest(b.kart, AT_SPEED);
  const last = groundSpeed(b.kart.at(-1)!);
  const failures: string[] = last > STILL ? [`kart still moves at ${fmt(last)} m/s at the end of the lockup on ${floor}`] : [];
  if (near(stop, want, 0.03)) return { failures, stop };
  const rows = rowsOf(b.reply, what);
  const off = `the lockup from 10 m/s stops in ${fmt(stop)} m, not ${fmt(want, 4)} m within 3%`;
  for (const n of WHEELS) {
    const shape = shapeUnder(rows, w, n, AT_SPEED);
    failures.push(shape === null ? `wheel kart#${n} writes no contact_begin naming the shape its ray meets, and ${off}` : `wheel kart#${n}, its ray on shape ${shape}: ${off}`);
  }
  return { failures, stop };
}

describe(`${ID} a wheel's peak is grip × the friction between its contact material and the shape its ray meets`, () => {
  it(`${ID} on a floor whose row with the tyres' contact material gives friction 0.1, a lockup from 10 m/s stops in 63.71 m, ten times the 6.371 m on friction 1, within 3%`, () => {
    const ice = lockup('ice_sheet', ICE_STOP);
    const road = lockup('road', ROAD_STOP);
    console.log(`lockup from 10 m/s: ${fmt(ice.stop)} m on friction 0.1, ${fmt(road.stop)} m on friction 1`);
    none([...ice.failures, ...road.failures], 'the lockups on friction 0.1 and on friction 1');
  }, TIMEOUT);

  it(`${ID} (twin: tyre_grip_ignores_ground) a module that reads each wheel's grip whatever its ray met stops in 6.371 m on that floor and fails, naming the wheel and the shape`, () => {
    const ice = lockup('ice_sheet', ICE_STOP, 'tyre_grip_ignores_ground');
    caught(ice.failures, 'tyre_grip_ignores_ground');
    expect(ice.failures.some((f) => /^wheel kart#(fl|fr|rl|rr), its ray on shape ice_sheet /.test(f)), `tyre_grip_ignores_ground's failure names the wheel and the shape: ${ice.failures.join(' | ')}`).toBe(true);
    expect(near(ice.stop, ROAD_STOP, 0.05), `the planted module stops the car in ${fmt(ice.stop)} m on the floor of friction 0.1, the issue's 6.371 m within 5%`).toBe(true);
  }, TIMEOUT);
});
