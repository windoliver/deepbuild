import { describe, expect, it } from 'vitest';
import {
  COLUMNS, CRITERIA, DOC, INSTANCERS, TIMEOUT, arr, baseBin, bakedOf, columnDiffs, columnPath, evalCall, none, playBakeCall, playDrop,
  plantedIn, prebuildBase, prebuildShow, presented, runShow, scenario, showBin, showCall, useTemp, valuesOf, withArraysRead,
  type JsonObject, type Planted4305,
} from './helpers.ts';

prebuildShow(['full']);
prebuildBase();
const ID = CRITERIA[1];
const temp = useTemp();
const paths = INSTANCERS.flatMap((inst) => COLUMNS.map((c) => columnPath(inst, c)));

function playedArrays(bin: string, what: string, planted?: Planted4305): JsonObject {
  const d = DOC(4301);
  const replies = runShow(bin, plantedIn(scenario(temp(), [d], [showCall(d, withArraysRead(playDrop())), evalCall(d, 0, paths)]), planted), what);
  presented(replies[0], what);
  return valuesOf(replies[1], `${what}: the four arrays`);
}

function arrayDiffs(here: JsonObject, base: JsonObject): string[] {
  return INSTANCERS.flatMap((inst) => COLUMNS.flatMap((c) => columnDiffs(inst, c, here[columnPath(inst, c)], base[columnPath(inst, c)])));
}

describe(`${ID} the drop baked for 1,200 steps as play asks keeps the merge base's arrays, occurrences, step hashes and key`, () => {
  it(`${ID} play's bake answers the merge base's occurrence list, step hashes and key, and the four instancer arrays equal the merge base's byte for byte`, () => {
    const d = DOC(4302);
    const [shown, baked] = runShow(showBin('full'), scenario(temp(), [d], [showCall(d, playDrop()), playBakeCall(d)]), 'play_bake of the drop');
    presented(shown, 'the drop');
    const got = bakedOf(baked, 'play_bake of the drop');
    const b = DOC(4303);
    const baseReplies = runShow(baseBin('show'), scenario(temp(), [b], [showCall(b, playDrop()), { call: 'world', doc: b, world: 'drop' }]), 'the merge base\'s world call');
    const want = bakedOf(baseReplies[1], 'the merge base\'s world call');
    expect(arr(got.step_hashes, 'step_hashes').length, 'one hash as built and one after each of 1,200 steps').toBe(1201);
    expect(got.key, 'the key equals the merge base\'s').toBe(want.key);
    expect(JSON.stringify(got.step_hashes) === JSON.stringify(want.step_hashes), 'the step hashes equal the merge base\'s').toBe(true);
    expect(JSON.stringify(got.occurrences) === JSON.stringify(want.occurrences), `the occurrence list equals the merge base's (${arr(want.occurrences, 'occurrences').length} rows)`).toBe(true);
    none(arrayDiffs(playedArrays(showBin('full'), 'the drop here'), playedArrays(baseBin('show'), 'the drop at the merge base')), 'the four instancer arrays against the merge base');
  }, 2 * TIMEOUT);

  it(`${ID} (twin) a planted bake that drops the series of a body an output reads fails, naming the output and the body`, () => {
    const base = playedArrays(baseBin('show'), 'the drop at the merge base');
    const twin = playedArrays(showBin('full'), 'the drop, planted play_bake_drops_read_body', 'play_bake_drops_read_body');
    const problems = arrayDiffs(twin, base);
    expect(problems.length, 'play_bake_drops_read_body fails the judge that passes the real bake').toBeGreaterThan(0);
    expect(problems.some((p) => /output (boxes|balls), body (boxes|balls)#\d+/.test(p)), `a failure names the output and the body: ${problems.join('; ')}`).toBe(true);
  }, 2 * TIMEOUT);
});
