import { describe, expect, it } from 'vitest';
import { selectReruns, verdict } from '../../../packages/verdicts/src/index.ts';
import type { ClaimInput } from '../../../packages/verdicts/src/index.ts';
import { check, checkOf, claim, commitOf, reqId, requirement, run } from '../28/helpers.ts';

const AC = '#4421.41187580';

const PARENT = commitOf('parent');
const HEAD = commitOf('head');

const A = check('A', { inputs: ['src/a/**'], covers: [reqId(1)] });
const SHARED = check('shared', { inputs: ['*.json', '*.lock', 'docs/**'], covers: [reqId(2)] });

const claimAfter = (path: string, readsOfA: string[]): ClaimInput => claim({
  commit: HEAD,
  requirements: [requirement(1), requirement(2)],
  checks: [A, SHARED],
  runs: [run(A, PARENT, 'passed', { reads: readsOfA }), run(SHARED, PARENT, 'passed', { reads: [] })],
  changes: [{ from: PARENT, paths: [path] }],
});

describe(`${AC} a check whose runs recorded no reads does not carry PASS across a changed lockfile or shared manifest`, () => {
  for (const path of ['package-lock.json', 'package.json', 'Cargo.lock']) {
    it(`${AC} a passed run of A with reads = [] does not carry across a change to ${path}, which another check's glob covers: A runs again and is not PASS`, () => {
      const c = claimAfter(path, []);
      expect(selectReruns(c).rerun).toContain('A');
      expect(checkOf(verdict(c), 'A').outcome).not.toBe('PASS');
    });
  }

  it(`${AC} the same passed run of A, with its reads recorded, still carries PASS across a change to docs/guide.md that another check's glob covers`, () => {
    const c = claimAfter('docs/guide.md', ['src/a/index.ts']);
    expect(selectReruns(c).rerun).not.toContain('A');
    expect(checkOf(verdict(c), 'A').outcome).toBe('PASS');
  });
});
