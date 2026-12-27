import { describe, expect, it } from 'vitest';
import { verdict, type Result } from '../../../packages/verdicts/src/index.ts';
import { checkOf, claim, COMMIT, check, failure, highest, int, mulberry32, pick, reqId, requirement, RESULTS, run } from '../28/helpers.ts';
import { combine, ROWS, rowOf } from './rows.ts';

const REPRESENTATIVE: Record<Result, string> = {
  PASS: 'otherwise', pending: 'running', INCONCLUSIVE: 'flaky', BLOCKED: 'missing', INVALID: 'ran nothing', FAIL: 'all failed',
};
const fragFor = (result: Result, i: number) => rowOf(REPRESENTATIVE[result])[2](i);

describe('#28.b0349b5a property tests cover every precedence pair', () => {
  it('each representative check alone has its own result', () => {
    for (const r of RESULTS) expect(verdict(combine(fragFor(r, 1))).outcome, r).toBe(r);
  });

  it('for every ordered pair of results, a claim with one check of each is the higher by precedence', () => {
    const wrong: string[] = [];
    for (const a of RESULTS) for (const b of RESULTS) {
      const v = verdict(combine(fragFor(a, 1), fragFor(b, 2)));
      const want = highest([a, b]);
      if (v.outcome !== want) wrong.push(`${a} with ${b}: ${v.outcome}, want ${want}`);
    }
    expect(wrong).toEqual([]);
  });

  it('on 500 seeded claims of one to five checks, the claim is the highest of its checks', () => {
    const wrong: string[] = [];
    for (let seed = 1; seed <= 500; seed++) {
      const rng = mulberry32(seed);
      const results = Array.from({ length: 1 + int(rng, 5) }, () => pick(rng, RESULTS));
      const v = verdict(combine(...results.map((r, i) => fragFor(r, i + 1))));
      if (v.outcome !== highest(results)) wrong.push(`seed ${seed} [${results.join(', ')}]: ${v.outcome}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe('#28.cbcffc85 every rule is tested and the highest by precedence wins', () => {
  it('a check BLOCKED as inherited beside one that failed on every real run makes the claim FAIL', () => {
    const tax = 'cart.test.ts › rounds tax';
    const inherited = check('npm-test', { source: 'spec', base: { outcome: 'failed', on_assertion: true, failed_tests: [tax] } });
    const failing = check('unit', { covers: [reqId(2)] });
    const v = verdict(claim({
      requirements: [requirement(1), requirement(2)], checks: [inherited, failing],
      runs: [run(inherited, COMMIT, 'failed', { failures: [failure(tax)] }), run(failing, COMMIT, 'failed')],
    }));
    expect(checkOf(v, 'npm-test').outcome).toBe('BLOCKED');
    expect(checkOf(v, 'npm-test').inherited).toBe(true);
    expect(checkOf(v, 'unit').outcome).toBe('FAIL');
    expect(v.outcome).toBe('FAIL');
  });

  it('a check missing a secret beside one that ran nothing makes the claim INVALID', () => {
    const pay = check('pay');
    const empty = check('empty', { covers: [reqId(2)] });
    const v = verdict(claim({
      requirements: [requirement(1), requirement(2)], checks: [pay, empty],
      runs: [run(pay, COMMIT, 'missing'), run(empty, COMMIT, 'ran_nothing')],
    }));
    expect(checkOf(v, 'pay').outcome).toBe('BLOCKED');
    expect(checkOf(v, 'empty').outcome).toBe('INVALID');
    expect(v.outcome).toBe('INVALID');
  });

  it('each row of the rule table, alone on a claim, gives its result', () => {
    const wrong: string[] = [];
    for (const [name, want, make] of ROWS) {
      const v = verdict(combine(make(1)));
      if (v.outcome !== want) wrong.push(`${name}: ${v.outcome}, want ${want}`);
    }
    const none = verdict(claim({ requirements: [requirement(1)], checks: [] }));
    if (none.outcome !== 'INVALID') wrong.push(`no check: ${none.outcome}, want INVALID`);
    expect(wrong).toEqual([]);
  });

  it('for every pair of rows on one claim, the higher by precedence wins', () => {
    const wrong: string[] = [];
    for (const [a, ra, ma] of ROWS) for (const [b, rb, mb] of ROWS) {
      const v = verdict(combine(ma(1), mb(2)));
      const want = highest([ra, rb]);
      if (v.outcome !== want) wrong.push(`${a} with ${b}: ${v.outcome}, want ${want}`);
    }
    expect(wrong).toEqual([]);
  });
});
