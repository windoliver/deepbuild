import { afterAll, describe, expect, it } from 'vitest';
import { AC, BUILD_COMMAND, checkoutCopyWith, commandRunOfSeededBugFix, playSeededBug, removeCopies, runText } from './helpers.ts';

afterAll(removeCopies, 120_000);

describe(`${AC[1]} with deep-js-list absent, the kit case seeded-bug reads BLOCKED on its twin, naming ${BUILD_COMMAND}`, () => {
  it(`${AC[1]} a command run of seeded-bug's fixed cart test from a checkout with no deep-js-list built reads missing, naming deep-js-list and ${BUILD_COMMAND}, not evidence altered report`, async () => {
    const copy = checkoutCopyWith(['deep-hook', 'deep-evidence']);
    const run = await commandRunOfSeededBugFix(copy);
    const text = runText(run);
    expect(run.outcome, text).toBe('missing');
    expect(run.mask, text).not.toBe('evidence altered report');
    expect(text).toContain('deep-js-list');
    expect(text).toContain(BUILD_COMMAND);
  }, 360_000);

  it(`${AC[1]} the kit plays seeded-bug from a checkout with no deep-js-list built, and its twin reads BLOCKED, naming ${BUILD_COMMAND}`, async () => {
    const copy = checkoutCopyWith(['deep-hook', 'deep-evidence']);
    const { twin, output } = await playSeededBug(copy);
    expect(twin.outcome, output).toBe('BLOCKED');
    expect(twin.reasons, output).toContain(BUILD_COMMAND);
  }, 1_560_000);
});
