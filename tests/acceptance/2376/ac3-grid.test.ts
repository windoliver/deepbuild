import { describe, expect, it } from 'vitest';
import { OFF_FRAME, OFF_PIXEL, WALK_CELL, WALK_COLORS, walkOfNineColors, walkWithOnePixelOff } from './fixtures.ts';
import { AC, TIMEOUT, frameNamed, gridFailures, gridFailuresPlanted, naming, paletteFrom, pixelAt, runPalette, sha256, withoutPaletteName } from './helpers.ts';

const walkPalette = () => {
  const walk = walkOfNineColors();
  return paletteFrom(runPalette({ from: 'palette', sprite: sha256(walk) }, walk), 'the walk\'s import');
};

describe(`${AC[3]} pixel.grid takes the palette asset by ID`, () => {
  it(`${AC[3]} pixel.grid with the walk's palette asset ID passes the walk and fails the walk with one pixel off in frame 3, naming frame 3 and (7, 7), with the report the same 9 colors given as a list give apart from the palette's name`, async () => {
    const p = walkPalette();
    const passed = await gridFailures([{ name: 'walk', bytes: walkOfNineColors() }], p.id, WALK_CELL, [p.bytes]);
    expect(passed, `pixel.grid with the ID ${p.id} passes the walk`).toEqual([]);
    const off = walkWithOnePixelOff();
    const byId = await gridFailures([{ name: 'walk', bytes: off }], p.id, WALK_CELL, [p.bytes]);
    expect(naming(byId, 'pixel.off_palette', /\bwalk\b/, frameNamed(OFF_FRAME), pixelAt(...OFF_PIXEL)), `pixel.grid by ID fails naming frame ${OFF_FRAME} and (${OFF_PIXEL.join(', ')}): ${byId.join(' | ') || 'no failure'}`).not.toEqual([]);
    const byList = await gridFailures([{ name: 'walk', bytes: off }], WALK_COLORS, WALK_CELL, []);
    expect(withoutPaletteName(byId, p.id), 'the report by ID is the report by the list of the same colors, apart from the palette\'s name').toEqual(withoutPaletteName(byList, JSON.stringify(WALK_COLORS)));
  }, TIMEOUT);

  it(`${AC[3]} planted grid_id_skips_palette passes the walk with one pixel off when the palette is given by ID`, () => {
    const p = walkPalette();
    const planted = gridFailuresPlanted('grid_id_skips_palette', [{ name: 'walk', bytes: walkWithOnePixelOff() }], p.id, WALK_CELL, [p.bytes]);
    expect(planted, 'the planted pixel.grid passes the walk with one pixel off').toEqual([]);
  }, TIMEOUT);
});
