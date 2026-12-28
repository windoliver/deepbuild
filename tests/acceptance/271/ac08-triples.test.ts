import { describe, expect, it } from 'vitest';
import { claimsBothTriples } from '../183/triples.ts';
import { AC, TIMEOUT, bakeNav, graphBytes } from './helpers.ts';
import { ledgeLevel, linkParams, threeBlocks, wallLevel, wallParams } from './level.ts';
import { otherMachineMisses, writeJobFor } from './triples.ts';

describe(`${AC[8]} the three-block, slab and wall levels' nav.graph@2 graphs are the same bytes on macOS arm64 and Linux x86_64`, () => {
  it(`${AC[8]} the job still claims the same bytes on both triples, each level's nav.graph@2 is the same bytes twice here, and the Linux x86_64 export holds them; without that export the test is INCONCLUSIVE`, async () => {
    await claimsBothTriples();
    const levels = { 'three-blocks': [linkParams(), threeBlocks()], slab: [linkParams(), ledgeLevel()], wall: [wallParams(), wallLevel()] } as const;
    const here: Record<string, Buffer> = {};
    for (const [name, [params, from]] of Object.entries(levels)) {
      here[name] = (await bakeNav(params, from, 2)).bytes;
      expect((await graphBytes(params, from)).equals(here[name]!), `${name}: baked again here, the same bytes`).toBe(true);
      writeJobFor(name, params, from);
    }
    expect(otherMachineMisses(here), 'the Linux x86_64 graphs are this machine\'s bytes').toEqual([]);
  }, TIMEOUT);
});
