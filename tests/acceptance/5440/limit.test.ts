import { describe, expect, it } from 'vitest';
import { judge, LIMIT, OVER, STRADDLING, UNDER } from './helpers.ts';

describe('#5440.7f9370b2 change samples against a 40 µs limit', () => {
  it('#5440.7f9370b2 five change samples of 31.25 µs pass "40 µs at batch 8"', async () => {
    const r = await judge(LIMIT, UNDER);
    expect([r.outcome, r.timing, r.failures], `${LIMIT} over five change samples of 31.25 µs`).toEqual(['passed', 'counts', '[]']);
  });

  it('#5440.7f9370b2 five change samples of 62.5 µs fail "40 µs at batch 8", naming the claim', async () => {
    const r = await judge(LIMIT, OVER);
    expect([r.outcome, r.timing], `${LIMIT} over five change samples of 62.5 µs: ${r.failures}`).toEqual(['failed', 'counts']);
    expect(r.failures, `the failure of ${LIMIT} names the claim`).toContain(LIMIT);
  });

  it('#5440.7f9370b2 a series with samples at and above 40 µs stays uncounted', async () => {
    const decided = [];
    for (const series of STRADDLING) {
      const r = await judge(LIMIT, series);
      decided.push({ series, outcome: r.outcome, invalid: r.timing === 'INVALID', failures: r.failures });
    }
    expect(decided, JSON.stringify(decided)).toEqual(STRADDLING.map((series) => ({ series, outcome: 'uncounted', invalid: false, failures: '[]' })));
  });
});
