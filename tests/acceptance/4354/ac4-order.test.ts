import { describe, expect, it } from 'vitest';
import { AC, PLANTED, REAL, orderProblems, orderRead } from './helpers.ts';

const ID = AC[4];

describe(`${ID} an order rule's first that evaluates to NaN is not satisfied`, () => {
  it(`${ID} with key NaN at steps 0 and 1 and door true at step 3, the order rule key then door fails playtest.order at step 3, and with key 1 at step 1 it holds`, () => {
    expect(orderProblems(REAL)).toEqual([]);
    expect(orderRead(REAL, [NaN, NaN, 0, 0]).broken.map((b) => [b.code, b.step])).toEqual([['playtest.order', 3]]);
  });

  it(`${ID} (planted: nonzero-counts-nan) the judge that passes the real ruleTest fails an iface.ts keeping at(k) !== 0, whose NaN first lets door pass`, () => {
    expect(orderProblems(PLANTED['nonzero-counts-nan'])).toEqual([
      'order with key NaN at steps 0 and 1 and door true at step 3 breaks [], not [{"code":"playtest.order","rule":"key-before-door","step":3,"values":{"key":0,"door":1}}]',
    ]);
    expect(orderProblems(REAL)).toEqual([]);
  });
});
