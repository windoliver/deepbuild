import { describe, expect, it } from 'vitest';
import { VORONOI_CASES, drawCases, parityProblems, requireGpu, useBin, useOut } from './helpers.ts';

const ID = '#4009.61fb5806';
const bin = useBin();
const out = useOut();

describe(`${ID} a voronoi_3d hash built on platform trig fails criterion 1's parity`, () => {
  it(`${ID} under the planted voronoi_trig_hash, criterion 1's voronoi_3d parity check finds GPU values past 1e-4 of the CPU reference, while the shipped hash passes it`, () => {
    requireGpu();
    expect(parityProblems(drawCases(bin(), out(), VORONOI_CASES)), 'the shipped voronoi_3d matches its reference').toEqual([]);
    const planted = parityProblems(drawCases(bin(), out(), VORONOI_CASES, 'voronoi_trig_hash'));
    expect(planted.length, 'the planted trig hash fails parity on at least one feature').toBeGreaterThan(0);
  }, 3_600_000);
});
