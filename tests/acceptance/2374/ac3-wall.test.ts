import { describe, expect, it } from 'vitest';
import { PLANTS, PLANT_ENV, TILES, TIMEOUT, failuresOf, hasCode, namesWord, pack, registersSeams, seamsCheck, seamsSpec, show, type Plant } from './helpers.ts';

async function wallProblems(plant?: Plant): Promise<string[]> {
  const packed = await pack({ wall: TILES.wall });
  const x = seamsCheck(seamsSpec(packed, { bases: ['wall'], wrap: 'x' }), plant);
  const both = seamsCheck(seamsSpec(packed, { bases: ['wall'], wrap: 'both' }), plant);
  const out: string[] = [];
  if (x.outcome !== 'passed' || failuresOf(x).length) out.push(`with wrap: x the wall fails: ${show([x.outcome, failuresOf(x)])}`);
  if (both.outcome !== 'failed') out.push(`with wrap: both the wall passes: ${show(both, 800)}`);
  else if (!failuresOf(both).some((f) => hasCode(f, 'tiles.seam') && namesWord(f, 'wall') && namesWord(f, 'y'))) out.push(`with wrap: both no tiles.seam failure names the tile wall and the axis y: ${show(failuresOf(both))}`);
  return out;
}

describe('AC3 #2374.9f66b4df wrap names the axes a tile repeats on', () => {
  it('AC3 #2374.9f66b4df a fixture wall tile that repeats sideways and not upward passes with wrap: x and fails with wrap: both, naming the y axis', async () => {
    await registersSeams();
    expect(await wallProblems(), 'the wall fixture holds').toEqual([]);
  }, TIMEOUT);

  it(`AC3 #2374.9f66b4df planted ${PLANTS.oneAxis}, a check that reads one axis whatever wrap says, passes both and fails the fixture`, async () => {
    await registersSeams();
    const problems = await wallProblems(PLANTS.oneAxis);
    expect(problems.some((p) => p.startsWith('with wrap: both the wall passes')), `${PLANT_ENV}=${PLANTS.oneAxis} passes the wall with wrap: both: ${show(problems)}`).toBe(true);
    expect(problems.some((p) => p.startsWith('with wrap: x the wall fails')), `${PLANT_ENV}=${PLANTS.oneAxis} passes the wall with wrap: x too`).toBe(false);
  }, TIMEOUT);
});
