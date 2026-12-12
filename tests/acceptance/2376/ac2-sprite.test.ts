import { describe, expect, it } from 'vitest';
import { WALK_COLORS, pictureOfFiveThousandColors, walkOfNineColors } from './fixtures.ts';
import { AC, TIMEOUT, paletteFrom, runPalette, sha256 } from './helpers.ts';

describe(`${AC[2]} a palette counted from a pixel asset`, () => {
  it(`${AC[2]} palette {sprite} on the 4-frame walk gives its 9 colors in first-seen order by frame, then row, then column`, () => {
    const walk = walkOfNineColors();
    const p = paletteFrom(runPalette({ from: 'palette', sprite: sha256(walk) }, walk), 'the walk\'s import');
    expect(p.colors, 'the walk\'s 9 colors, first seen by frame, then row, then column').toEqual(WALK_COLORS);
  }, TIMEOUT);

  it(`${AC[2]} palette {sprite} on a picture of 5,000 colors is refused with palette.too_many naming 5,000 and 256, and stores nothing`, () => {
    const picture = pictureOfFiveThousandColors();
    const ran = runPalette({ from: 'palette', sprite: sha256(picture) }, picture);
    expect(ran.refused ?? `not refused; it wrote ${Object.keys(ran.outputs).join(', ')}`, 'refused with palette.too_many naming 5,000 and 256').toMatch(/^palette\.too_many:(?=.*\b5[,.  ]?000\b)(?=.*\b256\b)/s);
    expect(Object.keys(ran.outputs), 'the refused import writes nothing').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} planted keeps_first_256 stores a palette asset of 256 colors from the 5,000-color picture where it must refuse`, () => {
    const picture = pictureOfFiveThousandColors();
    const p = paletteFrom(runPalette({ from: 'palette', sprite: sha256(picture) }, picture, 'keeps_first_256'), 'the planted import of the 5,000-color picture');
    expect(p.colors.length, 'the planted import keeps the first 256 colors').toBe(256);
  }, TIMEOUT);
});
