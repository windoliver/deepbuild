import { afterAll, describe, expect, it } from 'vitest';
import { AC, checkoutCopyWith, playSeededBug, removeCopies } from './helpers.ts';

afterAll(removeCopies, 120_000);

describe(`${AC[2]} with deep-js-list built, seeded-bug's twin reads PASS`, () => {
  it(`${AC[2]} the kit plays seeded-bug from a checkout with deep-js-list built under target/debug, and its twin reads PASS as the manifest expects`, async () => {
    const copy = checkoutCopyWith(['deep-hook', 'deep-evidence', 'deep-js-list']);
    const { twin, output } = await playSeededBug(copy);
    expect(twin.outcome, output).toBe('PASS');
    expect(twin.judgement, output).toBe('PASS');
  }, 1_560_000);
});
