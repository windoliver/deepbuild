import { rmSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as current from '../../../packages/verdicts/src/index.ts';
import type { ClaimInput } from '../../../packages/verdicts/src/index.ts';
import { extractBase, loadBase, type BaseTree, type Engine } from './merge-base.ts';
import { CHANGED, generated, issueWorkloads, PARENT, stale } from './workloads.ts';

const ID = '#5441.6d702964';

let tree: BaseTree;
let base: Engine;
beforeAll(async () => {
  tree = extractBase();
  base = await loadBase(tree);
  console.log(`the merge base: ${tree.sha} (git merge-base HEAD origin/main), packages ${tree.packages.join(', ')}`);
}, 120_000); // deadline: bounds unpacking the merge base's packages and transforming them, not a wait for time to pass
afterAll(() => {
  if (tree) rmSync(tree.root, { recursive: true, force: true });
});

function outputs(engine: Engine, input: ClaimInput) {
  const v = engine.verdict(structuredClone(input));
  return {
    verdict: v,
    selectReruns: engine.selectReruns(structuredClone(input)),
    verdictHash: engine.verdictHash(v),
    staleAtParent: engine.staleReason(v, PARENT),
    staleAtCommit: engine.staleReason(v, v.commit, []),
  };
}

describe(`${ID} the verdict and selectReruns match the merge base's`, () => {
  for (const { name, claim } of issueWorkloads()) {
    it(`${ID} ${name}: the full verdict and selectReruns output equal the merge base's`, () => {
      const mine = outputs(current, claim);
      const theirs = outputs(base, claim);
      expect(mine.verdict.checks.length).toBe(claim.checks.length);
      expect(mine.verdict.checks.map((c) => c.check)).toEqual(claim.checks.map((c) => c.check));
      expect(mine.selectReruns).toStrictEqual(theirs.selectReruns);
      expect(mine.verdict).toStrictEqual(theirs.verdict);
      expect([mine.verdictHash, mine.staleAtParent, mine.staleAtCommit]).toStrictEqual([theirs.verdictHash, theirs.staleAtParent, theirs.staleAtCommit]);
    }, 60_000); // deadline: bounds two verdicts of a 6,500-run claim on a loaded machine, not a wait for time to pass
  }

  it(`${ID} the stale workload's reasons name every withdrawn run ID and the changed read, as the merge base's do`, () => {
    const claim = stale();
    const mine = outputs(current, claim);
    const theirs = outputs(base, claim);
    const withdrawn = (engine: typeof mine) => engine.verdict.checks.filter((c) => c.stale !== null).map((c) => ({
      check: c.check,
      ids: claim.runs.filter((r) => r.check === c.check).map((r) => r.run).filter((id) => c.stale!.includes(id)),
      read: c.stale!.includes(CHANGED),
    }));
    const expected = claim.checks.slice(1).map((c) => ({ check: c.check, ids: claim.runs.filter((r) => r.check === c.check).map((r) => r.run), read: true }));
    expect(withdrawn(theirs)).toStrictEqual(expected);
    expect(withdrawn(mine)).toStrictEqual(withdrawn(theirs));
    expect(mine.selectReruns.rerun).toStrictEqual(theirs.selectReruns.rerun);
    expect(mine.verdict.checks.map((c) => c.stale)).toStrictEqual(theirs.verdict.checks.map((c) => c.stale));
  }, 60_000); // deadline: bounds two verdicts of a 5,000-run claim on a loaded machine, not a wait for time to pass

  it(`${ID} 600 claims from #28's generator, as drawn, reordered and with conflicting run IDs: every output equals the merge base's`, () => {
    const differ: string[] = [];
    let checks = 0;
    for (const { name, claim } of generated(200)) {
      const mine = outputs(current, claim);
      const theirs = outputs(base, claim);
      checks += mine.verdict.checks.length;
      if (!isDeepStrictEqual(mine, theirs)) differ.push(name);
    }
    expect(checks).toBeGreaterThan(600);
    expect(differ).toEqual([]);
  }, 120_000); // deadline: bounds 1,200 verdicts of small claims on a loaded machine, not a wait for time to pass
});
