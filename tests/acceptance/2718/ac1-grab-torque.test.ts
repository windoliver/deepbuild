// #2718.0bbaa7fa: "A 1 kg box grabbed 0.4 m off its centre and pulled toward a fixed point turns at the rate the
// grab's spring gives over 2 s, and a planted wrapper that resets only forces turns it faster every step, failing and
// naming the body."
//
// One world (README: The world): a 1 kg cube at rest with no gravity, grabbed 0.4 m off its centre along +x at step 0
// and pulled toward a fixed point 0.5 m along +y from there. The box's turn rate about +z after each of the 240 steps
// of 2 s is compared, step by step, with the rate the design's grab spring gives a rigid box, worked here (README: The
// expected rate). A wrapper that resets only forces lets the grab's torque pile up step after step, so its box turns
// faster than the spring gives from its second step on; the failure names the box and each step it misses.
import { describe, expect, test } from 'vitest';
import { AC, BOX, STEPS, TIMEOUT, TRACK, ask, bake, expectedTurn, grabWorld, prebuild, statesOf, turnFailures, type State } from './helpers.ts';

prebuild(['release']);
const WORLD = 'the box grabbed 0.4 m off its centre';

describe(`${AC} a box grabbed off its centre turns at the rate the grab's spring gives`, () => {
  test(`${AC} a 1 kg box grabbed 0.4 m off its centre and pulled toward a fixed point turns at the rate the grab's spring gives at every step over 2 s, never faster`, () => {
    const run = ask([bake(grabWorld(), STEPS, [BOX], { track: TRACK })]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const read = statesOf(run.replies[0]!, BOX, STEPS, WORLD);
    expect(typeof read === 'string' ? read : '', `${WORLD} bake: the box's state after each of ${STEPS} steps`).toBe('');
    const states = read as State[];
    const expected = expectedTurn(STEPS);
    for (const s of [1, 2, 3, 10, 60, 120, 240]) console.log(`${BOX} after step ${s}: turns at ${states[s]!.angular[2].toFixed(3)} deg/s about +z; the spring gives ${expected[s]!.toFixed(3)} deg/s`);
    const failures = turnFailures(states, expected);
    const shown = failures.length > 12 ? [...failures.slice(0, 12), `… and ${failures.length - 12} more`] : failures;
    expect(failures, `${WORLD}, baked 2 s from rest, ${failures.length} misses:\n  ${shown.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
