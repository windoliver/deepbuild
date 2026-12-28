import { describe, expect, it } from 'vitest';
import { AC, SMALL, assetOf, brickCountOf, convertToSparse, failsNaming, invalidFailures, majorantFailures, none, packedPlume, takeIn, vdbFile, volumeFailures, withZeroedMajorants } from './helpers.ts';

const ID = AC[4];
const CAP = 100_000_000;

describe(`${ID} a packer that keeps one global majorant is caught`, () => {
  it(`${ID} a planted packer that computes one global majorant and writes zeros for each brick's keeps every voxel, fails the majorant check at every brick, and has its asset refused at intake`, () => {
    const own = withZeroedMajorants(packedPlume(SMALL, CAP));
    failsNaming(majorantFailures(own), ['brick 0 stores the majorant 0,'], 'the zeroed majorants this suite crafts');
    none(invalidFailures(takeIn(own), "the crafted asset of zeroed majorants"), 'intake of zeroed majorants');

    const planted = assetOf(convertToSparse(vdbFile(SMALL), SMALL, CAP, 'sparse_global_majorant'), 'the 64³ volume from the planted packer');
    none(volumeFailures(planted, SMALL), "the planted packer's voxels");
    const failures = majorantFailures(planted).filter((f) => f.includes('stores the majorant 0,'));
    failsNaming(failures, ['brick 0 stores the majorant 0,'], 'DEEP_4000_PLANT=sparse_global_majorant');
    expect(failures.length, 'the bricks whose majorant the planted packer zeroed').toBe(brickCountOf(planted));
  }, 300_000);
});
