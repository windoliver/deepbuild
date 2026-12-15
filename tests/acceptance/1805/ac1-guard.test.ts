import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { ARRIVE, SEEN_ON, at, guardLeaves, guardMisses } from './drives.ts';
import { AC } from './helpers.ts';
import { GUARD_NODES } from './trees.ts';

prebuild(() => { logicBin(); });

describe(`${AC[1]} behave.tree's guard ends a running patrol at the step seen is raised, and a library that tests guards only when the leaf ends fails`, () => {
  it(`${AC[1]} at 60 Hz the guard tree reads patrol through step 59, chase from step 60 to 239 and patrol from step 240`, () => {
    const leaves = guardLeaves(60, 'tree');
    expect(guardMisses(leaves, 60), 'every step ticks the branch the seen flag picks').toEqual([]);
    expect([leaves[59], leaves[60], leaves[239], leaves[240]].map((n) => n === GUARD_NODES.chase), 'patrol at 59, chase at 60 and 239, patrol at 240').toEqual([false, true, true, false]);
  }, TIMEOUT);

  it(`${AC[1]} at 120 Hz the guard tree turns to chase at step 120 and back to patrol at step 480`, () => {
    const leaves = guardLeaves(120, 'tree');
    expect(guardMisses(leaves, 120), 'every step ticks the branch the seen flag picks').toEqual([]);
    expect([leaves[119], leaves[120], leaves[479], leaves[480]].map((n) => n === GUARD_NODES.chase), 'patrol at 119, chase at 120 and 479, patrol at 480').toEqual([false, true, true, false]);
  }, TIMEOUT);

  it(`${AC[1]} a planted library that tests guards only when the running leaf ends keeps patrolling to the next waypoint and fails, naming the node and the step`, () => {
    const leaves = guardLeaves(60, 'guard');
    const misses = guardMisses(leaves, 60);
    expect(misses.length, 'the judge that passes behave.tree finds the planted library wrong').toBeGreaterThan(0);
    expect(misses[0], 'its first failure names the chase node and the step seen was raised').toBe(`node ${GUARD_NODES.chase} step ${at(SEEN_ON, 60)}: the tick ran node ${leaves[60]}`);
    expect(GUARD_NODES.patrol as readonly number[], 'at step 60 it is still patrolling').toContain(leaves[60]);
    expect(leaves.findIndex((n) => n === GUARD_NODES.chase), 'it chases only once the leaf reaches its waypoint').toBe(at(ARRIVE, 60));
  }, TIMEOUT);
});
