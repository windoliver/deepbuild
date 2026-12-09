import { describe, expect, test } from 'vitest';
import {
  AC, HIT_STEP, KIT, RAISED_TILE, STEPS, TIMEOUT, ask, bake, kitCall, kitFailFailures, kitPassFailures, prebuild, raisedRead, raisedTile, showRow,
  type Planted,
} from './helpers.ts';

prebuild(['release']);

const PLANTED: Planted = 'seam_up_normal_everywhere';
const CALLS = [bake(raisedTile(), STEPS, { read: ['box'] }), kitCall()];

describe(`${AC[3]} a step is not a seam: a tile raised 0.30 m still stops the box`, () => {
  test(`${AC[3]} a hit naming the raised tile's shape use is written within one step of 1.95 s, the box's centre never passes 9.75 m by more than 0.03 m, and the kit's ${KIT.raised} passes`, () => {
    expect(HIT_STEP, '(10 − 0.25) ÷ 5 = 1.95 s at 120 Hz').toBe(234);
    expect(RAISED_TILE, 'the tile from x = 10 m to 11 m is shape use 11').toBe(11);
    const run = ask(CALLS);
    expect(run.problem, `${run.what} answers`).toBe('');
    const read = raisedRead(run.replies[0]!, 'the raised tile');
    console.log(`the raised tile: hit ${read.hit ? showRow(read.hit) : 'none'}; farthest centre x = ${read.farthest}`);
    const failures = [...read.failures, ...kitPassFailures(run.replies[1]!, [KIT.raised], 'the behavior kit')];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[3]} a planted build that gives every contact on the body the floor's up normal lets the box ride over the tile and fails, naming the step`, () => {
    const run = ask(CALLS, PLANTED);
    expect(run.problem, `${run.what} answers`).toBe('');
    const read = raisedRead(run.replies[0]!, `the raised tile under ${PLANTED}`);
    console.log(read.failures.join('\n'));
    expect(read.past, `the box's centre passes 9.78 m under ${PLANTED}; farthest ${read.farthest}`).not.toBeNull();
    expect(read.failures.some((f) => f.startsWith(`step ${String(read.past)}:`)), `a failure names the step:\n  ${read.failures.join('\n  ')}`).toBe(true);
    const kit = kitFailFailures(run.replies[1]!, KIT.raised, `the behavior kit under ${PLANTED}`);
    expect(kit, kit.join('\n')).toEqual([]);
  }, TIMEOUT);
});
