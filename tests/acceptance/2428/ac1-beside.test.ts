import { describe, expect, it } from 'vitest';
import { bestShare, found96, hero55, mage56 } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, failsNaming, heightsRead, judged, none, passesCast, pngOf, ranBeside, spriteCast } from './helpers.ts';

describe(`${AC[1]} a mage drawn beside the hero is read at the hero's block size on its own lines`, () => {
  it(`${AC[1]} the recorded result in which 96% of the hero's cells came back equal and the mage stands half a block right of the hero's lines stores the expected 64 × 72 frame, which passes pixel.grid, with made_by.beside found 0.96, block [8, 8], offset [4, 0] and 2 specks`, async () => {
    const b = found96();
    expect([bestShare(b), b.changed, b.layout.k, b.shift], "the fixture: 96% of the hero's 3,200 cells equal at the best block and place, 128 changed, 8 px a cell, the mage drawn 4 px right of the hero's lines").toEqual([0.96, 128, 8, [4, 0]]);
    none(await judged(await ranBeside(b)), 'the beside drawing');
  }, TIMEOUT);

  it(`${AC[1]} sprite.cast with heights {mage: 1} passes the hero of 55 rows and the expected mage frame of 56`, async () => {
    const c = await spriteCast({ hero: pngOf(hero55()), mage: pngOf(mage56()) }, { reference: 'hero', heights: { mage: 1 } });
    passesCast(c, 'the hero and the mage');
    none(heightsRead(c, { hero: 55, mage: 56 }), 'the heights sprite.cast reads');
  });

  it(`${AC[1]} planted ${PLANTS.rulerLines} reads the mage on the hero's lines, half a block off, mixes neighbouring cells and stores a frame that differs from the expected one`, async () => {
    const failures = await judged(await ranBeside(found96(), PLANTS.rulerLines));
    failsNaming(failures, /^the stored frame differs from the expected frame/, PLANTS.rulerLines);
  }, TIMEOUT);
});
