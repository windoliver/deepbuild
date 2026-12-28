import { describe, expect, it } from 'vitest';
import { AC, PLANTED, REAL, rangeProblems, rangedPlaytest } from './helpers.ts';

const ID = AC[1];

describe(`${ID} a NaN in a ranged name's array is out of its range`, () => {
  it(`${ID} outOfRange([NaN], [0, 100]) and outOfRange([[50, NaN]], [0, 100]) each return the offending step, row and NaN`, () => {
    expect(rangeProblems(REAL)).toEqual([]);
  });

  it(`${ID} a run whose score, ranged [0, 100], is NaN at step 1 fails play.out_of_range in runPlaytest, naming row 0, NaN and step 1`, async () => {
    const result = await rangedPlaytest([10, NaN, 20]);
    const messages = result.failures.map((f) => f.message);
    const out = messages.filter((m) => m.startsWith('play.out_of_range'));
    expect(out, messages.join('\n')).toHaveLength(1);
    expect(out[0]).toMatch(/\bscore\b/);
    expect(out[0]).toMatch(/\brow 0\b/);
    expect(out[0]).toMatch(/\bNaN\b/);
    expect(out[0]).toMatch(/\bstep 1\b/);
    expect(result.outcome).toBe('failed');
  });

  it(`${ID} (planted: range-skips-nan) the judge that passes the real outOfRange fails an iface.ts keeping v < range[0] || v > range[1], naming both calls`, () => {
    expect(rangeProblems(PLANTED['range-skips-nan'])).toEqual([
      'outOfRange([NaN], [0, 100]) returns undefined, not {"step":0,"row":0,"value":"NaN"}',
      'outOfRange([[50, NaN]], [0, 100]) returns undefined, not {"step":0,"row":1,"value":"NaN"}',
    ]);
    expect(rangeProblems(REAL)).toEqual([]);
  });
});
