import { describe, expect, it } from 'vitest';
import { PLANTS, PLANT_ENV, ROW, TILES, TIMEOUT, failuresOf, hasCode, namesNumber, namesWord, noticesOf, registersSeams, seamsOn, show, type Plant } from './helpers.ts';

const near = (v: number | undefined, want: number): boolean => typeof v === 'number' && Math.abs(v - want) <= 1e-3 * Math.abs(want);

async function shadedProblems(plant?: Plant): Promise<string[]> {
  const v = await seamsOn({ shaded: TILES.shaded }, { bases: ['shaded'], wrap: 'both' }, plant);
  const out: string[] = [];
  if (v.outcome !== 'failed') out.push(`the shaded tile passes: ${show(v, 800)}`);
  const named = failuresOf(v).filter((f) => hasCode(f, 'tiles.seam') && namesWord(f, 'shaded') && namesWord(f, 'x') && namesNumber(f, ROW) && namesNumber(f, 15 * ROW));
  if (!named.length) out.push(`no tiles.seam failure names the tile shaded, the axis x, the step inside ${ROW.toFixed(4)} and the wrap's step ${(15 * ROW).toFixed(4)}: ${show(failuresOf(v))}`);
  const r = v.readings ?? {};
  if (!near(r['shaded.x.inside'], ROW) || !near(r['shaded.x.wrap'], 15 * ROW) || !near(r['shaded.x.ratio'], 15)) out.push(`the readings shaded.x.inside, shaded.x.wrap and shaded.x.ratio aren't ${ROW.toFixed(4)}, ${(15 * ROW).toFixed(4)} and 15: ${show(r)}`);
  return out;
}

describe('AC1 #2374.8f7ad378 a base tile held to its own wrap', () => {
  it('AC1 #2374.8f7ad378 a 16 px fixture grass tile drawn to repeat passes tiles.seams on both axes with a ratio of at most 1 and no notice', async () => {
    await registersSeams();
    const v = await seamsOn({ grass: TILES.grass }, { bases: ['grass'], wrap: 'both' });
    expect([v.outcome, failuresOf(v)], 'the grass tile passes').toEqual(['passed', []]);
    expect(noticesOf(v), 'the grass tile raises no tiles.seam_suspect').toEqual([]);
    const r = v.readings ?? {};
    expect([r['grass.x.ratio'], r['grass.y.ratio']].map((n) => typeof n === 'number' && n >= 0 && n <= 1), `the readings grass.x.ratio and grass.y.ratio are each at most 1: ${show(r)}`).toEqual([true, true]);
  }, TIMEOUT);

  it('AC1 #2374.8f7ad378 a flat tile passes tiles.seams with no notice', async () => {
    await registersSeams();
    const v = await seamsOn({ flat: TILES.flat }, { bases: ['flat'], wrap: 'both' });
    expect([v.outcome, failuresOf(v), noticesOf(v)], 'the flat tile passes and raises no notice').toEqual(['passed', [], []]);
  }, TIMEOUT);

  it('AC1 #2374.8f7ad378 a flat tile shaded so that column x holds x rows one palette step lighter has a step of one row\'s distance inside and 15 rows\' at the wrap, a ratio of 15, and fails with tiles.seam on x, naming the tile, the axis and both steps', async () => {
    await registersSeams();
    expect(await shadedProblems(), 'the shaded fixture holds').toEqual([]);
  }, TIMEOUT);

  it(`AC1 #2374.8f7ad378 planted ${PLANTS.corner}, a check that compares only the four corner pixels, passes the shaded tile and so fails its fixture`, async () => {
    await registersSeams();
    const problems = await shadedProblems(PLANTS.corner);
    expect(problems.some((p) => p.startsWith('the shaded tile passes')), `${PLANT_ENV}=${PLANTS.corner} passes the shaded tile: ${show(problems)}`).toBe(true);
  }, TIMEOUT);
});
