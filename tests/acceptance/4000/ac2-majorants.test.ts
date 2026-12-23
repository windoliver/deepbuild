import { describe, it } from 'vitest';
import { AC, CRAFTED_DIMS, PEAKED, SMALL, acceptedFailures, assetOf, convertToSparse, craftedAsset, failsNaming, invalidFailures, majorantFailures, none, takeIn, vdbFile, withHalf, withMajorant } from './helpers.ts';

const ID = AC[2];
const CAP = 100_000_000;
const HALF_NAN = 0x7e00;

describe(`${ID} every brick's majorant is its greatest voxel, and intake holds it`, () => {
  it(`${ID} every brick of a converted volume stores exactly its least and greatest voxel, and an asset with one majorant understated by 0.01 fails naming the brick`, () => {
    failsNaming(majorantFailures(withMajorant(craftedAsset(CAP), PEAKED.brick, PEAKED.peak - 0.01)), [`brick ${PEAKED.brick} stores the majorant 1.74`], 'an understated majorant');
    none(majorantFailures(assetOf(convertToSparse(vdbFile(SMALL), SMALL, CAP), 'the 64³ volume')), "the converted volume's majorants");
  }, 300_000);

  it(`${ID} a crafted asset is taken in as it is, and refused with volume.sparse_invalid once a majorant understates one voxel by 0.01 or a voxel is NaN`, () => {
    const right = craftedAsset(CAP);
    none(majorantFailures(right), "the crafted asset's own majorants");
    none(acceptedFailures(takeIn(right), right, 'the crafted asset'), 'intake of the crafted asset');
    none(invalidFailures(takeIn(withMajorant(right, PEAKED.brick, PEAKED.peak - 0.01)), 'the asset whose majorant understates one voxel by 0.01'), 'intake of an understated majorant');
    none(invalidFailures(takeIn(withHalf(right, CRAFTED_DIMS, PEAKED.brick, PEAKED.beside, () => HALF_NAN)), 'the asset with a NaN voxel'), 'intake of a NaN voxel');
  }, 300_000);
});
