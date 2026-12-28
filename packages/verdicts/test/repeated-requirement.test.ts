import fc from 'fast-check';
import { expect, it } from 'vitest';
import { verdict } from '../src/index.js';
import type { ClaimCheck, ClaimInput, Run } from '../src/index.js';

const D = 'd'.repeat(40);
const REQ = 'req:DEF#R1';
const check = (base: 'passed' | 'failed'): ClaimCheck => ({
  check: 'unit', digest: `d1:${'0'.repeat(64)}`, source: 'definition', depth: 'unit', proof: 'test_run', covers: [REQ], inputs: ['src/**'], environment: {}, tools: {},
  base: { outcome: base, on_assertion: base === 'failed', failed_tests: base === 'failed' ? ['unit case'] : [] },
});
const run = (c: ClaimCheck): Run => ({
  run: 'run:R1', check: c.check, claim: 'claim:X', commit: D, digest: c.digest, environment: {}, tools: {}, outcome: 'passed', ended: 1,
  tests_run: 1, reads: [], failures: [], evidence: [], kept: true,
});
const claim = (requirements: ClaimInput['requirements'], c: ClaimCheck): ClaimInput => ({
  claim: 'claim:X', agent: 'session:A', repo: 'shop', task: 'task:T', commit: D, requirements, checks: [c], runs: [run(c)], changes: [], waivers: [], now: 0,
});
const entries = fc.array(fc.constantFrom('passes' as const, 'fails' as const), { minLength: 1, maxLength: 4 })
  .map((sides) => sides.map((on_base) => ({ req: REQ, depth: 'unit' as const, oracle: 'code' as const, on_base })));

it('a verdict reads a requirement listed more than once the same in any order, and a fix whose check passes on the merge base never passes', () => {
  fc.assert(fc.property(entries.chain((list) => fc.tuple(fc.constant(list), fc.shuffledSubarray(list, { minLength: list.length, maxLength: list.length }))), fc.constantFrom('passed' as const, 'failed' as const), ([list, shuffled], base) => {
    const c = check(base);
    const outcome = verdict(claim(list, c)).outcome;
    expect(verdict(claim(shuffled, c)).outcome).toBe(outcome);
    if (base === 'passed' && list.some((q) => q.on_base === 'fails')) expect(outcome).not.toBe('PASS');
  }), { includeErrorInReport: true });
});
