import { describe, expect, it } from 'vitest';
import { AC, REAL, allMessages, formPlay, hpPath, outOfRangeMessages, playtestOf, rangedHp, rangedProblems, type Form } from './helpers.ts';

const ID = AC[2];
const FORMS: Form[] = ['side', 'space'];

describe(`${ID} runPlaytest enforces play.out_of_range on side.units and space.units`, () => {
  it(`${ID} ranged names hp at its path with [0, 100] on a side and on a space interface`, () => {
    expect(rangedProblems(REAL)).toEqual([]);
  });

  it(`${ID} a side run whose h.hp reads -5 at step 1 fails play.out_of_range naming hp, row 0, -5 and step 1`, async () => {
    const result = await playtestOf(rangedHp('side'), { 'h.hp': [[50], [-5], [50]] });
    const out = outOfRangeMessages(result);
    expect(out, allMessages(result)).toHaveLength(1);
    expect(out[0]).toMatch(/\bhp\b/);
    expect(out[0]).toMatch(/\brow 0\b/);
    expect(out[0]).toMatch(/-5\b/);
    expect(out[0]).toMatch(/\bstep 1\b/);
    expect(result.outcome).toBe('failed');
  });

  it(`${ID} a space run whose u.hp reads -5 in row 1 at step 2 fails play.out_of_range naming hp, row 1, -5 and step 2`, async () => {
    const result = await playtestOf(rangedHp('space'), { 'u.hp': [[50, 50], [50, 50], [50, -5]] });
    const out = outOfRangeMessages(result);
    expect(out, allMessages(result)).toHaveLength(1);
    expect(out[0]).toMatch(/\bhp\b/);
    expect(out[0]).toMatch(/\brow 1\b/);
    expect(out[0]).toMatch(/-5\b/);
    expect(out[0]).toMatch(/\bstep 2\b/);
  });

  it(`${ID} side and space runs whose hp stays inside [0, 100] have no play.out_of_range failure`, async () => {
    for (const form of FORMS) {
      const result = await playtestOf(rangedHp(form), { [hpPath(form)]: [[0], [100], [42]] });
      expect(outOfRangeMessages(result), form).toEqual([]);
    }
  });

  it(`${ID} a ranged pos checks every coordinate of its row: a side row [10, 200] fails naming pos, row 1, 200 and step 1`, async () => {
    const play = formPlay('side', { pos: { name: 'h.pos', range: [0, 100] } });
    const result = await playtestOf(play, { 'h.pos': [[[10, 20], [30, 40]], [[10, 20], [10, 200]]] });
    const out = outOfRangeMessages(result);
    expect(out, allMessages(result)).toHaveLength(1);
    expect(out[0]).toMatch(/\bpos\b/);
    expect(out[0]).toMatch(/\brow 1\b/);
    expect(out[0]).toMatch(/\b200\b/);
    expect(out[0]).toMatch(/\bstep 1\b/);
  });

  it(`${ID} a ranged pos whose every coordinate is inside [0, 100] has no play.out_of_range failure on side and space`, async () => {
    for (const form of FORMS) {
      const path = form === 'side' ? 'h.pos' : 'u.pos';
      const play = formPlay(form, { pos: { name: path, range: [0, 100] } });
      const result = await playtestOf(play, { [path]: [[[0, 100], [50, 50]], [[1, 2], [99, 3]]] });
      expect(outOfRangeMessages(result), form).toEqual([]);
    }
  });

  it(`${ID} a space pos row [-1, 5, 5] fails naming pos, row 0 and -1`, async () => {
    const play = formPlay('space', { pos: { name: 'u.pos', range: [0, 100] } });
    const result = await playtestOf(play, { 'u.pos': [[[-1, 5, 5]]] });
    const out = outOfRangeMessages(result);
    expect(out, allMessages(result)).toHaveLength(1);
    expect(out[0]).toMatch(/\bpos\b/);
    expect(out[0]).toMatch(/\brow 0\b/);
    expect(out[0]).toMatch(/-1\b/);
  });
});
