import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, none, requireMetal, useDir, useGpu } from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { writeMap } from '../3257/helpers.ts';
import {
  AC, BASE, baseTarget, baseTree, drawnHashes, fenceAt, linkBaseTreeToSuiteNeeds, listedResults, runSuite3257, sameAsTheMergeBase, unchangedFaults, unranFaults, useBase,
} from './helpers.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const NEAR_PX = Array.from({ length: 33 }, (_, k) => 256 * 2 ** (k / 16));

describe(`${AC[4]} near the fence square nothing changes`, () => {
  it(`${AC[4]} at 33 distances from 256 to 1,024 px across, a sixteenth of an octave apart, the fence square's frame and IDs are the merge base's byte for byte`, () => {
    requireMetal();
    const map = writeMap(dir(), 'fence', fence());
    const apart = sameAsTheMergeBase(bin(), base(), dir(), map);
    expect(apart, 'this checkout draws the minified fence otherwise than the merge base').toBe('');
    const docs = NEAR_PX.map((px) => fenceAt(map.sha, px));
    const after = drawnHashes(bin(), dir(), docs, [map], ['final', 'ids']);
    const before = drawnHashes(base(), dir(), docs, [map], ['final', 'ids']);
    none(NEAR_PX.flatMap((px, i) => [
      ...(after[i]!.final === before[i]!.final ? [] : [`at ${px.toFixed(2)} px across the frame is ${String(after[i]!.final)}, the merge base's ${String(before[i]!.final)}`]),
      ...(after[i]!.ids === before[i]!.ids ? [] : [`at ${px.toFixed(2)} px across the IDs are ${String(after[i]!.ids)}, the merge base's ${String(before[i]!.ids)}`]),
    ]), 'the fence square at 256 px across and nearer against the merge base');
  }, TIMEOUT);

  it(`${AC[4]} #3257's acceptance suite is the merge base's unchanged and passes here every criterion it passes on the merge base`, () => {
    requireMetal();
    none(unchangedFaults(), `#3257's suite against the merge base ${BASE.slice(0, 12)}'s`);
    const here = runSuite3257(REPO, null, 'this checkout');
    console.log(`${AC[4]}: #3257's suite in this checkout:\n${listedResults(here)}`);
    const map = writeMap(dir(), 'fence', fence());
    expect(sameAsTheMergeBase(bin(), base(), dir(), map), 'this checkout draws the minified fence otherwise than the merge base').toBe('');
    linkBaseTreeToSuiteNeeds();
    const there = runSuite3257(baseTree(), baseTarget(), 'the merge base');
    console.log(`${AC[4]}: #3257's suite on the merge base ${BASE.slice(0, 12)}:\n${listedResults(there)}`);
    none([
      ...unranFaults(there, 'the merge base'),
      ...unranFaults(here, 'this checkout'),
      ...[...there].filter(([, failures]) => failures.length === 0).flatMap(([id]) => (here.get(id)?.length === 0 ? [] : [`${id} passes on the merge base and not here: ${(here.get(id) ?? ['no test of it ran']).join(' | ')}`])),
    ], `#3257's suite here against the merge base`);
  }, 4 * TIMEOUT);
});
