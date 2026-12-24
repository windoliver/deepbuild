import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, fitWorld, openHub, rampAsk, prebuild } from './helpers.ts';

prebuild();

describe(`${AC[3]} the answer doesn't depend on how many trials run at once`, () => {
  it(`${AC[3]} the same seed gives the same bytes with 1 trial at once and with 8`, async () => {
    const hub = await openHub();
    const ask = rampAsk();
    const alone = await fitWorld(hub, { ...ask, trials: 1 });
    const together = await fitWorld(hub, { ...ask, trials: 8 });
    expect(together.fit.patch).toEqual(alone.fit.patch);
    expect(together.sha256).toBe(alone.sha256);
  }, TIMEOUT);

  it(`${AC[3]} a planted job that takes trials in the order they finish returns another patch at 8`, async () => {
    const hub = await openHub();
    const ask = rampAsk();
    const alone = await fitWorld(hub, { ...ask, trials: 1, plant: 'finish-order' });
    const together = await fitWorld(hub, { ...ask, trials: 8, plant: 'finish-order' });
    expect(together.fit.patch).not.toEqual(alone.fit.patch);
  }, TIMEOUT);
});
