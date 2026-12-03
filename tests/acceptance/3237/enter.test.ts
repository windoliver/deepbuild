import { beforeAll, describe, expect, it } from 'vitest';
import { JOURNEYS, lineOf, openWorld, passedJourney, readingOf, stepOf, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

describe('#3237.2fe29427 a control that takes focus and ignores Enter reads reached and nothing happened, the step\'s own expect named as the failure', () => {
  it('#3237.2fe29427 a focusable div pay with a click handler only reads reached and nothing happened, failing on the pay step\'s expect for the Order status', async () => {
    const { run, options } = await passedJourney(world, 'checkout', ['pay-ignores-enter']);
    const pay = stepOf(await readingOf(run, options), 'pay');
    expect(pay.state).toBe('reached and nothing happened');
    expect(pay.stops).toBe(2);
    expect(pay.failure, 'the pay step names its own expect as the failure').toMatchObject({ file: JOURNEYS.checkout, line: lineOf('checkout', 'pay', 'expect'), assertion: true });
    expect(pay.failure!.message).toMatch(/Order/);
  }, 600_000);
});
