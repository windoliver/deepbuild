import { beforeAll, describe, expect, it } from 'vitest';
import { findingsOf, openWorld, passedCheckout, profile, readingOf, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

describe('#3424.00300aa0 two buttons that overlap by 12 px at the narrow width are named together, and stacked with a gap neither is', () => {
  it('#3424.00300aa0 Add tea and Pay overlapping by 12 px are named together in one overlap finding at both narrow runs, and at neither 1280 run', async () => {
    const { run, options } = await passedCheckout(world, ['overlap-12']);
    const reading = await readingOf(run, options);
    for (const name of ['narrow', 'narrow-dark'] as const) {
      const overlaps = findingsOf(profile(reading, name)).filter((f) => f.kind === 'overlap');
      expect(overlaps.length, `the ${name} run names Add tea and Pay together`).toBeGreaterThan(0);
      for (const f of overlaps) {
        expect([f.locator.name, f.with?.locator.name].sort(), `the ${name} overlap at step ${f.step} names both buttons`).toEqual(['Add tea', 'Pay']);
        const [left, right] = [f.box, f.with!.box].sort((a, b) => a.x - b.x);
        expect(Math.round(left!.x + left!.width - right!.x), 'the two boxes overlap by 12 px').toBe(12);
      }
    }
    for (const name of ['fixed', 'dark'] as const) expect(findingsOf(profile(reading, name)).filter((f) => f.kind === 'overlap')).toEqual([]);
  }, 600_000);

  it('#3424.00300aa0 the two buttons stacked with a gap at narrow width are named in no overlap finding', async () => {
    const { run, options } = await passedCheckout(world, ['stacked']);
    const reading = await readingOf(run, options);
    for (const p of reading.profiles) expect(findingsOf(p).filter((f) => f.kind === 'overlap'), `the ${p.name} run names no overlap`).toEqual([]);
  }, 600_000);
});
