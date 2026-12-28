import { describe, expect, it } from 'vitest';
import { AC, PLANTED, REAL, alwaysBroken, alwaysProblems } from './helpers.ts';

const ID = AC[3];

describe(`${ID} an always rule breaks at the first step its name is NaN`, () => {
  it(`${ID} always when "hp" and when "hp != 0", over hp 4, 2, NaN, NaN, 1, each break playtest.always at step 2 naming hp: NaN`, () => {
    expect(alwaysProblems(REAL)).toEqual([]);
    for (const when of ['hp', 'hp != 0']) {
      const [broken] = alwaysBroken(REAL, when);
      expect(broken?.code, when).toBe('playtest.always');
      expect(broken?.step, when).toBe(2);
      expect(broken?.values, when).toEqual({ hp: NaN });
    }
  });

  it(`${ID} (planted: nonzero-counts-nan) the judge that passes the real ruleTest fails an iface.ts keeping at(k) !== 0, naming the rule when "hp"`, () => {
    expect(alwaysProblems(PLANTED['nonzero-counts-nan'])).toEqual([
      'always when "hp" over hp [4,2,"NaN","NaN",1] breaks [], not [{"code":"playtest.always","rule":"alive","step":2,"values":{"hp":"NaN"}}]',
    ]);
    expect(alwaysProblems(REAL)).toEqual([]);
  });
});
