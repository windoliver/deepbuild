import { beforeAll, describe, expect, it } from 'vitest';
import { assertionFails, openWorld, passedJourney, readingOf, stepOf, type KeysReading, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

const payNotReachedAfterOneCycle = (reading: KeysReading): void => {
  const pay = stepOf(reading, 'pay');
  expect(pay.state, 'step pay, a div with no tab stop, reads not reached').toBe('not reached');
  expect(pay.locator, 'step pay is named with its locator').toEqual({ role: 'button', name: 'Pay', within: { role: 'region', name: 'Actions' } });
  expect(pay.stops, 'step pay names the stop count of one full cycle of Tab: Add tea, then one press more').toBe(2);
};

describe('#3237.859b37e2 a pay control that is a div with a click handler and no tab stop passes by pointer and its keys reading names the pay step not reached after one full cycle of Tab, with its locator and stop count', () => {
  it('#3237.859b37e2 the div pay shop passes its checkout journey and reads pay not reached after 2 stops with the Pay locator', async () => {
    const { run, options } = await passedJourney(world, 'checkout', ['pay-div']);
    payNotReachedAfterOneCycle(await readingOf(run, options));
  }, 600_000);
});

describe('#3237.09ae3bd3 the pay control as a button reads reached on every step, and a runner that clicks by pointer when focus is not found fails naming the step', () => {
  it('#3237.09ae3bd3 the button pay shop reads reached on every step, pay after 2 stops', async () => {
    const { run, options } = await passedJourney(world, 'checkout', []);
    const reading = await readingOf(run, options);
    expect(reading.steps.map((s) => [s.id, s.state]).sort()).toEqual([['open', 'reached'], ['pay', 'reached']]);
    expect(stepOf(reading, 'pay').stops).toBe(2);
  }, 600_000);

  it('#3237.09ae3bd3 a planted runner that sends a pointer click when focus is not found reads the div reached and fails, naming the pay step', async () => {
    const { run, options } = await passedJourney(world, 'checkout', ['pay-div']);
    const reading = await readingOf(run, options, 'pointer-when-unfocused');
    const error = await assertionFails(() => payNotReachedAfterOneCycle(reading));
    expect(error.message).toMatch(/step pay/);
  }, 600_000);
});
