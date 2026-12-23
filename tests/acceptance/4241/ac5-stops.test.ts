import { describe, expect, it } from 'vitest';
import { AC, LAUNCH_STEPS, SPEED_PARAM, TIMEOUT, fitWorld, launchAsk, openHub, ownReadings, prebuild, rampAsk } from './helpers.ts';
import { LAUNCH_SPEED, numberAt, patched, rangeTarget } from './worlds.ts';

prebuild();

describe(`${AC[5]} a fit that can't meet its target`, () => {
  it(`${AC[5]} a range of 100 m with the speed at most 20 m/s ends as bounds, names the speed and its max, and returns its best patch as a reading`, async () => {
    const ask = launchAsk({ targets: [rangeTarget(100)], bakes: 200 });
    const { fit } = await fitWorld(await openHub(), ask);
    expect(fit.stop).toBe('bounds');
    expect(fit.at_bound).toEqual([{ path: LAUNCH_SPEED, bound: 'max', value: SPEED_PARAM.max }]);
    const world = patched(ask.world, fit.patch);
    expect(Math.abs(numberAt(world, LAUNCH_SPEED) / SPEED_PARAM.max - 1)).toBeLessThanOrEqual(0.01);
    const [own] = ownReadings(world, LAUNCH_STEPS, ask.targets);
    expect(own!.verdict).toBe('FAIL');
    expect(fit.readings[0]!.value).toBe(own!.value);
  }, TIMEOUT);

  it(`${AC[5]} a fit cut at 5 bakes ends as budget`, async () => {
    const { fit } = await fitWorld(await openHub(), { ...rampAsk(), bakes: 5 });
    expect(fit.stop).toBe('budget');
    expect(fit.bakes).toBeLessThanOrEqual(5);
  }, TIMEOUT);
});
