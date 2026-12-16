import { describe, expect, it } from 'vitest';
import { deliver, drawingWorld, job } from '../../2373/pixel/helpers.ts';
import { PALETTE, SHIFT, creature, painted, sampled } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, drawingArgs, evidencePngs, flat, pixelHash, png, refusedNaming, type Ran } from './helpers.ts';

const RESULT_PIXELS = '0e06b1a6735d6e19a5d96242c8050e6ab78e6a5a6e90802d75e31beef6ddb8e9';
const SMALL_PIXELS = 'bb56d22a0342c8cfa25481cfd86bb5fe5878f3f422d2c242bff1d18d630209e2';
const PROMPT = 'flat shapes in a few tones, no outline: a round creature with an antenna, standing';
const SMALL_PROMPT = 'flat shapes in a few tones, no outline: the round creature, small';

function supportUnder(ran: Ran, what: string): string[] {
  const reason = String(ran.r.value['reason'] ?? ran.r.text);
  const support = /support\D{0,24}?(\d+(?:\.\d+)?)/.exec(reason);
  return support && Number(support[1]) < 0.8 ? [] : [`${what}'s refusal doesn't name a support under 0.8: ${reason.slice(0, 1200)}`];
}

async function askedAsGrid(plant?: string): Promise<string[]> {
  const result = painted(creature(), 16, SHIFT, 2423);
  expect(pixelHash(result), 'the fixture: AC1\'s recorded 1,024 × 1,024 flat result').toBe(RESULT_PIXELS);
  const w = await drawingWorld(plant);
  deliver(w, { [PROMPT]: png(result) });
  const found: string[] = [];
  for (const [what, pixel] of [['the flat result asked with no from, as #2373 asks it', { cell: 16, palette: PALETTE }], ['the flat result asked with from: grid', { cell: 16, palette: PALETTE, from: 'grid' as const }]] as const) {
    const before = evidencePngs(w);
    const ran = { w, r: await job(w, drawingArgs(PROMPT, [64, 64], pixel)) };
    const refused = refusedNaming(ran, before, 'pixel.no_grid', [/\bframe(?:\.0|_0| [01])\b/], what);
    found.push(...refused, ...(refused.some((f) => f.includes("isn't refused")) ? [] : supportUnder(ran, what)));
  }
  return found;
}

async function tooSmall(plant?: string): Promise<string[]> {
  const small = sampled(creature(), 200);
  expect([pixelHash(small), small.width, small.height], 'the fixture: a 200 × 200 flat result').toEqual([SMALL_PIXELS, 200, 200]);
  const w = await drawingWorld(plant);
  deliver(w, { [SMALL_PROMPT]: png(small) });
  const before = evidencePngs(w);
  const ran = { w, r: await job(w, drawingArgs(SMALL_PROMPT, [64, 64], flat(16))) };
  return refusedNaming(ran, before, 'pixel.source_small', [/\b200\b/, /\b64\b/], 'the 200 px flat result asked at 64 × 64');
}

describe(`${AC[5]} the grid's refusal stands, and a source too small for a majority is refused`, () => {
  it(`${AC[5]} the recorded flat result sent as from: grid, and with no from as #2373 asks, measures a support under 0.8 and is refused with pixel.no_grid naming the frame, and no call made as grid is stored, as flat or at all`, async () => {
    const found = await askedAsGrid();
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} planted ${PLANTS.gridKeptFlat} reduces the refused grid result as flat afterwards, keeps a frame and fails`, async () => {
    const found = await askedAsGrid(PLANTS.gridKeptFlat);
    expect(found.some((f) => /isn't refused/.test(f)) && found.some((f) => /keeps PNG assets|stores frame\.0|made_by\.reduce/.test(f)), `the planted job isn't refused and keeps a frame: ${found.join(' | ') || 'no failure'}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[5]} a 200 px flat result for a 64-cell ask is refused with pixel.source_small naming 200 and 64, and stores nothing`, async () => {
    const found = await tooSmall();
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} planted ${PLANTS.noFloor} reduces the 200 px result anyway, keeps a frame and fails`, async () => {
    const found = await tooSmall(PLANTS.noFloor);
    expect(found.some((f) => /isn't refused/.test(f)) && found.some((f) => /keeps PNG assets|stores frame\.0/.test(f)), `the planted job isn't refused and keeps a frame: ${found.join(' | ') || 'no failure'}`).toBe(true);
  }, TIMEOUT);
});
