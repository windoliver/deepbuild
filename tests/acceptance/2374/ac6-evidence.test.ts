import { describe, expect, it } from 'vitest';
import { EVIDENCE, PLANTS, PLANT_ENV, TILES, TIMEOUT, evidenceProblems, registersSeams, seamsHold, seamsOn, sha256, show, type Plant } from './helpers.ts';

const FIELDS = { bases: ['shaded'], wrap: 'both' };

async function shadedEvidence(plant?: Plant): Promise<string[]> {
  const v = await seamsOn({ shaded: TILES.shaded }, FIELDS, plant);
  const held = seamsHold({ shaded: TILES.shaded }, FIELDS, plant);
  const hashes = Object.keys(held.evidence);
  expect(hashes.length, `seamsHold stores one evidence image for the one tile that fails: ${show(hashes)}`).toBe(1);
  const png = held.evidence[hashes[0]!]!;
  expect(sha256(png), 'the evidence image is stored by its hash').toBe(hashes[0]);
  expect(v.evidence, 'the tiles.seams result cites the evidence image by its hash').toContain(hashes[0]);
  return evidenceProblems(png, TILES.shaded);
}

describe('AC6 #2374.4426bc1c the evidence is the tile drawn three by three', () => {
  it(`AC6 #2374.4426bc1c for the shaded tile the check stores a ${EVIDENCE} × ${EVIDENCE} px evidence image by hash, in which every 4 × 4 block is one color and the tile appears nine times`, async () => {
    await registersSeams();
    expect((await shadedEvidence()).slice(0, 10), 'every 4 × 4 block is one color, the tile\'s pixel at the block modulo 16').toEqual([]);
  }, TIMEOUT);

  it(`AC6 #2374.4426bc1c planted ${PLANTS.linear}, a check that enlarges by linear sampling, leaves a block of two colors and fails, naming the block`, async () => {
    await registersSeams();
    const problems = await shadedEvidence(PLANTS.linear);
    const mixed = problems.filter((p) => /^block \(\d+, \d+\), pixels .* holds (\d+) colors/.test(p));
    expect(mixed.length, `${PLANT_ENV}=${PLANTS.linear} leaves a block of two colors or more, named: ${show(problems.slice(0, 3))}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
