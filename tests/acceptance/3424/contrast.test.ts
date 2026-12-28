import { beforeAll, describe, expect, it } from 'vitest';
import { findingsOf, openWorld, passedCheckout, profile, readingOf, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

const RATIO_333_ON_111 = 1.4945;

describe('#3424.0e95e455 body text of ink #333 on a dark fill of #111 reads a contrast finding with its ratio in the dark runs and none in the light ones, and its twin at 4.5:1 reads none', () => {
  it('#3424.0e95e455 #333 on #111 reads a contrast finding of ratio 1.49 in both dark runs and none in either light run', async () => {
    const { run, options } = await passedCheckout(world, ['dark-333']);
    const reading = await readingOf(run, options);
    for (const name of ['dark', 'narrow-dark'] as const) {
      const contrast = findingsOf(profile(reading, name)).filter((f) => f.kind === 'contrast');
      expect(contrast.length, `the ${name} run reads a contrast finding on the body text`).toBeGreaterThan(0);
      expect(contrast.some((f) => f.step === 'open'), `the ${name} run reads it on the cart step`).toBe(true);
      for (const f of contrast) expect(Math.abs(f.ratio! - RATIO_333_ON_111), `the ${name} finding carries the ratio of #333 on #111, read ${f.ratio}`).toBeLessThan(0.01);
    }
    for (const name of ['fixed', 'narrow'] as const) {
      expect(findingsOf(profile(reading, name)).filter((f) => f.kind === 'contrast'), `the light ${name} run reads no contrast finding`).toEqual([]);
    }
  }, 600_000);

  it('#3424.0e95e455 body text at 4.5:1 on #111 reads no contrast finding in any run', async () => {
    const { run, options } = await passedCheckout(world, ['dark-4.5']);
    const reading = await readingOf(run, options);
    for (const p of reading.profiles) expect(findingsOf(p).filter((f) => f.kind === 'contrast'), `the ${p.name} run reads no contrast finding at 4.5:1`).toEqual([]);
  }, 600_000);
});
