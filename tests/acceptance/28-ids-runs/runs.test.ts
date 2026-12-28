import { describe, expect, it } from 'vitest';
import { conductRun, moreRuns, verdict } from '../../../packages/verdicts/src/index.ts';
import type { ClaimCheck, Run, RunOutcome } from '../../../packages/verdicts/src/index.ts';
import { check, checkOf, claim, COMMIT, failure, reqId, reqOf, run } from '../28/helpers.ts';

const ALL: readonly RunOutcome[] = ['passed', 'failed', 'ran_nothing', 'missing', 'overran', 'stopped', 'uncounted'];
const TEN = { accept: '10%' };

const judge = (c: ClaimCheck, outcomes: readonly RunOutcome[]) => {
  const runs: Run[] = outcomes.map((o) => run(c, COMMIT, o));
  return { runs, v: verdict(claim({ checks: [c], runs })) };
};

describe('#28.31474de1 a check that fails on one real run and passes on another is INCONCLUSIVE with its failing runs; every run failed is FAIL; a loaded timing run counts neither way', () => {
  for (const order of [['failed', 'passed'], ['passed', 'failed']] as const) {
    it(`runs ${order.join(' then ')} on one commit: INCONCLUSIVE naming the failing run, never FAIL or PASS`, () => {
      const { runs, v } = judge(check('unit'), order);
      const failed = runs.find((r) => r.outcome === 'failed')!;
      const result = checkOf(v, 'unit');
      expect(result.outcome).toBe('INCONCLUSIVE');
      expect(v.outcome).toBe('INCONCLUSIVE');
      expect(result.reasons.join('\n')).toContain(failed.run);
      expect(result.counted).toContain(failed.run);
      expect(reqOf(v, reqId(1)).runs.counted).toContain(failed.run);
    });
  }

  it('a 10% check that failed all three of its real runs is FAIL', () => {
    const { v } = judge(check('unit', TEN), ['failed', 'failed', 'failed']);
    expect(checkOf(v, 'unit').outcome).toBe('FAIL');
    expect(v.outcome).toBe('FAIL');
  });

  it('a timing check whose loaded run is uncounted passes on its one clean run, and the loaded run is not counted', () => {
    const timing = check('timing');
    const loaded = run(timing, COMMIT, 'uncounted', { uncounted_because: 'loaded: under one core idle' });
    const clean = run(timing, COMMIT, 'passed');
    const v = verdict(claim({ checks: [timing], runs: [loaded, clean] }));
    const result = checkOf(v, 'timing');
    expect(result.outcome).toBe('PASS');
    expect(result.clean).toBe(1);
    expect(result.counted).toEqual([clean.run]);
    expect(v.outcome).toBe('PASS');
  });

  it('a loaded run beside three failed runs does not make the check flaky: still FAIL', () => {
    const timing = check('timing', TEN);
    const runs = [run(timing, COMMIT, 'failed'), run(timing, COMMIT, 'uncounted', { uncounted_because: 'loaded' }), run(timing, COMMIT, 'failed'), run(timing, COMMIT, 'failed')];
    const v = verdict(claim({ checks: [timing], runs }));
    expect(checkOf(v, 'timing').outcome).toBe('FAIL');
    expect(checkOf(v, 'timing').counted).not.toContain(runs[1]!.run);
  });
});

describe('#28.aca3f78f a 10% check that fails its first run and passes its second is INCONCLUSIVE at once, its open item needs no more runs, and no third run starts', () => {
  it('no third run starts after a fail and a pass', () => {
    expect(moreRuns(TEN, ['failed', 'passed'])).toBe(0);
  });

  it('the verdict is INCONCLUSIVE at once, not pending, and its open item names no runs still needed', () => {
    const { v } = judge(check('unit', TEN), ['failed', 'passed']);
    expect(checkOf(v, 'unit').outcome).toBe('INCONCLUSIVE');
    expect(v.outcome).toBe('INCONCLUSIVE');
    const items = v.open_items.filter((i) => i.check === 'unit');
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.closes_with.runs_needed).toBe(0);
      expect(item.text).not.toMatch(/\b(27|28)\b|still needed|of 29 clean/i);
    }
  });
});

describe('#28.e16d4dbb after a failed run short of its needed runs up to two more start, a pass ends them; all failed is FAIL, a pass is INCONCLUSIVE', () => {
  it('a 10% check: two more runs after one fail, one after two, none after three or after a pass', () => {
    expect(moreRuns(TEN, ['failed'])).toBe(2);
    expect(moreRuns(TEN, ['failed', 'failed'])).toBe(1);
    expect(moreRuns(TEN, ['failed', 'failed', 'failed'])).toBe(0);
    expect(moreRuns(TEN, ['failed', 'passed'])).toBe(0);
    expect(moreRuns(TEN, ['failed', 'failed', 'passed'])).toBe(0);
  });

  it('property: any check declaring 3 to 200 runs starts exactly two more after its first fail', () => {
    const wrong: string[] = [];
    for (let runs = 3; runs <= 200; runs++) {
      if (moreRuns({ runs }, ['failed']) !== 2) wrong.push(`runs ${runs}: ${moreRuns({ runs }, ['failed'])}`);
      if (moreRuns({ runs }, ['passed', 'failed']) !== 0) wrong.push(`runs ${runs} after a pass and a fail: ${moreRuns({ runs }, ['passed', 'failed'])}`);
    }
    expect(wrong).toEqual([]);
  });

  it('while the two more runs are still to come the check is pending, not FAIL', () => {
    expect(judge(check('unit', TEN), ['failed']).v.outcome).toBe('pending');
    expect(judge(check('unit', TEN), ['failed', 'failed']).v.outcome).toBe('pending');
  });

  it('three failed real runs are FAIL; a pass among the retries is INCONCLUSIVE', () => {
    expect(judge(check('unit', TEN), ['failed', 'failed', 'failed']).v.outcome).toBe('FAIL');
    expect(judge(check('unit', TEN), ['failed', 'failed', 'passed']).v.outcome).toBe('INCONCLUSIVE');
    expect(judge(check('unit', TEN), ['failed', 'passed']).v.outcome).toBe('INCONCLUSIVE');
  });
});

describe('#28.9f931773 an overran run counts as a failed run: two more start, three overruns are FAIL naming the deadline, an overrun and a pass INCONCLUSIVE', () => {
  it('an overrun starts two more runs, as a failure does', () => {
    expect(moreRuns(TEN, ['overran'])).toBe(2);
    expect(moreRuns(TEN, ['overran', 'overran'])).toBe(1);
    expect(moreRuns(TEN, ['overran', 'overran', 'overran'])).toBe(0);
    expect(moreRuns(TEN, ['overran', 'passed'])).toBe(0);
    expect(moreRuns(TEN, ['failed', 'overran'])).toBe(1);
  });

  it('three overruns make the check FAIL, naming its 90 s deadline', () => {
    const { v } = judge(check('unit', { ...TEN, deadline: '90 s' }), ['overran', 'overran', 'overran']);
    const result = checkOf(v, 'unit');
    expect(result.outcome).toBe('FAIL');
    expect(result.reasons.join('\n')).toContain('90 s');
    expect(v.outcome).toBe('FAIL');
  });

  it('an overrun and a pass make it INCONCLUSIVE', () => {
    const { v } = judge(check('unit', { ...TEN, deadline: '90 s' }), ['overran', 'passed']);
    expect(checkOf(v, 'unit').outcome).toBe('INCONCLUSIVE');
    expect(v.outcome).toBe('INCONCLUSIVE');
  });
});

describe('#28.72b14c3a every run ends in the closed set; anything else fails conformance; each ending sets its check; a crashed runner leaves its run stopped', () => {
  it('a runner ending in each of the seven conforms, and the run ends so', async () => {
    for (const outcome of ALL) expect(await conductRun(async () => ({ outcome }))).toEqual({ outcome, conforms: true, reason: null });
  });

  const others: [string, unknown][] = [
    ['a PASS verdict', { outcome: 'PASS' }], ['a FAIL verdict', { outcome: 'FAIL' }], ['an INCONCLUSIVE verdict', { outcome: 'INCONCLUSIVE' }],
    ['a pending result', { outcome: 'pending' }], ['a whole verdict record', { claim: 'claim:X', commit: COMMIT, outcome: 'BLOCKED', reasons: [] }],
    ['an unknown ending', { outcome: 'errored' }], ['nothing', undefined], ['null', null], ['a bare number', 0], ['an object with no outcome', {}],
  ];
  it('a runner returning a verdict, a pending result, an unknown ending or no ending fails conformance and ends no run', async () => {
    for (const [what, value] of others) {
      const got = await conductRun(async () => value);
      expect({ what, conforms: got.conforms, outcome: got.outcome, reason: typeof got.reason }).toEqual({ what, conforms: false, outcome: null, reason: 'string' });
    }
  });

  it('a stub runner that crashes mid-run leaves its run stopped, never failed or ran nothing', async () => {
    const got = await conductRun(async () => {
      await Promise.resolve();
      throw new Error('stub runner segfault mid-run');
    });
    expect(got.outcome).toBe('stopped');
    expect(got.outcome).not.toBe('failed');
    expect(got.outcome).not.toBe('ran_nothing');
  });

  it('a test that crashes under the runner makes the run failed, and its check FAIL', async () => {
    const got = await conductRun(async () => {
      try {
        (undefined as unknown as { total: () => number }).total();
        return { outcome: 'passed' };
      } catch {
        return { outcome: 'failed' };
      }
    });
    expect(got.outcome).toBe('failed');
    const c = check('unit');
    const crashed = run(c, COMMIT, 'failed', { failures: [failure('cart.test.ts › totals', { message: "TypeError: Cannot read properties of undefined (reading 'total')" })] });
    expect(verdict(claim({ checks: [c], runs: [crashed] })).outcome).toBe('FAIL');
  });

  it('a missing run makes its check BLOCKED naming the cause, a stopped one INCONCLUSIVE, one that ran nothing INVALID, three overruns FAIL', () => {
    const missing = judge(check('unit'), ['missing']).v;
    expect(checkOf(missing, 'unit').outcome).toBe('BLOCKED');
    expect(checkOf(missing, 'unit').reasons.join('\n')).toContain('secret STRIPE_TEST_KEY not set');
    expect(missing.outcome).toBe('BLOCKED');
    const stopped = judge(check('unit'), ['stopped']).v;
    expect(checkOf(stopped, 'unit').outcome).toBe('INCONCLUSIVE');
    expect(stopped.outcome).toBe('INCONCLUSIVE');
    const nothing = judge(check('unit'), ['ran_nothing']).v;
    expect(checkOf(nothing, 'unit').outcome).toBe('INVALID');
    expect(nothing.outcome).toBe('INVALID');
    expect(checkOf(judge(check('unit', TEN), ['overran', 'overran', 'overran']).v, 'unit').outcome).toBe('FAIL');
  });
});
