import { describe, expect, it } from 'vitest';
import { selectReruns, verdict } from '@deepbuild/verdicts';
import type { ClaimCheck, ClaimInput, Run } from '@deepbuild/verdicts';

const AC4 = '#4421.41187580';
const EARLIER = 'c'.repeat(40);
const HEAD = 'd'.repeat(40);
const REQ = 'req:DEF#R1';
const checkOf = (check: string, inputs: string[]): ClaimCheck =>
  ({ check, digest: `d1:${'0'.repeat(64)}`, source: 'definition', depth: 'unit', proof: 'test_run', covers: [REQ], inputs, runs: 1, environment: {}, tools: {} });
const UNIT = checkOf('unit', ['src/**']);
const LOCK = checkOf('lockfile-audit', ['package-lock.json']);

let n = 0;
function passedOn(c: ClaimCheck, commit: string, reads: string[]): Run {
  n++;
  return { run: `run:R${n}`, check: c.check, claim: 'claim:X', commit, digest: c.digest, environment: {}, tools: {}, outcome: 'passed', ended: n, tests_run: 3, reads, failures: [], evidence: [], kept: true };
}
function claimChanging(path: string): ClaimInput {
  return {
    claim: 'claim:X', agent: 'claude-code', repo: 'shop', task: 'task:T', commit: HEAD,
    requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes' }],
    checks: [UNIT, LOCK], runs: [passedOn(UNIT, EARLIER, []), passedOn(LOCK, HEAD, ['package-lock.json'])],
    changes: [{ from: EARLIER, paths: [path] }], waivers: [], now: 0,
  };
}

describe(`${AC4} a check whose runs recorded no reads does not carry a PASS across a lockfile change another check's glob covers`, () => {
  it(`${AC4} with package-lock.json changed, unit (reads: []) runs again and is not PASS from its earlier run`, () => {
    const claim = claimChanging('package-lock.json');
    expect(selectReruns(claim).rerun).toContain('unit');
    expect(verdict(claim).checks.find((c) => c.check === 'unit')?.outcome).not.toBe('PASS');
  });
});
