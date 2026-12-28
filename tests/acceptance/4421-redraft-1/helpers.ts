import type { ClaimCheck, ClaimInput, Failure, Run } from '@deepbuild/verdicts';

export const HEAD = 'd'.repeat(40);
export const PARENT = 'c'.repeat(40);
export const NOW = 1_800_000_000_000;

export const requirementFor = (req: string): ClaimInput['requirements'][number] => ({ req, depth: 'unit', oracle: 'code', on_base: 'passes' });

export function checkOf(check: string, over: Partial<ClaimCheck> = {}): ClaimCheck {
  return { check, digest: `d1:${'0'.repeat(64)}`, source: 'definition', depth: 'unit', proof: 'test_run', covers: [`req:${check}`], environment: {}, tools: {}, ...over };
}

let next = 0;
export function runOf(c: ClaimCheck, outcome: Run['outcome'], over: Partial<Run> = {}): Run {
  next++;
  return {
    run: `run:${c.check}-${next}`, check: c.check, claim: 'claim:4421', commit: HEAD, digest: c.digest, environment: {}, tools: {}, outcome,
    ended: NOW - 1000 + next, tests_run: 1, reads: [], failures: [], evidence: [], kept: true, ...over,
  };
}

export const failureOf = (test: string, message: string): Failure =>
  ({ test, message, cause: 'change:head', frames: [{ file: 'src/a.ts', line: 1 }], covers: ['src/a.ts'], case: null });

export function claimOf(over: Partial<ClaimInput>): ClaimInput {
  return {
    claim: 'claim:4421', agent: 'claude-code', repo: 'shop', task: 'task:4421', commit: HEAD,
    requirements: [], checks: [], runs: [], changes: [], waivers: [], now: NOW, ...over,
  };
}
