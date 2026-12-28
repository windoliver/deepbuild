import { describe, expect, it } from 'vitest';
import { AC, BIG, SMALL, assetOf, convertToSparse, denseHalfBytes, failsNaming, none, occupiedShare, packedPlume, sizeFailures, vdbFile, volumeFailures, withHalf } from './helpers.ts';

const ID = AC[1];
const CAP = 100_000_000;

describe(`${ID} a sparse 512³ volume converts to a small volume.sparse@1 asset that keeps its voxels`, () => {
  it(`${ID} a 512³ volume, 10% occupied by a density sphere and a wisp at two opposite corners, converts to under 20% of the dense grid's bytes with every occupied voxel within half a half-float step, and an asset one step off or as large as the dense grid fails naming the voxel or the bytes`, () => {
    const right = packedPlume(SMALL, CAP);
    none(volumeFailures(right, SMALL), 'the asset this suite packs itself');
    failsNaming(volumeFailures(withHalf(right, SMALL.dims, 100, [1, 2, 3], (bits) => bits + 1), SMALL), [/^voxel \(\d+, \d+, \d+\) holds/], 'an asset one half-float step off at a voxel');
    failsNaming(sizeFailures(denseHalfBytes(BIG.dims), BIG.dims), [String(denseHalfBytes(BIG.dims))], 'an asset as large as the dense grid');

    expect(occupiedShare(BIG), 'the share of the 512³ voxels that is occupied').toBeCloseTo(0.1, 3);
    const asset = assetOf(convertToSparse(vdbFile(BIG), BIG, CAP), 'the 512³ volume');
    none(sizeFailures(asset.length, BIG.dims), "the 512³ asset's size");
    none(volumeFailures(asset, BIG), "the 512³ asset's voxels");
  }, 600_000);
});
