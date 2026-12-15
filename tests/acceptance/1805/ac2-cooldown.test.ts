import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { cooldownMisses, cooldownRuns } from './drives.ts';
import { AC } from './helpers.ts';
import { COOLDOWN_NODES } from './trees.ts';

prebuild(() => { logicBin(); });

describe(`${AC[2]} a cooldown counts its seconds in steps at the item's rate, and a library that counts frames drifts`, () => {
  it(`${AC[2]} a leaf under a 2.0 s cooldown that always succeeds runs at steps 0, 120 and 240 at 60 Hz`, () => {
    expect(cooldownMisses(cooldownRuns(60, 'tree'), [0, 120, 240]), 'the leaf runs every 2.0 s').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} the same leaf runs at steps 0, 240 and 480 at 120 Hz`, () => {
    expect(cooldownMisses(cooldownRuns(120, 'tree'), [0, 240, 480]), 'the leaf runs every 2.0 s').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} a planted library that counts frames drifts at 120 Hz and fails, naming the node`, () => {
    const misses = cooldownMisses(cooldownRuns(120, 'frames'), [0, 240, 480]);
    expect(misses.length, 'the judge that passes behave.tree finds the planted library wrong at 120 Hz').toBe(1);
    expect(misses[0], 'the failure names the cooldown node').toMatch(new RegExp(`^node ${COOLDOWN_NODES.cooldown}:`));
  }, TIMEOUT);
});
