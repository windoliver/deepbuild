import { describe, expect, it } from 'vitest';
import { AC, JUDGES, PLANTED, REAL } from './helpers.ts';

const ID = AC[5];
const failing = (m: (typeof PLANTED)[keyof typeof PLANTED]): string[] => Object.entries(JUDGES).filter(([, judge]) => judge(m).length).map(([name]) => name);

describe(`${ID} each planted iface.ts fails the new tests on its reverted line alone`, () => {
  it(`${ID} the planted range-skips-nan fails only the range judge, and the real iface.ts passes the range, goal, always and order judges`, () => {
    expect(failing(PLANTED['range-skips-nan'])).toEqual(['range']);
    expect(failing(REAL)).toEqual([]);
  });

  it(`${ID} the planted nonzero-counts-nan fails the goal, always and order judges and not the range judge, and the real iface.ts passes all four`, () => {
    expect(failing(PLANTED['nonzero-counts-nan'])).toEqual(['goal', 'always', 'order']);
    expect(failing(REAL)).toEqual([]);
  });
});
