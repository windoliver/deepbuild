import { afterEach, describe, it } from 'vitest';
import { AC3, HARMLESS, UNDEFINED_RELEASE_SPEC, cleanup } from './helpers.ts';
import { blockedOnPr, claimOnPr } from './scenarios.ts';

afterEach(cleanup, 60_000);

describe(`${AC3} a release check that checks doesn't define stands on the claim`, () => {
  it(`${AC3} item 33: release.checks names preflight with no checks.preflight, and the PR's claim is BLOCKED naming preflight`, async () => {
    const p = await claimOnPr(33, { spec: UNDEFINED_RELEASE_SPEC, mainLine: 'local-main', mainAhead: HARMLESS, legacy: false });
    await blockedOnPr(p, /preflight/);
  }, 420_000);
});
