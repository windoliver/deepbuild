import { describe, expect, it } from 'vitest';
import { verdict } from '@deepbuild/verdicts';
import { checkOf, claimOf, failureOf, NOW, requirementFor, runOf } from './helpers.ts';

const DAY = 86_400_000;
const unit = checkOf('check', { covers: ['req:R1'], runs: 1 });
const waiverOf = (test: string, approved_by: string) =>
  ({ check: 'check', test, error: 'timeout', owner: 'you', approved_by, ends: { date: NOW + 30 * DAY } });
const judged = (failedTest: string, waiver: ReturnType<typeof waiverOf>) => {
  const v = verdict(claimOf({
    requirements: [requirementFor('req:R1')], checks: [unit],
    runs: [runOf(unit, 'failed', { failures: [failureOf(failedTest, 'timeout')] })], waivers: [waiver],
  }));
  return { outcome: v.outcome, check: v.checks.find((c) => c.check === 'check')!.outcome };
};

describe('#4421.980904f9 a waiver is approved by a person and names its test', () => {
  it('#4421.980904f9 a waiver for (check, test_A, "timeout") stamped approved_by codex on a claude-code claim is rejected, so the failure is FAIL, while the same waiver approved by you accepts it', () => {
    expect(judged('test_A', waiverOf('test_A', 'codex'))).toEqual({ outcome: 'FAIL', check: 'FAIL' });
    const human = judged('test_A', waiverOf('test_A', 'you'));
    expect(human.outcome).not.toBe('FAIL');
    expect(human.check).not.toBe('FAIL');
  });

  it('#4421.980904f9 a waiver approved by you for (check, test_A, "timeout") does not waive (check, test_B, "timeout"), which is FAIL', () => {
    expect(judged('test_B', waiverOf('test_A', 'you'))).toEqual({ outcome: 'FAIL', check: 'FAIL' });
    expect(judged('test_A', waiverOf('test_A', 'you')).check).not.toBe('FAIL');
  });
});
