import { describe, expect, it } from 'vitest';
import { PALETTE, TIMEOUT, deliver, drawArgs, drawingWorld, job, pixelHash, png, statusOf } from '../../2373/pixel/helpers.ts';
import { AC, BLOCKS, CELL, CHANCE, NAMES_FRAME, SIDE, namedIn, noiseOf } from './helpers.ts';

const NOISE_PIXELS = 'fd573ce7dca86c9e9a139a17f92da3bc1d39bb86ba9ac223a7f3c97e646d978c';
const promptOf = (block: number): string => `a ${SIDE / block} px pixel-art field of scattered gravel, ${block} px blocks`;

describe(`${AC[2]} seeded noise with no grid measures a support at chance and is refused`, () => {
  it(`${AC[2]} a 1,024 px picture of seeded noise mapped to the palette, with no grid, measures a support within 0.03 of chance for 16, 8 and 4 px blocks and is refused with pixel.no_grid each time, naming the frame, the support and the chance`, async () => {
    const noise = noiseOf(24240);
    expect(pixelHash(noise), 'the fixture: 1,024 × 1,024, each pixel a seeded palette color').toBe(NOISE_PIXELS);
    const w = await drawingWorld();
    const bytes = png(noise);
    deliver(w, Object.fromEntries(BLOCKS.map((b) => [promptOf(b), bytes])));
    const found: string[] = [];
    const read: string[] = [];
    for (const b of BLOCKS) {
      const asked = SIDE / b;
      const r = await job(w, drawArgs(promptOf(b), [asked, asked], CELL, PALETTE));
      const reason = String(r.value['reason'] ?? r.text);
      if (statusOf(r) !== 'refused') { found.push(`the noise asked as ${b} px blocks isn't refused: it ended ${statusOf(r)}: ${r.text.slice(0, 1200)}`); continue; }
      if (!/pixel\.no_grid/.test(reason)) found.push(`the ${b} px refusal doesn't name pixel.no_grid: ${reason.slice(0, 1200)}`);
      if (!NAMES_FRAME.test(reason)) found.push(`the ${b} px refusal doesn't name the frame: ${reason.slice(0, 1200)}`);
      const { support, chance } = namedIn(reason);
      if (support === null) found.push(`the ${b} px refusal doesn't name the support: ${reason.slice(0, 1200)}`);
      if (chance === null) found.push(`the ${b} px refusal doesn't name the chance: ${reason.slice(0, 1200)}`);
      if (support === null || chance === null) continue;
      if (!(Math.abs(chance - CHANCE[b]!) <= 0.01)) found.push(`the ${b} px refusal names a chance of ${chance}, not ${CHANCE[b]}: ${reason.slice(0, 1200)}`);
      if (!(Math.abs(support - chance) <= 0.03)) found.push(`the noise asked as ${b} px blocks measures a support of ${support}, not within 0.03 of its chance ${chance}: ${reason.slice(0, 1200)}`);
      read.push(`${b} px: support ${support}, chance ${chance}`);
    }
    console.log(`${AC[2]}: ${read.join('; ')}`);
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT); // deadline: a hung hub or job fails the test instead of holding the lane
});
