import { describe, expect, it } from 'vitest';
import { verdict } from '../../../packages/verdicts/src/index.ts';
import type { ClaimInput } from '../../../packages/verdicts/src/index.ts';
import { check, checkOf, claim, COMMIT, DAY, failure, run, T0 } from '../28/helpers.ts';

const AC = '#4421.980904f9';

type Waiver = ClaimInput['waivers'][number];

const FLAKY = check('flaky', { state: 'ended' });

const waiverFor = (test: string, approvedBy: string): Waiver => ({
  check: FLAKY.check, test, error: 'timeout', owner: 'you', approved_by: approvedBy, ends: { date: T0 + 30 * DAY },
});

const flakyResult = (failingTest: string, waiver: Waiver) => checkOf(verdict(claim({
  agent: 'claude-code',
  checks: [FLAKY],
  runs: [run(FLAKY, COMMIT, 'failed', { failures: [failure(failingTest, { message: 'timeout' })] })],
  waivers: [waiver],
})), FLAKY.check);

describe(`${AC} a waiver needs a person's approval and is scoped to its check, test and error`, () => {
  it(`${AC} a waiver approved_by codex does not waive a claude-code claim's failure, where the same waiver approved by you does`, () => {
    const byCodex = flakyResult('test_A', waiverFor('test_A', 'codex'));
    expect(byCodex.outcome).toBe('FAIL');
    expect(byCodex.reasons.join('\n')).toContain('test_A');
    expect(flakyResult('test_A', waiverFor('test_A', 'you')).outcome).toBe('INCONCLUSIVE');
  });

  it(`${AC} a waiver for (check, test_A, "timeout") fails to waive (check, test_B, "timeout"), and still waives test_A`, () => {
    const onB = flakyResult('test_B', waiverFor('test_A', 'you'));
    expect(onB.outcome).toBe('FAIL');
    expect(onB.reasons.join('\n')).toContain('test_B');
    expect(flakyResult('test_A', waiverFor('test_A', 'you')).outcome).toBe('INCONCLUSIVE');
  });
});
