import { describe, it } from 'vitest';
import { keyedWalk } from './drawings.ts';
import { AC, caught, checkExport, fails, none, outcomeOf, passes, percentIn, planted } from './helpers.ts';

const KEY = { key: '#ff00ff' };
const namesFrame = (line: string, i: number): boolean => new RegExp(`\\bframe ${i}\\b`).test(line);

async function fringeProblems(): Promise<string[]> {
  const fringe = await checkExport('packages/jobs/meshgen/check/drawing.mjs', 'fringe');
  const problems: string[] = [];
  const hardLabel = 'the walk keyed with a hard threshold on magenta';
  const hard = fails(hardLabel, await outcomeOf(hardLabel, problems, () => fringe(keyedWalk(() => 'kept'), KEY)), problems);
  for (const i of [0, 1, 2, 3]) {
    if (!hard.length) break;
    const line = hard.find((l) => namesFrame(l, i));
    const share = line ? percentIn(line) : null;
    if (!line) problems.push(`${hardLabel}: no failure names frame ${i}: ${hard.join(' | ')}`);
    else if (share === null || share < 25 || share > 80) problems.push(`${hardLabel}: frame ${i}'s failure names no share of fringe pixels near the half of its edge pixels that lean to magenta: ${line}`);
  }
  const mixedLabel = 'the walk whose frame 2 alone keeps the magenta spill';
  const mixed = fails(mixedLabel, await outcomeOf(mixedLabel, problems, () => fringe(keyedWalk((i) => (i === 2 ? 'kept' : 'removed')), KEY)), problems);
  if (mixed.length && !mixed.some((l) => namesFrame(l, 2))) problems.push(`${mixedLabel}: no failure names frame 2: ${mixed.join(' | ')}`);
  for (const i of [0, 1, 3]) if (mixed.some((l) => namesFrame(l, i))) problems.push(`${mixedLabel}: frame ${i}, keyed with its spill removed, is named: ${mixed.join(' | ')}`);
  const cleanLabel = 'the same walk keyed with spill removed';
  passes(cleanLabel, await outcomeOf(cleanLabel, problems, () => fringe(keyedWalk(() => 'removed'), KEY)), problems);
  return problems;
}

describe(`${AC[11]} drawing.fringe fails alpha edges that lean toward the key colour`, () => {
  it(`${AC[11]} a walk keyed with a hard threshold on magenta fails, naming each frame and its share of fringe pixels, and the same frames keyed with spill removed pass`, async () => {
    none(await fringeProblems());
  });

  it(`${AC[11]} planted fringe-ignored passes the hard-keyed walk and the criterion catches it`, async () => {
    caught(await planted('fringe-ignored', fringeProblems), 'hard threshold on magenta should fail');
  });
});
