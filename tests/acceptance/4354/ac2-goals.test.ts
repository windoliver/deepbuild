import { describe, expect, it } from 'vitest';
import { AC, PLANTED, REAL, goalProblems } from './helpers.ts';

const ID = AC[2];

describe(`${ID} no goal is reached on a NaN value or expression`, () => {
  it(`${ID} goalTest("score") on score = NaN, goalTest("score / denom") on 0 / 0 and goalTest("sqrt(hp)") on hp = -1 each evaluate false, and true on a finite nonzero value`, () => {
    expect(goalProblems(REAL)).toEqual([]);
  });

  it(`${ID} (planted: nonzero-counts-nan) the judge that passes the real goalTest fails an iface.ts keeping at(k) !== 0, naming all three goals`, () => {
    expect(goalProblems(PLANTED['nonzero-counts-nan'])).toEqual([
      'goalTest("score") on score = NaN evaluates true, not false',
      'goalTest("score / denom") on score / denom = 0 / 0 evaluates true, not false',
      'goalTest("sqrt(hp)") on hp = -1 evaluates true, not false',
    ]);
    expect(goalProblems(REAL)).toEqual([]);
  });
});
