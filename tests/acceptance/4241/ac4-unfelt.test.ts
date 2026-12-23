import { describe, expect, it } from 'vitest';
import { AC, LAUNCH_STEPS, SPEED_PARAM, TIMEOUT, fitWorld, launchAsk, notMetByItsOwnBake, openHub, prebuild, type Ask } from './helpers.ts';
import { IDLE_MASS, numberAt, patched } from './worlds.ts';

prebuild();

const withIdleMass = (): Ask => launchAsk({ params: [SPEED_PARAM, { path: IDLE_MASS, min: 0.5, max: 8 }], bakes: 200 });

describe(`${AC[4]} a parameter the probes can't feel`, () => {
  it(`${AC[4]} the mass of a body that touches nothing is listed as not recoverable and left at its start value`, async () => {
    const ask = withIdleMass();
    const { fit } = await fitWorld(await openHub(), ask);
    expect(fit.not_recoverable).toEqual([IDLE_MASS]);
    expect(numberAt(patched(ask.world, fit.patch), IDLE_MASS)).toBe(numberAt(ask.world, IDLE_MASS));
    expect(notMetByItsOwnBake(fit, ask.world, LAUNCH_STEPS, ask.targets)).toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a planted fit that returns its start values as met fails on the patched world's own bake`, async () => {
    const ask = withIdleMass();
    const { fit } = await fitWorld(await openHub(), { ...ask, plant: 'start-as-met' });
    expect(fit.stop).toBe('met');
    expect(notMetByItsOwnBake(fit, ask.world, LAUNCH_STEPS, ask.targets).join('\n')).toContain('target 0 on the patched world\'s own bake: FAIL');
  }, TIMEOUT);
});
