import { beforeAll, describe, expect, it } from 'vitest';
import type { LayoutReading } from '../../../packages/checks-journey/src/index.ts';
import { assertionFails, openWorld, passedCheckout, PROFILES, readingOf, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

const fourRunsFourKeys = (reading: LayoutReading): void => {
  const keys = reading.profiles.map((p) => p.key);
  for (const p of reading.profiles) {
    expect(p, `the ${p.name} run names its size and theme`).toMatchObject(PROFILES[p.name]);
    expect(p.environment.viewport, `the ${p.name} run's environment profile names its size`).toBe(`${p.width}x${p.height}`);
    expect(p.environment.color_scheme, `the ${p.name} run's environment profile names its theme`).toBe(p.theme);
    expect(keys.filter((k) => k === p.key).length, `the ${p.name} run has a key of its own`).toBe(1);
  }
};

describe('#3424.52e9db87 a result at 1280 wide in light never carries to a narrow or dark run: the four runs have four keys, and a runner that reuses one fails naming the profile', () => {
  it('#3424.52e9db87 the four runs carry four distinct keys, each with an environment profile naming its size and theme', async () => {
    const { run, options } = await passedCheckout(world, ['pay-wraps']);
    fourRunsFourKeys(await readingOf(run, options));
  }, 600_000);

  it('#3424.52e9db87 a planted runner that reuses the 1280 light key across profiles fails, naming a narrow or dark profile', async () => {
    const { run, options } = await passedCheckout(world, ['pay-wraps']);
    const reading = await readingOf(run, options, 'one-key-across-profiles');
    const error = await assertionFails(() => fourRunsFourKeys(reading));
    expect(error.message).toMatch(/the (narrow|dark|narrow-dark|fixed) run has a key of its own/);
  }, 600_000);
});
