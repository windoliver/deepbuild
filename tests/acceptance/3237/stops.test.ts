import { beforeAll, describe, expect, it } from 'vitest';
import { assertionFails, openWorld, passedJourney, readingOf, stepOf, type KeysReading, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

const wrapAt30AbovePayAt2 = (reading: KeysReading): void => {
  for (const [id, stops] of [['wrap', 30], ['pay', 2]] as const) {
    const step = stepOf(reading, id);
    expect(step.state, `step ${id} reads reached`).toBe('reached');
    expect(step.stops, `step ${id} reads reached with ${stops} stops`).toBe(stops);
  }
  const order = reading.steps.map((s) => s.id);
  expect(order.indexOf('wrap'), `step wrap, at 30 stops, is listed above step pay, at 2: ${order.join(', ')}`).toBeLessThan(order.indexOf('pay'));
};

describe('#3237.ab93b8c0 a control that takes focus only after 30 stops reads reached with 30 and is listed above a step reached in 2, and a reading that drops the count fails naming the step', () => {
  it('#3237.ab93b8c0 gift wrap behind 29 links reads reached with 30 stops, listed above pay reached with 2', async () => {
    const { run, options } = await passedJourney(world, 'stops', []);
    wrapAt30AbovePayAt2(await readingOf(run, options));
  }, 600_000);

  it('#3237.ab93b8c0 a planted reading that drops the count from reached steps fails, naming the step', async () => {
    const { run, options } = await passedJourney(world, 'stops', []);
    const reading = await readingOf(run, options, 'drops-reached-count');
    const error = await assertionFails(() => wrapAt30AbovePayAt2(reading));
    expect(error.message).toMatch(/step (wrap|pay) reads reached with \d+ stops/);
  }, 600_000);
});
