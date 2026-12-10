import { beforeAll, describe, expect, it } from 'vitest';
import { assertionFails, openWorld, passedJourney, readingOf, stepOf, type KeysReading, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

const giftCardStopsAfter41 = (reading: KeysReading): void => {
  const card = stepOf(reading, 'gift-card');
  expect(card.state, 'step gift-card, outside the tab order, reads not reached').toBe('not reached');
  expect(card.stops, 'step gift-card stops after 41 presses: 40 focusable elements and one more').toBe(41);
};

describe('#3237.3f601bb0 a page with 40 focusable elements and a control outside the tab order stops after 41 presses, and an unbounded Tab runner runs past its step\'s deadline and fails naming the step', () => {
  it('#3237.3f601bb0 the gift card div behind 40 links reads not reached after 41 presses', async () => {
    const { run, options } = await passedJourney(world, 'many', []);
    giftCardStopsAfter41(await readingOf(run, options));
  }, 600_000);

  it('#3237.3f601bb0 a planted runner that presses Tab without a bound overruns the gift-card step\'s deadline and fails, naming the step', async () => {
    const { run, options } = await passedJourney(world, 'many', []);
    const reading = await readingOf(run, options, 'unbounded-tab');
    expect(reading.outcome, 'the unbounded runner runs past the step\'s deadline').toBe('overran');
    const error = await assertionFails(() => giftCardStopsAfter41(reading));
    expect(error.message).toMatch(/step gift-card/);
  }, 600_000);
});
