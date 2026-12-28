import { describe, expect, it } from 'vitest';
import { PICTURE_CELL, SIXTY_FOUR, pictureOfSixtyFourColors } from './fixtures.ts';
import { AC, TIMEOUT, gridFailures, paletteAssetOf, runProcedural, sha256 } from './helpers.ts';

const sixtyFour = paletteAssetOf(SIXTY_FOUR);
const SPRITE = { kind: 'creature', cell: 16, palette: sha256(sixtyFour), frames: 1, seed: 2376 };

describe(`${AC[4]} a 64-color palette asset is checked, never drawn`, () => {
  it(`${AC[4]} pixel.grid takes the 64-color palette asset by ID and passes a picture holding all 64 colors`, async () => {
    const failures = await gridFailures([{ name: 'sixty-four', bytes: pictureOfSixtyFourColors() }], sha256(sixtyFour), PICTURE_CELL, [sixtyFour]);
    expect(failures, 'pixel.grid passes the 64-color picture against the 64-color palette asset').toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} sprite.procedural refuses the 64-color palette asset with palette.too_large_to_draw naming 64 and 32, and writes nothing`, () => {
    const ran = runProcedural(SPRITE, [sixtyFour]);
    expect(ran.refused ?? `not refused; it wrote ${Object.keys(ran.outputs).join(', ')}`, 'refused with palette.too_large_to_draw naming 64 and 32').toMatch(/palette\.too_large_to_draw(?=.*\b64\b)(?=.*\b32\b)/s);
    expect(Object.keys(ran.outputs), 'the refused job writes nothing').toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} planted procedural_draws_past_32 draws a sprite in the 64-color palette where it must refuse`, () => {
    const ran = runProcedural(SPRITE, [sixtyFour], 'procedural_draws_past_32');
    expect(ran.refused, 'the planted sprite.procedural isn\'t refused').toBeNull();
    expect(ran.outputs['sprite']?.length ?? 0, 'the planted sprite.procedural writes a sprite').toBeGreaterThan(0);
  }, TIMEOUT);
});
