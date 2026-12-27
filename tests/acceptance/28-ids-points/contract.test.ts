import { describe, expect, it } from 'vitest';
import { runContract, verdict } from '../../../packages/verdicts/src/index.ts';
import type { ContractResult, NumericContract, Outputs, Precision, Verdict } from '../../../packages/verdicts/src/index.ts';
import { COMMIT, check, claim, numbersIn, reqId, requirement, run } from '../28/helpers.ts';

const ANSWER: Outputs = { y: [0, 0.25, 0.5, 1] };
const TWIN: Outputs = { y: [0.004, 0.25, 0.5, 1.0009765625] };
const reference = (accumulate: Precision): Outputs => (accumulate === 'fp16' ? TWIN : ANSWER);
const underTest = (): Outputs => ({ y: [...ANSWER.y!] });

const contractWith = (atol: number): NumericContract => ({
  reference: { precision: 'fp64' },
  accumulate: 'fp32',
  tolerances: [{ output: 'y', size: 4, atol, rtol: 1e-3, unit: '1' }],
  twin: { accumulate: 'fp16' },
  assert: 'assert_close',
});

const near4e3 = (words: readonly string[]): boolean => numbersIn(words.join('\n')).some((n) => Math.abs(n - 4e-3) < 1e-9);
const wordsOf = (v: Verdict): string[] => [
  ...v.reasons, ...v.checks.flatMap((c) => c.reasons), ...v.open_items.map((o) => o.text),
];

function judged(contract: NumericContract, result: ContractResult): Verdict {
  const kernel = check('kernel', { contract, depth: 'integration', state: 'ended' });
  return verdict(claim({
    requirements: [requirement(1, { depth: 'integration', numbers: true })],
    checks: [kernel],
    runs: [run(kernel, COMMIT, 'passed', { contract: result })],
  }));
}

describe('#28.0b5386ef a numeric contract must fail its precision twin, and a shape check never covers computed numbers', () => {
  it('fails the FP16 twin at assert_close with atol 1e-3 and counts', () => {
    const contract = contractWith(1e-3);
    const result = runContract(contract, { reference, underTest });
    expect(result.twin.outcome).toBe('failed');
    expect(result.twin.failed_at).toBe('assert_close');
    expect(result.twin.largest_error.y).toBeCloseTo(4e-3, 9);
    expect(result.run.outcome).toBe('passed');
    expect(result.run.compared.y).toBe(4);
    expect(result.outcome).toBe('counts');
    const v = judged(contract, result);
    expect(v.outcome).toBe('PASS');
    expect(v.requirements.find((r) => r.req === reqId(1))?.outcome).toBe('PASS');
  });

  it('passes the twin with atol 1e-2 and is INVALID naming 4e-3', () => {
    const contract = contractWith(1e-2);
    const result = runContract(contract, { reference, underTest });
    expect(result.twin.outcome).toBe('passed');
    expect(result.run.outcome).toBe('passed');
    expect(result.outcome).toBe('INVALID');
    expect(near4e3(result.reasons)).toBe(true);
    const v = judged(contract, result);
    expect(v.outcome).toBe('INVALID');
    expect(near4e3(wordsOf(v))).toBe(true);
  });

  it('leaves a requirement about computed numbers INVALID when only a shape and finiteness check covers it', () => {
    const shapes = check('shapes', { depth: 'integration', state: 'ended' });
    const v = verdict(claim({
      requirements: [requirement(1, { depth: 'integration', numbers: true })],
      checks: [shapes],
      runs: [run(shapes, COMMIT, 'passed')],
    }));
    expect(v.requirements.find((r) => r.req === reqId(1))?.outcome).toBe('INVALID');
    expect(v.outcome).toBe('INVALID');
    const words = wordsOf(v).join('\n');
    expect(words).toContain(reqId(1));
    expect(words).toContain('integration');
  });
});
