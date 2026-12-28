import { describe, expect, it } from 'vitest';
import { GONE, LATE, NAMES } from './fixtures.ts';
import { AC, TIMEOUT, numberProblems, numbered, packs, ringOf, show } from './helpers.ts';

describe(`${AC[2]} a name keep holds that the inputs no longer have`, () => {
  it(`${AC[2]} packed a third time with keep the second index and ${GONE} gone, the index lists ${GONE} under retired with 10, cell 10 is all alpha 0, and every other number is unchanged`, async () => {
    const [, two, three] = await packs(3);
    expect(three!.index.retired, `the third index lists ${GONE} under retired with 10: ${show(three!.index.raw, 600)}`).toEqual({ [GONE]: 10 });
    expect(Object.keys(three!.index.numbers), `${GONE} is no longer among the third index's names`).not.toContain(GONE);
    expect(numberProblems(three!.index.numbers, numbered(NAMES[3], two!.index.numbers)), 'every other number is the second index\'s').toEqual([]);
    expect(Object.keys(three!.index.numbers).sort(), 'the third index names the third pack\'s inputs and nothing else').toEqual([...NAMES[3]].sort());
    const lit = ringOf(three!.atlas, 10).flatMap((p, i) => (p[3] === 0 ? [] : [`pixel ${i} of cell 10's ring-and-cell square has alpha ${p[3]}`]));
    expect(lit.slice(0, 8), 'cell 10 and its padding ring are all alpha 0').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} a fourth pack that adds ${LATE} with keep the third index gives it 41, and every other number is unchanged`, async () => {
    const [, , three, four] = await packs(4);
    expect(numberProblems(four!.index.numbers, { [LATE]: 41 }), `${LATE} takes the next number above the highest keep ever gave, never retired 10`).toEqual([]);
    expect(numberProblems(four!.index.numbers, numbered(NAMES[3], three!.index.numbers)), 'every other number is the third index\'s').toEqual([]);
  }, TIMEOUT);
});
