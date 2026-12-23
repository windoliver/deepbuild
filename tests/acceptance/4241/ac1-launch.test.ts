import { describe, expect, it } from 'vitest';
import { AC, LAUNCH_STEPS, SPEED_PARAM, TIMEOUT, fitWorld, launchAsk, notMetByItsOwnBake, openHub, ownReadings, prebuild } from './helpers.ts';
import { KNOWN_SPEED, LAUNCH_SPEED, numberAt, patched, rangeOf } from './worlds.ts';

prebuild();

describe(`${AC[1]} the launch speed that gives a range of 10 m`, () => {
  it(`${AC[1]} a launch at 45° fitted to a range of 10 m is met in at most 40 bakes, its speed within 1% of √(10 g) and its own bake's range within 1 cm`, async () => {
    const ask = launchAsk();
    const { fit } = await fitWorld(await openHub(), ask);
    expect(notMetByItsOwnBake(fit, ask.world, LAUNCH_STEPS, ask.targets)).toEqual([]);
    expect(fit.bakes).toBeGreaterThanOrEqual(1);
    expect(fit.bakes).toBeLessThanOrEqual(40);
    const world = patched(ask.world, fit.patch);
    const speed = numberAt(world, LAUNCH_SPEED);
    expect(Math.abs(speed / KNOWN_SPEED - 1), `a speed of ${speed} m/s against ${KNOWN_SPEED} m/s`).toBeLessThanOrEqual(0.01);
    expect(speed).toBeGreaterThanOrEqual(SPEED_PARAM.min);
    expect(speed).toBeLessThanOrEqual(SPEED_PARAM.max);
    const range = rangeOf(ownReadings(world, LAUNCH_STEPS, ask.targets)[0]!.value!);
    expect(Math.abs(range - 10), `a range of ${range} m`).toBeLessThanOrEqual(0.01);
  }, TIMEOUT);
});
