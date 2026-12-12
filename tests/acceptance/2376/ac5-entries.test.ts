import { describe, expect, it } from 'vitest';
import { BAD_HEX_LINE, DOUBLED, DOUBLED_COLORS, RGBA_KEPT, doubledGpl, fiveDigitHex, palCountingSixteenOverFifteen, rgbaGplClearFirst, swatchOf } from './fixtures.ts';
import { AC, TIMEOUT, gridFailures, naming, paletteFrom, reportFrom, runPalette } from './helpers.ts';

const ONCE = DOUBLED_COLORS.filter((c, i) => DOUBLED_COLORS.indexOf(c) === i);

describe(`${AC[5]} doubled, transparent and broken entries`, () => {
  it(`${AC[5]} a .gpl listing one color twice imports it once at its first place with duplicates 1, and a .gpl under Channels: RGBA whose first entry has alpha 0 imports without it with transparent 1`, () => {
    const doubled = runPalette({ from: 'palette', file: '.gpl' }, doubledGpl());
    expect(paletteFrom(doubled, 'the doubled .gpl\'s import').colors, `${DOUBLED} once, at its first place`).toEqual(ONCE);
    expect(reportFrom(doubled, 'the doubled .gpl\'s import'), 'the report counts one duplicate').toMatchObject({ duplicates: 1, transparent: 0 });
    const clear = runPalette({ from: 'palette', file: '.gpl' }, rgbaGplClearFirst());
    expect(paletteFrom(clear, 'the RGBA .gpl\'s import').colors, 'the entry of alpha 0 is left out').toEqual(RGBA_KEPT);
    expect(reportFrom(clear, 'the RGBA .gpl\'s import'), 'the report counts one transparent entry').toMatchObject({ duplicates: 0, transparent: 1 });
  }, TIMEOUT);

  it(`${AC[5]} a .hex line of five digits is refused naming line 3, and a .pal whose count line says 16 over 15 colors is refused naming 16 and 15, each storing nothing`, () => {
    const hex = runPalette({ from: 'palette', file: '.hex' }, fiveDigitHex());
    expect(hex.refused ?? 'not refused', `the .hex import is refused naming line ${BAD_HEX_LINE}`).toMatch(new RegExp(`^palette\\.unreadable:.*\\bline ${BAD_HEX_LINE}\\b`, 's'));
    expect(Object.keys(hex.outputs), 'the refused .hex import writes nothing').toEqual([]);
    const pal = runPalette({ from: 'palette', file: '.pal' }, palCountingSixteenOverFifteen());
    expect(pal.refused ?? 'not refused', 'the .pal import is refused naming 16 and 15').toMatch(/^palette\.unreadable:(?=.*\b16\b)(?=.*\b15\b)/s);
    expect(Object.keys(pal.outputs), 'the refused .pal import writes nothing').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} planted keeps_doubled_color imports the doubled .gpl with its color at two indices, and pixel.grid by that asset's ID fails with palette.unreadable naming the color`, async () => {
    const planted = paletteFrom(runPalette({ from: 'palette', file: '.gpl' }, doubledGpl(), 'keeps_doubled_color'), 'the planted import of the doubled .gpl');
    expect(planted.colors.filter((c) => c === DOUBLED).length, `the planted import keeps ${DOUBLED} at two indices`).toBe(2);
    const failures = await gridFailures([{ name: 'swatch', bytes: swatchOf(DOUBLED) }], planted.id, 16, [planted.bytes]);
    expect(naming(failures, 'palette.unreadable', new RegExp(DOUBLED, 'i')), `pixel.grid fails with palette.unreadable naming ${DOUBLED}: ${failures.join(' | ') || 'no failure'}`).not.toEqual([]);
  }, TIMEOUT);
});
