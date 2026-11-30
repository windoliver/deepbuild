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
