import { describe, expect, it } from 'vitest';
import { AC, RAMP_STEPS, TIMEOUT, fitWorld, notMetByItsOwnBake, openHub, prebuild, rampAsk } from './helpers.ts';

prebuild();

describe(`${AC[2]} a ramp's angle and a drop height from where and when the ball lands`, () => {
  it(`${AC[2]} from 15° and 1.8 m the fit is met in at most 200 bakes and the patched world passes both physics.query checks on its own bake`, async () => {
    const ask = rampAsk();
    expect(notMetByItsOwnBake({ patch: [], loss: 0, readings: [], bakes: 0, stop: 'met', not_recoverable: [] }, ask.world, RAMP_STEPS, ask.targets), 'the start misses both targets').not.toEqual([]);
    const { fit } = await fitWorld(await openHub(), ask);
    expect(notMetByItsOwnBake(fit, ask.world, RAMP_STEPS, ask.targets)).toEqual([]);
    expect(fit.bakes).toBeLessThanOrEqual(200);
  }, TIMEOUT);
});
