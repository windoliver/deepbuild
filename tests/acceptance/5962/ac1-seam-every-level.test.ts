import { describe, expect, it } from 'vitest';
import { GivenSurface, levelRoots, readGlb, wrongPieceShare } from './measure.ts';
import { AC, crateCutAcrossEachSide, passed, proofFile, reading, runGameOnCrate, SEAM_BAND_M, shown, stored, TIMEOUT, withWorld, WRONG_SHARE_MAX } from './helpers.ts';

describe(`${AC[1]} the 1.04 m crate of 48,000 triangles, its texture cut across each side, goes through asset.game and every level draws under 0.1% of its surface from the wrong piece`, () => {
  it(`${AC[1]} the set is done, and at LOD 0 and each LOD of the delivered asset under 0.1% of the surface draws a piece other than the given crate's at the nearest point`, async () => {
    await withWorld(async (w) => {
      const crate = crateCutAcrossEachSide();
      const { game, given } = await runGameOnCrate(w, crate);
      proofFile('ac1-reply.json', game.value);
      proofFile('ac1-given-crate.glb', given);
      passed(game);
      const lods = reading(game, 'lods');
      const bytes = stored(w, game.outputs.asset ?? '');
      proofFile('ac1-asset.glb', bytes);
      const asset = readGlb(bytes);
      const surface = new GivenSurface(crate);
      const shares = levelRoots(asset, lods).map((root, level) => wrongPieceShare(asset, level, root, surface, SEAM_BAND_M));
      proofFile('ac1-wrong-piece-share.json', shares);
      expect(shares.length, `one share a level: ${shown(shares)}`).toBe(lods);
      expect(shares.filter((s) => !(s.share < WRONG_SHARE_MAX)), `levels drawing 0.1% or more of their surface from the wrong piece: ${shown(shares)}`).toEqual([]);
    });
  }, TIMEOUT);
});
