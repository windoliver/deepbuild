import { describe, expect, it } from 'vitest';
import { readGlb } from './measure.ts';
import { AC, CRATE_TRIANGLES, crateCutIntoSixHundredPieces, LOD0_BUDGET, passed, proofFile, reading, runGameOnCrate, setOf, shown, stored, TIMEOUT, trianglesUnder, withWorld } from './helpers.ts';

describe(`${AC[2]} the same crate with its texture cut into 600 pieces still meets LOD 0's triangle budget`, () => {
  it(`${AC[2]} the 600-piece crate's set is done and its delivered LOD 0 holds at most the small_prop budget's 2,000 triangles`, async () => {
    await withWorld(async (w) => {
      const crate = crateCutIntoSixHundredPieces();
      expect(new Set(crate.pieceOf).size).toBe(600);
      expect(crate.indices.length / 3).toBe(CRATE_TRIANGLES);
      const { game, given } = await runGameOnCrate(w, crate);
      proofFile('ac2-reply.json', game.value);
      proofFile('ac2-given-crate.glb', given);
      passed(game);
      const set = setOf(w, game);
      expect(set.budget?.triangles?.[0], `the set's LOD 0 budget: ${shown(set.budget)}`).toBe(LOD0_BUDGET);
      const bytes = stored(w, game.outputs.asset ?? '');
      proofFile('ac2-asset.glb', bytes);
      const lod0 = trianglesUnder(readGlb(bytes), 0);
      proofFile('ac2-lod0-triangles.json', { delivered: lod0, reading: reading(game, 'lod0_triangles'), budget: LOD0_BUDGET });
      expect(lod0, 'the triangles under node 0 of the delivered asset').toBeLessThanOrEqual(LOD0_BUDGET);
      expect(reading(game, 'lod0_triangles'), 'the receipt reads LOD 0 as delivered').toBe(lod0);
    });
  }, TIMEOUT);
});
