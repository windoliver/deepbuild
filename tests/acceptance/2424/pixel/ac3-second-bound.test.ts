import { describe, expect, it } from 'vitest';
import { PALETTE, TIMEOUT, deliver, drawArgs, drawingWorld, evidencePngs, job, pixelHash, png, shaOf, show, statusOf, stored } from '../../2373/pixel/helpers.ts';
import { AC, CELL, CHANCE, NAMES_FRAME, halfOnGrid, namedIn } from './helpers.ts';

const HALF_PIXELS = '5317e3287960f9d69b9516b7c74cc29cc6507c867677957a03584a090ba575f6';
const PROMPT = 'a 256 px pixel-art wall, its top in 4 px tiles and its bottom in loose stones';

describe(`${AC[3]} a support over 0.8 that stands too little above chance is refused by the second bound`, () => {
  it(`${AC[3]} a 1,024 px fixture whose color changes lie half on a 4 px grid and half at seeded places measures a support over 0.8, is refused with pixel.no_grid because (support − chance) ÷ (1 − chance) is under 0.6, naming the frame, the support and the chance, and no asset an item can name is stored`, async () => {
    const half = halfOnGrid(24245);
    expect(pixelHash(half), 'the fixture: 1,024 × 1,024, its top half in 4 px blocks and its bottom half in cells cut at seeded places').toBe(HALF_PIXELS);
    const w = await drawingWorld();
    deliver(w, { [PROMPT]: png(half) });
    const before = evidencePngs(w);
    const r = await job(w, drawArgs(PROMPT, [256, 256], CELL, PALETTE));
    const found: string[] = [];
    const reason = String(r.value['reason'] ?? r.text);
    if (statusOf(r) !== 'refused') found.push(`the half-and-half result asked as 4 px blocks isn't refused: it ended ${statusOf(r)}: ${r.text.slice(0, 1200)}`);
    else {
      if (!/pixel\.no_grid/.test(reason)) found.push(`the refusal doesn't name pixel.no_grid: ${reason.slice(0, 1200)}`);
      if (!NAMES_FRAME.test(reason)) found.push(`the refusal doesn't name the frame: ${reason.slice(0, 1200)}`);
      const { support, chance } = namedIn(reason);
      if (support === null) found.push(`the refusal doesn't name the support: ${reason.slice(0, 1200)}`);
      if (chance === null) found.push(`the refusal doesn't name the chance: ${reason.slice(0, 1200)}`);
      if (support !== null && chance !== null) {
        const above = (support - chance) / (1 - chance);
        if (!(Math.abs(chance - CHANCE[4]!) <= 0.01)) found.push(`the refusal names a chance of ${chance}, not ${CHANCE[4]}: ${reason.slice(0, 1200)}`);
        if (!(support > 0.8)) found.push(`the fixture measures a support of ${support}, not over 0.8, so the 0.8 floor and not the second bound refused it: ${reason.slice(0, 1200)}`);
        if (!(above < 0.6)) found.push(`the named support ${support} and chance ${chance} give (support − chance) ÷ (1 − chance) = ${above.toFixed(3)}, not under 0.6: ${reason.slice(0, 1200)}`);
        console.log(`${AC[3]}: refused, support ${support}, chance ${chance}, (support − chance) ÷ (1 − chance) ${above.toFixed(3)}: ${reason.slice(0, 600)}`);
      }
    }
    const added = [...evidencePngs(w)].filter((s) => !before.has(s));
    if (added.length) found.push(`the run keeps PNG assets an item can name: ${added.join(', ')}`);
    const frame = shaOf(r, 'frame.0');
    if (frame && stored(w, frame)) found.push(`the run stores frame.0 ${frame}: ${show(r.value['outputs'], 600)}`);
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT); // deadline: a hung hub or job fails the test instead of holding the lane
});
