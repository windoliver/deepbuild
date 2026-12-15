import { describe, it } from 'vitest';
import { FULL, TIMEOUT, useBuilds, useChildren, useTemp } from '../549/helpers.ts';
import { AC3, presentedClean, refusedForMargins, refusedForRegion, showEach } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();

describe(`${AC3} a nine_patch@1 over a stored 64 × 64 picture, shown with deep_show`, () => {
  it(`${AC3} margins wider or taller than the region are refused with ui.nine_patch_margins, the region being the whole picture when none is named, and margins that just fit are presented`, async () => {
    const [wide, tall, narrow, snug] = await showEach(builds.show(), temp, [
      { margins: [40, 10, 30, 10] },
      { margins: [10, 40, 10, 30] },
      { margins: [20, 8, 20, 8], region: [0, 0, 32, 32] },
      { margins: [34, 24, 30, 40] },
    ], 'margins against the region');
    refusedForMargins(wide!, 'left 40 + right 30 = 70 over the 64 px wide picture, no region');
    refusedForMargins(tall!, 'top 40 + bottom 30 = 70 over the 64 px tall picture, no region');
    refusedForMargins(narrow!, 'left 20 + right 20 = 40 over region [0, 0, 32, 32]');
    presentedClean(snug!, 'left 34 + right 30 = 64 and top 24 + bottom 40 = 64, no region');
  }, TIMEOUT);

  it(`${AC3} a region that leaves the stored picture, in part or whole, is refused with out_of_range at the region, and one that ends at its edges is presented`, async () => {
    const [part, whole, inside] = await showEach(builds.show(), temp, [
      { margins: [10, 20, 30, 40], region: [40, 40, 64, 64] },
      { margins: [4, 4, 4, 4], region: [64, 0, 32, 32] },
      { margins: [4, 4, 4, 4], region: [32, 32, 32, 32] },
    ], 'regions against the stored picture');
    refusedForRegion(part!, 'region [40, 40, 64, 64], in part past the 64 × 64 picture');
    refusedForRegion(whole!, 'region [64, 0, 32, 32], wholly past the 64 × 64 picture');
    presentedClean(inside!, 'region [32, 32, 32, 32], which ends at the picture\'s edges');
  }, TIMEOUT);
});
