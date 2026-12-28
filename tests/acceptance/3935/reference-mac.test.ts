import { describe, expect, it } from 'vitest';
import { budgetGateSkipsOn, MAC17_10, UNLISTED_MAC16_5 } from './helpers.ts';

const NOT_REFERENCE = /not a reference Mac/;

describe('#3935.05130f82 AC1 the budgets of suites 29, 31, 46 and 315 recognize Mac17,10 as a reference Mac', () => {
  it('#3935.05130f82 AC1 suites 29, 31, 46 and 315 no longer skip a Mac17,10 / Apple M5 Max / 64 GiB as not a reference Mac, and still skip an unlisted Mac16,5 as one', () => {
    const mac17 = budgetGateSkipsOn(MAC17_10);
    const unlisted = budgetGateSkipsOn(UNLISTED_MAC16_5);
    expect(Object.entries(mac17).filter(([, skip]) => NOT_REFERENCE.test(skip ?? '')), 'suites skipping a Mac17,10 as not a reference Mac').toEqual([]);
    expect(Object.entries(unlisted).filter(([, skip]) => !NOT_REFERENCE.test(skip ?? '')), 'suites taking an unlisted Mac16,5 for a reference Mac').toEqual([]);
  });

  it('#3935.05130f82 AC1 a Mac17,10 on macOS 26 on mains, Low Power Mode off, thermal state nominal, whose pmset -g prints powermode, runs the budgets of suites 29, 31, 46 and 315 instead of skipping them', () => {
    expect(budgetGateSkipsOn(MAC17_10)).toEqual({ '29': null, '31': null, '46': null, '315': null });
  });
});
