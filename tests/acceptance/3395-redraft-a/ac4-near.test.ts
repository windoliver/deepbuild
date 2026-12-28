import { join } from 'node:path';
import { describe, it } from 'vitest';
import { REPO, none, requireMetal, useDir } from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { writeMap } from '../3257/helpers.ts';
import {
  AC4, NEAR_PX, SUITE_3257, TIMEOUT, across, baseSource, changedFiles, drawFence, expectSpreadIn, fencePixels, run3257, useBuilds,
} from './helpers.ts';

const builds = useBuilds();
const dir = useDir();

const PASSING_AT_BASE: readonly string[] = [
  'AC2 #3257.0856a85c each quadrant keeps within two texels of its share at each level; a planted chain filled from the first row fails, naming the level and the quadrant',
  'AC4 #3257.09613218 every kept texel of every level is within 2 codes of the opaque texels\' green; a planted chain that averages color without alpha fails, naming level 1 and the first texel',
];

describe(`${AC4} near the fence nothing changes`, () => {
  it(`${AC4} at 256 px across and nearer, to 1,024 px, the fence square's frame and IDs are the merge base's byte for byte, where at 90 px they are not`, () => {
    requireMetal();
    const out = dir();
    const map = writeMap(out, 'fence', fence());
    const mine = drawFence(builds.now(), out, map, NEAR_PX);
    const theirs = drawFence(builds.base(), out, map, NEAR_PX);
    none(NEAR_PX.flatMap((px, i) => (fencePixels(mine[i]!) > 0 ? [] : [`at ${across(px)} the IDs name the fence on no pixel`])), 'the fence is drawn near');
    none(NEAR_PX.flatMap((px, i) => [
      ...(mine[i]!.raw['final'] === theirs[i]!.raw['final'] ? [] : [`at ${across(px)} the frame ${String(mine[i]!.raw['final'])} is not the merge base's ${String(theirs[i]!.raw['final'])}`]),
      ...(mine[i]!.raw['ids'] === theirs[i]!.raw['ids'] ? [] : [`at ${across(px)} the IDs ${String(mine[i]!.raw['ids'])} are not the merge base's ${String(theirs[i]!.raw['ids'])}`]),
    ]), 'the fence square from 256 to 1,024 px across against the merge base');
    console.log(`${AC4}: ${NEAR_PX.length} distances from 256 to 1,024 px across draw the merge base's frame and IDs byte for byte`);
    expectSpreadIn(builds.now(), builds.base(), out, map);
  }, 4 * TIMEOUT);

  it(`${AC4} #3257's acceptance suite, unchanged, passes every test it passes at the merge base`, () => {
    requireMetal();
    const out = dir();
    expectSpreadIn(builds.now(), builds.base(), out, writeMap(out, 'fence', fence()));
    none(changedFiles(join(REPO, SUITE_3257), join(baseSource(), SUITE_3257)), `${SUITE_3257} against the merge base's`);
    const results = run3257(out);
    for (const [title, status] of results) console.log(`${AC4}: #3257 ${status}: ${title}`);
    none(PASSING_AT_BASE.flatMap((title) => (results.get(title) === 'passed' ? [] : [`"${title}" passes at the merge base and is ${results.get(title) ?? 'not run'} here`])), '#3257\'s suite');
  }, 4 * TIMEOUT);
});
