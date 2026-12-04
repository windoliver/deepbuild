import { describe, expect, it } from 'vitest';
import { CRITERIA, RUNS, TIMEOUT, alternate, prebuildReleases, wrapperDrop, wrapperOf } from './helpers.ts';

const releases = prebuildReleases();
const WANT = 0.4;

describe(`${CRITERIA[4]} the wrapper's time outside Rapier's own step drops by at least 40% on the 800-body drop`, () => {
  it(`${CRITERIA[4]} alternated with the merge base, ${RUNS} release runs a side, the per-step wrapper time drops by at least 40%`, () => {
    const r = alternate(releases(), false);
    const d = wrapperDrop(r.base, r.here, 'this checkout');
    expect(d.drop, d.text).toBeGreaterThanOrEqual(WANT);
  }, TIMEOUT);

  it(`${CRITERIA[2]} ${CRITERIA[4]} the planted occurrences_rebuild_uses is measurably slower and fails the alternated check`, () => {
    const r = alternate(releases(), true);
    const here = r.here.map((t, i) => wrapperOf(t, `this checkout run ${i + 1}`));
    const d = wrapperDrop(r.base, r.twin, 'the planted twin');
    expect(Math.min(...d.wrapper), `the twin's fastest run is slower than this checkout's slowest (${here.map((x) => x.toFixed(2)).join(', ')} ms); ${d.text}`).toBeGreaterThan(Math.max(...here));
    expect(d.drop, d.text).toBeLessThan(WANT);
  }, TIMEOUT);
});
