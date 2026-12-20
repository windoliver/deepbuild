import { expect, it } from 'vitest';
import { ASSET_TOOLS, impostorAtLShape4, pixelsOf, sha256 } from './helpers.ts';

it('AC1 the impostor tool writes the same atlas bytes and receipt at l-shape-4 whichever deflate implementation compresses its same pixels', () => {
  const thisNode = impostorAtLShape4(ASSET_TOOLS, 'this node');
  const another = impostorAtLShape4(ASSET_TOOLS, 'another deflate');
  expect(pixelsOf(another.atlas), 'the two runs drew different pixels, so they say nothing about the deflate').toEqual(pixelsOf(thisNode.atlas));
  expect(sha256(another.atlas), 'the atlas hash moved with the deflate implementation while its pixels stayed').toBe(sha256(thisNode.atlas));
  expect(another.receipt).toBe(thisNode.receipt);
}, 120_000);
