import { describe, expect, it } from 'vitest';
import { CRITERIA, RUNS, TIMEOUT, alternate, prebuildReleases, wrapperDrop } from './helpers.ts';

const releases = prebuildReleases();
const WANT = 0.4;

describe(`${CRITERIA[4]} the wrapper's time outside Rapier's own step drops by at least 40% on the 800-body drop`, () => {
  it(`${CRITERIA[4]} alternated with the merge base, ${RUNS} release runs a side, the per-step wrapper time drops by at least 40%`, () => {
    const r = alternate(releases());
    const d = wrapperDrop(r.base, r.here, 'this checkout');
    expect(d.drop, d.text).toBeGreaterThanOrEqual(WANT);
  }, TIMEOUT);
});
