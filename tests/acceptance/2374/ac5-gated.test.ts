import { describe, expect, it } from 'vitest';
import { PLANTS, PLANT_ENV, TILES, TIMEOUT, hasCode, jobReport, namesWord, registersSeams, show, transitions, type Plant } from './helpers.ts';

const KIND = 'tiles.transitions';
const JOB = transitions({ floor: TILES.floor, water: TILES.waterSeam });

async function gatedProblems(plant?: Plant): Promise<string[]> {
  const r = await jobReport(KIND, JOB, plant);
  const out: string[] = [];
  if (r.stored) out.push(`the job stores its tiles: it writes ${Object.keys(r.outputs).filter((n) => n.startsWith('tile.')).length} tiles and its output checks ${r.checks.join(', ')} all pass`);
  if (!r.lines.some((l) => hasCode(l, 'tiles.seam') && namesWord(l, 'water') && namesWord(l, 'x'))) out.push(`its report names no tiles.seam failure of the base tile water on the axis x: ${show(r.lines.slice(0, 5))}`);
  return out;
}

describe('AC5 #2374.35ce7c54 tiles.transitions holds its base tiles to their wrap first', () => {
  it('AC5 #2374.35ce7c54 a tiles.transitions job whose water base tile fails tiles.seam stores no output an item can name, and its report names the base tile and the axis', async () => {
    expect(await gatedProblems(), 'the gated fixture holds').toEqual([]);
  }, TIMEOUT);

  it(`AC5 #2374.35ce7c54 planted ${PLANTS.skips}, a job that skips the check, stores its tiles and fails the fixture`, async () => {
    await registersSeams();
    const problems = await gatedProblems(PLANTS.skips);
    expect(problems.some((p) => p.startsWith('the job stores its tiles: it writes 47 tiles')), `${PLANT_ENV}=${PLANTS.skips} stores the 47 tiles: ${show(problems)}`).toBe(true);
  }, TIMEOUT);
});
