import type { ClaimCheck, ClaimInput, Run } from '../../../packages/verdicts/src/index.ts';
import { genClaim, reorder } from '../28/generate.ts';
import { check, claim, COMMIT, commitOf, failure, reqId, requirement, run } from '../28/helpers.ts';

export const PARENT = commitOf('5441-parent');
export const CHANGED = 'docs/readme.md';

function checksOf(n: number): ClaimCheck[] {
  return Array.from({ length: n }, (_, i) => check(`check${i}`, { covers: [reqId(1)], inputs: [i === 0 ? 'docs/**' : 'src/**'] }));
}

export function wide(checksN = 500, runsN = 5000): ClaimInput {
  const checks = checksOf(checksN);
  const runs: Run[] = Array.from({ length: runsN }, (_, k) => run(checks[k % checksN]!, (k + 1) % 3 === 0 ? PARENT : COMMIT, 'passed', { reads: ['src/a.ts'] }));
  return claim({ requirements: [requirement(1)], checks, runs, changes: [{ from: PARENT, paths: [CHANGED] }] });
}

export function stale(checksN = 20, runsN = 5000): ClaimInput {
  const checks = checksOf(checksN);
  const runs: Run[] = Array.from({ length: runsN }, (_, k) => run(checks[k % checksN]!, PARENT, 'passed', { reads: [CHANGED] }));
  return claim({ requirements: [requirement(1)], checks, runs, changes: [{ from: PARENT, paths: [CHANGED] }] });
}

export function control(): ClaimInput {
  const C = commitOf('budget-C');
  const checks: ClaimCheck[] = [];
  const runs: Run[] = [];
  for (let i = 0; i < 20; i++) {
    const c = check(`check${i}`, { covers: [reqId(1 + (i % 5))], inputs: [i % 2 ? 'src/**' : 'docs/**'], accept: '10%' });
    checks.push(c);
    for (let k = 0; k < 50; k++) {
      const outcome = i === 3 && k === 7 ? 'failed' : i === 5 && k < 3 ? 'failed' : 'passed';
      runs.push(run(c, k % 3 ? COMMIT : C, outcome, outcome === 'failed' ? { failures: [failure(`t${i}.test.ts › holds`)], reads: ['src/a.ts'] } : { reads: ['src/a.ts'] }));
    }
  }
  return claim({ requirements: [1, 2, 3, 4, 5].map((n) => requirement(n)), checks, runs, changes: [{ from: C, paths: ['docs/guide.md'] }] });
}

export function withConflicts(input: ClaimInput, every: number): ClaimInput {
  const twins = input.runs.filter((_, k) => k % every === 0).map((r): Run => (r.outcome === 'passed'
    ? { ...r, outcome: 'failed', failures: [failure(`${r.check}.test.ts › holds`)], tests_run: Math.max(1, r.tests_run) }
    : { ...r, outcome: 'passed', failures: [], tests_run: Math.max(1, r.tests_run) }));
  return { ...input, runs: [...input.runs, ...twins] };
}

export interface Workload { name: string; claim: ClaimInput }

export function issueWorkloads(): Workload[] {
  const shapes: Workload[] = [
    { name: 'the 500-check, 5,000-run workload', claim: wide() },
    { name: 'the 20-check, 5,000-stale-run workload', claim: stale() },
    { name: 'the 20-check, 1,000-run control', claim: control() },
  ];
  return shapes.flatMap(({ name, claim: c }, i) => [
    { name, claim: c },
    { name: `${name}, reordered with runs sent twice`, claim: reorder(c, 5441 + i) },
    { name: `${name}, with conflicting run IDs`, claim: withConflicts(c, 97) },
    { name: `${name}, with conflicting run IDs, reordered`, claim: reorder(withConflicts(c, 97), 7 + i) },
  ]);
}

export function generated(seeds: number): Workload[] {
  return Array.from({ length: seeds }, (_, i) => i + 1).flatMap((seed) => [
    { name: `genClaim(${seed})`, claim: genClaim(seed) },
    { name: `reorder(genClaim(${seed}))`, claim: reorder(genClaim(seed), seed) },
    { name: `genClaim(${seed}) with conflicting run IDs, reordered`, claim: reorder(withConflicts(genClaim(seed), 2), seed + 1) },
  ]);
}
