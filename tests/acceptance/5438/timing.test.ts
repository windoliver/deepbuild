import { expect, it } from 'vitest';
import { selectReruns, verdict, type ClaimInput, type Run } from '@deepbuild/verdicts';

const key = { check: 'speed', digest: 'd1:' + '1'.repeat(64), environment: {}, tools: {} };
const clean: Run = {
  ...key, run: 'run:clean', claim: 'claim:first', commit: 'a'.repeat(40), outcome: 'passed',
  ended: 1, tests_run: 1, reads: [], failures: [], evidence: [], kept: true,
  timing: { outcome: 'counts', reasons: [], warm: false },
};

function claim(...runs: Run[]): ClaimInput {
  return {
    claim: clean.claim, commit: clean.commit, agent: 'session:s', repo: 'repo:r', task: 'task:t',
    requirements: [{ req: 'latency', depth: 'unit', oracle: 'code', on_base: 'passes' }],
    checks: [{ ...key, source: 'spec', depth: 'unit', proof: 'test_run', covers: ['latency'] }],
    runs, changes: [], waivers: [], now: 3,
  };
}

function nextCommit(run: Run): ClaimInput {
  return { ...claim(run), claim: 'claim:next', commit: 'b'.repeat(40), changes: [{ from: run.commit, paths: [] }] };
}

const cases = [
  ['INVALID', 'INVALID', 'repeat 3 was not flushed'],
  ['reading', 'INCONCLUSIVE', 'baseline ran on another machine'],
] as const;

for (const [outcome, expected, reason] of cases) {
  const rejected: Run = { ...clean, run: 'run:rejected', ended: 2, timing: { outcome, reasons: [], warm: false } };

  it(`#5438.c42d9efb a clean pass alongside a reasonless ${outcome} timing yields ${expected} and names the rejected run`, () => {
    const result = verdict(claim(clean, { ...rejected, outcome: 'uncounted' }));
    expect(result.outcome).toBe(expected);
    expect(result.reasons.join(' ')).toContain(rejected.run);
    expect(result.checks[0]).toMatchObject({ clean: 1, counted: [clean.run] });
  });

  it(`#5438.2b5242db a passed run with ${outcome} timing contributes nothing and needs a rerun on the next commit`, () => {
    for (const reasons of [[], [reason]]) {
      const run = { ...rejected, timing: { outcome, reasons, warm: false } };
      const result = verdict(claim(run));
      expect.soft(result.outcome).toBe(expected);
      expect.soft(result.checks[0]).toMatchObject({ clean: 0, counted: [] });
      expect.soft(result.requirements[0]?.runs).toMatchObject({ clean: 0, counted: [] });
      expect.soft(selectReruns(nextCommit(run))).toEqual({ rerun: ['speed'], kept: {} });
    }
  });
}

it('#5438.8373e9e5 a clean timing passes and carries when no path changed', () => {
  expect(verdict(claim(clean)).outcome).toBe('PASS');
  expect(selectReruns(nextCommit(clean))).toEqual({ rerun: [], kept: { speed: [clean.run] } });
});

it('#5438.8373e9e5 the verdict preserves specific timing reasons', () => {
  for (const [outcome, , reason] of cases) {
    const result = verdict(claim({ ...clean, outcome: 'uncounted', timing: { outcome, reasons: [reason], warm: false } }));
    expect(result.reasons.join(' ')).toContain(reason);
  }
});
