import { describe, expect, it } from 'vitest';
import {
  PLANTS, PLANT_ENV, ROW, TILES, TIMEOUT, evidenceProblems, failuresOf, hashesIn, namesNumber, namesWord, noticesOf, registersSeams, seamsHold, seamsOn, sha256, show, type Plant,
} from './helpers.ts';

const FIELDS = { bases: ['suspect'], wrap: 'both' };

async function suspectProblems(plant?: Plant): Promise<string[]> {
  const v = await seamsOn({ suspect: TILES.suspect }, FIELDS, plant);
  const out: string[] = [];
  if (v.outcome !== 'passed' || failuresOf(v).length) out.push(`the suspect tile fails: ${show([v.outcome, failuresOf(v)])}`);
  const ratio = v.readings?.['suspect.x.ratio'];
  if (typeof ratio !== 'number' || Math.abs(ratio - 1.5) > 1e-6) out.push(`the reading suspect.x.ratio isn't 1.5: ${show(v.readings)}`);
  const notices = noticesOf(v).filter((n) => namesWord(n, 'suspect') && namesNumber(n, 3 * ROW) && namesNumber(n, 2 * ROW));
  if (!notices.length) return [...out, `raises no tiles.seam_suspect naming the tile suspect, the wrap's step ${(3 * ROW).toFixed(4)} and the step inside ${(2 * ROW).toFixed(4)}: readout ${show(v.readout ?? [])}`];
  const held = seamsHold({ suspect: TILES.suspect }, FIELDS, plant);
  const hash = notices.flatMap(hashesIn).find((h) => v.evidence.includes(h) && held.evidence[h] !== undefined && sha256(held.evidence[h]!) === h);
  if (!hash) return [...out, `the notice names no hash of an evidence image the check stores: ${show(notices)}, evidence ${show(v.evidence)}, seamsHold's ${show(Object.keys(held.evidence))}`];
  const drawn = evidenceProblems(held.evidence[hash]!, TILES.suspect);
  if (drawn.length) out.push(`the notice's evidence image ${hash} isn't the tile drawn three by three: ${drawn.slice(0, 3).join('; ')}`);
  return out;
}

describe('AC2 #2374.fa5be44b a wrap from 1 to 2 times the largest step inside passes with a notice', () => {
  it('AC2 #2374.fa5be44b a fixture tile whose wrap\'s step is 1.5 times its largest step inside passes and raises tiles.seam_suspect with both steps and the hash of its evidence image', async () => {
    await registersSeams();
    expect(await suspectProblems(), 'the suspect fixture holds').toEqual([]);
  }, TIMEOUT);

  it(`AC2 #2374.fa5be44b planted ${PLANTS.failsSuspect}, a check that fails that tile, fails the fixture`, async () => {
    await registersSeams();
    const problems = await suspectProblems(PLANTS.failsSuspect);
    expect(problems.some((p) => p.startsWith('the suspect tile fails')), `${PLANT_ENV}=${PLANTS.failsSuspect} fails the suspect tile: ${show(problems)}`).toBe(true);
  }, TIMEOUT);

  it(`AC2 #2374.fa5be44b planted ${PLANTS.noNotice}, a check that raises nothing, fails the fixture`, async () => {
    await registersSeams();
    const problems = await suspectProblems(PLANTS.noNotice);
    expect(problems.some((p) => p.startsWith('raises no tiles.seam_suspect')), `${PLANT_ENV}=${PLANTS.noNotice} raises no notice for the suspect tile: ${show(problems)}`).toBe(true);
  }, TIMEOUT);
});
