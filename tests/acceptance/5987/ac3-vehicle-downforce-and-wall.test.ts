import { describe, expect, it } from 'vitest';
import {
  AC, CAR, G, HOLD_STEPS, RATE, SAG2, SLIDE, SLIDE_TO, TIMEOUT, WORLD_AXES, ask, carBake, floorCar, fmt, heldFailures, near, prebuild,
  pressInto, sagFailures, slideFailures, slideOf, springsAt, statesOf, thrust, wallCar,
} from './helpers.ts';

prebuild();

const ID = AC[3];
const SETTLED = 3 * RATE;

function onTheWall(planted?: typeof WORLD_AXES) {
  const [held, slid] = ask([carBake(wallCar(19_620), HOLD_STEPS, pressInto(19_620)), carBake(wallCar(4_905), SLIDE_TO, pressInto(4_905))], planted, 'the car on the wall');
  return { held: statesOf(held!, CAR, HOLD_STEPS + 1, 'the car held'), slid: statesOf(slid!, CAR, SLIDE_TO + 1, 'the car sliding') };
}

describe(`${ID} the behavior kit's vehicle body pressed down and into a wall by a thrust along its own −Y`, () => {
  it(`${ID} under 9,810 N along its own −Y each spring settles 0.1242 m shorter than its rest length, within 2%`, () => {
    expect(fmt(SAG2, 4), 'the issue\'s 2 × g ÷ (2π × 2)²').toBe('0.1242');
    const [reply] = ask([carBake(floorCar(), SETTLED, [thrust(0, CAR, { force: [0, -9_810, 0] })])], undefined, 'the car pressed down');
    expect(sagFailures(springsAt(reply!, SETTLED, SETTLED, 'the car pressed down')), 'each spring\'s sag after 3 s').toEqual([]);
  }, TIMEOUT);

  it(`${ID} across a vertical wall, grip 1 and brakes on, 19,620 N into the wall holds it under 1 mm in 5 s and 4,905 N lets it slide down at 4.905 m/s², within 2%`, () => {
    expect(fmt(SLIDE, 4), 'the issue\'s g − grip × 4,905 ÷ m').toBe('4.905');
    const r = onTheWall();
    expect([...heldFailures(r.held), ...slideFailures(slideOf(r.slid))], 'the car held and sliding on the wall').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted module that pushes along world −Y (${WORLD_AXES}) drops it at 3 g and fails, naming the body`, () => {
    const r = onTheWall(WORLD_AXES);
    const drop = slideOf(r.held);
    expect(near(drop, 3 * G, 0.02), `the planted module drops the car pressed by 19,620 N at ${fmt(drop, 4)} m/s², 3 g = ${fmt(3 * G, 4)} within 2%`).toBe(true);
    const failures = heldFailures(r.held);
    expect(failures.length, `${WORLD_AXES}: the judge that passes the real program finds nothing wrong`).toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith(`${CAR}:`)), `a failure names ${CAR}: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
