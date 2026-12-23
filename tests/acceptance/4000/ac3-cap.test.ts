import { describe, it } from 'vitest';
import { AC, BIG, acceptedFailures, capFailures, convertToSparse, craftedAsset, failsNaming, headerOnlyAsset, none, plumeBytes, takeIn, vdbFile } from './helpers.ts';

const ID = AC[3];
const NOT_THE_CAP = [/was accepted|not with volume\.sparse_cap/];

describe(`${ID} an asset over its max_bytes is refused before its brick pool is allocated`, () => {
  it(`${ID} an asset as long as its max_bytes is taken in and one a byte longer is refused naming both sizes, and so is a 1,024³ asset whose file ends before its bricks, where a planted intake that reads the pool first fails`, () => {
    const { length } = craftedAsset(0);
    const fits = craftedAsset(length);
    none(acceptedFailures(takeIn(fits), fits, 'the asset as long as its max_bytes'), 'intake at the cap');
    none(capFailures(takeIn(craftedAsset(length - 1)), length, length - 1, 'the asset a byte over its max_bytes'), 'intake a byte over the cap');
    const cap = 64 * 1024 * 1024;
    const { asset, bytes } = headerOnlyAsset(cap);
    none(capFailures(takeIn(asset), bytes, cap, 'the asset whose bricks are missing'), 'intake of a header over its cap');
    failsNaming(capFailures(takeIn(asset, 'sparse_cap_after_pool'), bytes, cap, 'the asset whose bricks are missing'), NOT_THE_CAP, 'DEEP_4000_PLANT=sparse_cap_after_pool');
  }, 300_000);

  it(`${ID} a 512³ volume whose file ends before its voxels is refused naming the asset's size and a max_bytes of 1 MiB, and a planted convert that fills the pool first fails`, () => {
    const cap = 1024 * 1024;
    const file = vdbFile(BIG, 'topology');
    none(capFailures(convertToSparse(file, BIG, cap), plumeBytes(BIG), cap, 'the 512³ volume'), 'the convert over its cap');
    failsNaming(capFailures(convertToSparse(file, BIG, cap, 'sparse_cap_after_pool'), plumeBytes(BIG), cap, 'the 512³ volume'), NOT_THE_CAP, 'DEEP_4000_PLANT=sparse_cap_after_pool');
  }, 300_000);
});
