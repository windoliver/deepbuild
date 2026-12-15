import { describe, expect, it } from 'vitest';
import { PALETTE, TIMEOUT, deliver, drawArgs, drawingWorld, job, pixelHash, png, show, snapOf, statusOf } from '../../2373/pixel/helpers.ts';
import { AC, BLOCKS, CELL, CHANCE, SIDE, gridOf } from './helpers.ts';

const SEEDS: Record<number, number> = { 16: 24241, 8: 24242, 4: 24243 };
const PIXELS: Record<number, string> = {
  16: '8ebaf8e4aed3394b51c4357863c5ecacd005fa26bf7cff59ab93d1d080774462',
  8: 'c13f4e7d3f1c4718423c417e0d02b450c139af671a6ad2557da1b993f5405fdb',
  4: 'b94d5f8fb687ba913bb259a539338cf7800d24bf2b511af49855c864472a6966',
};
const promptOf = (block: number): string => `a ${SIDE / block} px pixel-art floor of tiles in ${block} px blocks, top view`;

describe(`${AC[1]} made_by.snap records the chance of the block the job measured`, () => {
  it(`${AC[1]} asks that give blocks of exactly 16, 8 and 4 px on a 1,024 px result each record made_by.snap.chance 0.5625, 0.625 and 0.75 within 0.001`, async () => {
    const results = Object.fromEntries(BLOCKS.map((b) => [b, gridOf(b, SEEDS[b]!)]));
    expect(BLOCKS.map((b) => pixelHash(results[b]!)), 'the fixtures: 1,024 × 1,024 pictures of 16, 8 and 4 px blocks of seeded palette colors').toEqual(BLOCKS.map((b) => PIXELS[b]));
    const w = await drawingWorld();
    deliver(w, Object.fromEntries(BLOCKS.map((b) => [promptOf(b), png(results[b]!)])));
    const found: string[] = [];
    const read: string[] = [];
    for (const b of BLOCKS) {
      const asked = SIDE / b;
      const r = await job(w, drawArgs(promptOf(b), [asked, asked], CELL, PALETTE));
      if (statusOf(r) !== 'done') { found.push(`the ${asked} × ${asked} ask of the 1,024 px result in ${b} px blocks isn't done: ${r.text.slice(0, 1200)}`); continue; }
      const snap = snapOf(r);
      const block = snap?.['block'];
      const chance = snap?.['chance'];
      if (!Array.isArray(block) || block[0] !== b || block[1] !== b) found.push(`the ${asked} × ${asked} ask's made_by.snap.block is ${show(block)}, not [${b}, ${b}]: made_by.snap ${show(snap)}`);
      if (typeof chance !== 'number' || !(Math.abs(chance - CHANCE[b]!) <= 0.001)) found.push(`the ${b} px blocks' made_by.snap.chance is ${show(chance)}, not ${CHANCE[b]} within 0.001: made_by.snap ${show(snap)}`);
      read.push(`${b} px: made_by.snap ${show(snap)}`);
    }
    console.log(`${AC[1]} on ${process.platform} ${process.arch}: ${read.join('; ')}`);
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT); // deadline: a hung hub or job fails the test instead of holding the lane
});
