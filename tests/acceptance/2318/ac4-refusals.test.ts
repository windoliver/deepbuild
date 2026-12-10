import { describe, expect, test } from 'vitest';
import {
  AC, DISC, FLIP, FLIP_AT, NORMALIZES, SPIN, STEPS, TIMEOUT, ZERO_AT, ask, checkErrors, flipScene, followRead, named,
  prebuild, speedCapFailures, turnAt, turnBake, zeroRefusalFailures, zeroScene, type JsonObject,
} from './helpers.ts';

prebuild(['release']);

const zeroCalls: JsonObject[] = [
  { call: 'check', scene: zeroScene(), world: SPIN },
  { call: 'bake', scene: zeroScene(), world: SPIN, steps: 2 * ZERO_AT, read: [DISC] },
];

describe(`${AC[4]} a pose whose rotation can't be a body's is refused at its step, and a turn past 180° in one step writes speed_cap`, () => {
  test(`${AC[4]} a follow whose pose gives the rotation (0, 0, 0, 0) at step 30 is refused there, naming the disc and step 30`, () => {
    const run = ask(zeroCalls);
    expect(run.problem, `${run.what} answers`).toBe('');
    const [checked, baked] = run.replies as [JsonObject, JsonObject];
    console.log(`the zero rotation: check ${JSON.stringify(checked).slice(0, 400)}; bake ${JSON.stringify(baked).slice(0, 600)}`);
    const failures = [...checkErrors(checked, 'the zero rotation\'s scene'), ...zeroRefusalFailures(baked, 'the zero rotation')];
    expect(failures, `the zero rotation:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  test(`${AC[4]} a channel that turns the disc 190° within one step writes fault {kind: speed_cap} naming it`, () => {
    const run = ask([{ call: 'bake', scene: flipScene(), world: SPIN, steps: 2 * FLIP_AT, read: [DISC] }]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const failures = speedCapFailures(run.replies[0]!, `the ${FLIP}° turn at step ${FLIP_AT}`);
    expect(failures, failures.join('\n  ')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[4]} a planted reader that normalizes whatever rotation it is given passes the first criterion and fails this one, naming the disc`, () => {
    const run = ask([turnBake(false), ...zeroCalls], NORMALIZES);
    expect(run.problem, `${run.what} answers`).toBe('');
    const first = followRead(run.replies[0]!, turnAt, `the turning disc under ${NORMALIZES}`);
    expect(first.headings.length, `under ${NORMALIZES} the turning disc is baked: ${first.failures.join('; ')}`).toBe(STEPS + 1);
    expect(first.failures, `under ${NORMALIZES} the first criterion's disc still follows its channel:\n  ${first.failures.join('\n  ')}`).toEqual([]);
    const failures = zeroRefusalFailures(run.replies[2]!, `the zero rotation under ${NORMALIZES}`);
    console.log(`under ${NORMALIZES}: ${failures.join('; ')}`);
    named(failures, [DISC], `${NORMALIZES}, judged on the zero rotation`);
  }, TIMEOUT);
});
