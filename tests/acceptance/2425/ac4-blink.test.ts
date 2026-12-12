import { describe, expect, it } from 'vitest';
import { PALETTE, TORCH_PALETTE, aloneWalk, blinksOf, heldWalk, png, stripOf, torch } from './fixtures.ts';
import { AC, CHECK_PLANT_ENV, PLANTS, failsNaming, framesHold, none } from './helpers.ts';

const WORST = { frame: 14, count: 10 };

function fixtureHolds(): void {
  const [walk, held, flame] = [blinksOf(aloneWalk(), false), blinksOf(heldWalk(), false), blinksOf(torch(), true)];
  expect(
    [walk.total, walk.opaqueInThree, walk.worst, held.total, flame.total, flame.opaqueInThree],
    'the fixtures: the walk snapped frame by frame blinks 135 of 6,652 pixels opaque in three frames running (2.03%), most in frame 14 (10); the same walk held blinks none; the torch blinks 32 of 190 (16.8%)',
  ).toEqual([135, 6652, WORST, 0, 32, 190]);
}

async function blinkProblems(plant?: string): Promise<string[]> {
  fixtureHolds();
  const check = await framesHold();
  const out: string[] = [];
  if (plant) process.env[CHECK_PLANT_ENV] = plant;
  try {
    const blinking = await check(png(stripOf(aloneWalk())), PALETTE, { drift: 1 });
    const named = blinking.filter((f) => f.startsWith('sprite.blink') && /\bframe 14\b/.test(f) && new RegExp(`\\b${WORST.count}\\b`).test(f));
    if (!named.length) out.push(`the blinking walk gets ${JSON.stringify(blinking)}, not a sprite.blink failure naming frame 14 and its count ${WORST.count}`);
    const held = await check(png(stripOf(heldWalk())), PALETTE, { drift: 1 });
    if (held.length) out.push(`the same walk held fails: ${held.join(' | ')}`);
    const lit = await check(png(stripOf(torch())), TORCH_PALETTE, { drift: 1, loop: true, blink_max: 0.2 });
    if (lit.length) out.push(`the torch with blink_max 0.2 fails: ${lit.join(' | ')}`);
    const unlit = await check(png(stripOf(torch())), TORCH_PALETTE, { drift: 1, loop: true });
    if (!unlit.some((f) => f.startsWith('sprite.blink'))) out.push(`the torch at the default blink_max gets ${JSON.stringify(unlit)}, not sprite.blink`);
  } finally {
    delete process.env[CHECK_PLANT_ENV];
  }
  return out;
}

describe(`${AC[4]} sprite.frames reads the pixels that blink`, () => {
  it(`${AC[4]} the fixture walk snapped frame by frame, 2.03% of its pixels blinking, fails sprite.frames with sprite.blink naming frame 14 and its count 10; the same walk held passes; the torch passes with blink_max 0.2 and fails with sprite.blink at the default`, async () => {
    none(await blinkProblems(), 'sprite.frames on the walks and the torch');
  });

  it(`${AC[4]} planted ${PLANTS.boxBaseline} reads only the box, the baseline and the loop, passes the blinking walk and fails its fixture`, async () => {
    failsNaming(await blinkProblems(PLANTS.boxBaseline), /^the blinking walk gets/, `sprite.frames under ${PLANTS.boxBaseline}`);
  });
});
