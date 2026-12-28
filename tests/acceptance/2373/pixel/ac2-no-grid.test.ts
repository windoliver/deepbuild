import { describe, expect, it } from 'vitest';
import {
  AC, PALETTE, PLANTS, TIMEOUT, deliver, drawArgs, drawingWorld, evidencePngs, job, mixedGrid1024, pixelHash, png, shaOf, show, statusOf, stored,
} from './helpers.ts';

const MIXED_PIXELS = 'a790f2e50761e77c8763e97e507c915c372e2bdae37f4d37f98cfaba5ef5b1eb';
const PROMPT = 'a 64 px pixel-art wall of tiles, front view';

async function refusal(plant?: string): Promise<string[]> {
  const mixed = mixedGrid1024();
  expect(pixelHash(mixed), 'the fixture: 1,024 × 1,024, its left half in 16 px blocks and its right half in 12 px blocks').toBe(MIXED_PIXELS);
  const w = await drawingWorld(plant);
  deliver(w, { [PROMPT]: png(mixed) });
  const before = evidencePngs(w);
  const r = await job(w, drawArgs(PROMPT, [64, 64], 16, PALETTE));
  const found: string[] = [];
  const reason = String(r.value['reason'] ?? r.text);
  if (statusOf(r) !== 'refused') found.push(`the result whose blocks are 16 px on the left and 12 px on the right isn't refused: it ended ${statusOf(r)}: ${r.text.slice(0, 1200)}`);
  else {
    if (!/pixel\.no_grid/.test(reason)) found.push(`the refusal doesn't name pixel.no_grid: ${reason.slice(0, 1200)}`);
    if (!/\bframe(?:\.0|_0| [01])\b/.test(reason)) found.push(`the refusal doesn't name the frame: ${reason.slice(0, 1200)}`);
    const support = /support\D{0,24}?(\d+(?:\.\d+)?)/.exec(reason);
    if (!support || !(Number(support[1]) < 0.8)) found.push(`the refusal doesn't name a support under 0.8: ${reason.slice(0, 1200)}`);
    else console.log(`${AC[2]}: refused, support ${support[1]}: ${reason.slice(0, 600)}`);
  }
  const added = [...evidencePngs(w)].filter((s) => !before.has(s));
  if (added.length) found.push(`the run keeps PNG assets an item can name: ${added.join(', ')}`);
  const frame = shaOf(r, 'frame.0');
  if (frame && stored(w, frame)) found.push(`the run stores frame.0 ${frame}: ${show(r.value['outputs'], 600)}`);
  return found;
}

describe(`${AC[2]} a result that doesn't hold the asked grid is refused with pixel.no_grid`, () => {
  it(`${AC[2]} the recorded 1,024 px result whose left half holds 16 px blocks and right half 12 px blocks measures a support under 0.8 and is refused with pixel.no_grid naming the frame and the support, and no asset an item can name is stored`, async () => {
    const found = await refusal();
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} planted ${PLANTS.noGrid} snaps the same result anyway, stores a frame and fails the fixture`, async () => {
    const found = await refusal(PLANTS.noGrid);
    expect(found.some((f) => /isn't refused/.test(f)) && found.some((f) => /keeps PNG assets|stores frame\.0/.test(f)), `the planted job isn't refused and keeps a frame: ${found.join(' | ') || 'no failure'}`).toBe(true);
  }, TIMEOUT);
});
