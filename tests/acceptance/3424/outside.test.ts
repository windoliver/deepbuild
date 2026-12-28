import { beforeAll, describe, expect, it } from 'vitest';
import type { LayoutReading } from '../../../packages/checks-journey/src/index.ts';
import { assertionFails, findingsOf, openWorld, passedCheckout, PROFILES, readingOf, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

const readsNoFindingAtAnyProfile = (reading: LayoutReading, shop: string): void => {
  for (const p of reading.profiles) expect(findingsOf(p), `${shop} reads no finding at the ${p.name} profile`).toEqual([]);
};

describe('#3424.37cef72c a shop whose pay control sits 500 px from the left passes at 1280 wide, and its narrow reading names the pay step, the control and its box as outside the viewport', () => {
  it('#3424.37cef72c the narrow reading names the pay step, the Pay button and its box at x 500 outside the 390 px viewport', async () => {
    const { run, options } = await passedCheckout(world, ['pay-at-500']);
    const reading = await readingOf(run, options);
    for (const name of ['narrow', 'narrow-dark'] as const) {
      const p = reading.profiles.find((q) => q.name === name)!;
      expect(p).toMatchObject(PROFILES[name]);
      const outside = findingsOf(p).filter((f) => f.kind === 'outside-viewport');
      expect(outside, `the ${name} reading names the Pay button outside the viewport at the pay step`).toEqual([
        expect.objectContaining({ step: 'pay', locator: expect.objectContaining({ role: 'button', name: 'Pay' }) }),
      ]);
      expect(outside[0]!.box.x).toBeGreaterThanOrEqual(499);
      expect(outside[0]!.box.x).toBeLessThanOrEqual(501);
      expect(outside[0]!.box.width).toBe(100);
    }
    for (const name of ['fixed', 'dark'] as const) {
      const p = reading.profiles.find((q) => q.name === name)!;
      expect(findingsOf(p).filter((f) => f.kind === 'outside-viewport'), `at 1280 wide (${name}) the Pay button is inside`).toEqual([]);
    }
  }, 600_000);
});

describe('#3424.9afde3df the same shop with the control wrapped under the cart reads no finding at any profile, and a reader reporting every control right of 390 px fails naming the twin', () => {
  it('#3424.9afde3df the shop with Pay at 500 px wide and wrapped under the cart at narrow width reads no finding at any of the four profiles', async () => {
    const { run, options } = await passedCheckout(world, ['pay-wraps']);
    readsNoFindingAtAnyProfile(await readingOf(run, options), 'the wrapped shop');
  }, 600_000);

  it('#3424.9afde3df a planted reader that reports every control right of 390 px fails, naming the wrapped shop', async () => {
    const { run, options } = await passedCheckout(world, ['pay-wraps']);
    const reading = await readingOf(run, options, 'reads-right-of-390-as-outside');
    const error = await assertionFails(() => readsNoFindingAtAnyProfile(reading, 'the wrapped shop'));
    expect(error.message).toMatch(/the wrapped shop reads no finding/);
  }, 600_000);
});
