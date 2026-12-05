import { describe, expect, it } from 'vitest';
import { verdict } from '@deepbuild/verdicts';
import type { ClaimCheck, ClaimInput, Failure, Run, Waiver } from '@deepbuild/verdicts';

const AC3 = '#4421.980904f9';
const HEAD = 'd'.repeat(40);
const REQ = 'req:DEF#R1';
const CHECK: ClaimCheck = { check: 'unit', digest: `d1:${'0'.repeat(64)}`, source: 'definition', depth: 'unit', proof: 'test_run', covers: [REQ], inputs: ['src/**'], runs: 2, environment: {}, tools: {} };

let n = 0;
function runOf(outcome: 'passed' | 'failed', failures: Failure[] = []): Run {
  n++;
  return { run: `run:R${n}`, check: CHECK.check, claim: 'claim:X', commit: HEAD, digest: CHECK.digest, environment: {}, tools: {}, outcome, ended: n, tests_run: 3, reads: [], failures, evidence: [], kept: true };
}
const timeoutIn = (test: string): Failure => ({ test, message: 'timeout', cause: 'change:mine', frames: [{ file: `src/${test}.ts`, line: 1 }], covers: [`src/${test}.ts`], case: `${test} case` });
const waiverOf = (over: Record<string, unknown>): Waiver => ({ check: 'unit', test: 'test_A', error: 'timeout', owner: 'you', approved_by: 'you', ends: { condition: 'upstream fix lands', met: false }, ...over }) as Waiver;

function claimWith(failingTest: string, waiver: Waiver): ClaimInput {
  return {
    claim: 'claim:X', agent: 'claude-code', repo: 'shop', task: 'task:T', commit: HEAD,
    requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes' }],
    checks: [CHECK], runs: [runOf('passed'), runOf('failed', [timeoutIn(failingTest)]), runOf('passed')], changes: [], waivers: [waiver], now: 0,
  };
}

describe(`${AC3} a waiver another agent stamped accepts nothing`, () => {
  it(`${AC3} a waiver approved_by codex on a claude-code claim leaves its timeout failure failing: FAIL`, () => {
    expect(verdict(claimWith('test_A', waiverOf({ approved_by: 'codex' }))).outcome).toBe('FAIL');
  });

  it(`${AC3} the same waiver approved by you accepts that failure: PASS`, () => {
    expect(verdict(claimWith('test_A', waiverOf({ approved_by: 'you' }))).outcome).toBe('PASS');
  });
});

describe(`${AC3} a waiver for (check, test_A, "timeout") waives only test_A`, () => {
  it(`${AC3} a "timeout" failure in test_B of the same check is not waived by test_A's waiver: FAIL`, () => {
    expect(verdict(claimWith('test_B', waiverOf({ test: 'test_A' }))).outcome).toBe('FAIL');
  });
});
