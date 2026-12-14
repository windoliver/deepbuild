import { describe, expect, it } from 'vitest';
import { ADDED, FIRST, ringedSprite } from './fixtures.ts';
import { AC, TIMEOUT, numberProblems, packs, ringOf, sameRing } from './helpers.ts';

describe(`${AC[1]} atlas.pack with keep`, () => {
  it(`${AC[1]} a00 to a39 pack to 0 to 39; packed again with a05b and keep the first index, each of the 40 keeps its number, a05b is 40, and the 40 cells with their padding rings equal the first atlas's`, async () => {
    const [one, two] = await packs(2);
    const first = Object.fromEntries(FIRST.map((n, k) => [n, k]));
    expect(numberProblems(one!.index.numbers, first), 'the first pack gives a00 to a39 the numbers 0 to 39').toEqual([]);
    expect(numberProblems(two!.index.numbers, first), 'packed again with keep the first index, each of the 40 keeps its number').toEqual([]);
    expect(numberProblems(two!.index.numbers, { [ADDED]: 40 }), `${ADDED}, new to the pack, takes the next number above the highest keep gave`).toEqual([]);
    const moved = FIRST.flatMap((n, k) => (sameRing(ringOf(two!.atlas, k), ringOf(one!.atlas, k)) ? [] : [`${n}: cell ${k} with its ring differs from the first atlas's`]));
    expect(moved, 'the 40 kept cells with their padding rings equal the first atlas\'s, cell for cell').toEqual([]);
    expect(sameRing(ringOf(two!.atlas, 40), ringedSprite(ADDED)), `cell 40 holds ${ADDED}'s tile with its edge extruded into its ring`).toBe(true);
  }, TIMEOUT);
});
