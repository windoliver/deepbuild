import { describe, expect, it } from 'vitest';
import { SIXTEEN, sixteenAct, sixteenGpl, sixteenHex, sixteenPal, sixteenPngStrip } from './fixtures.ts';
import { AC, TIMEOUT, firstColorDiffering, paletteFrom, runPalette } from './helpers.ts';

const bgrOf = (hex: string): string => `#${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`;

describe(`${AC[1]} five palette files of one 16 colors give one palette asset`, () => {
  it(`${AC[1]} the 16-color .gpl, .hex, .pal and 772-byte .act with count 16 import to one palette asset hash, and the .png strip of the same colors in order gives that hash too`, () => {
    const forms: [string, Buffer][] = [['.gpl', sixteenGpl()], ['.hex', sixteenHex()], ['.pal', sixteenPal()], ['.act', sixteenAct()], ['.png', sixteenPngStrip()]];
    const [gpl, ...others] = forms.map(([file, bytes]) => [file, paletteFrom(runPalette({ from: 'palette', file }, bytes), `the ${file} import`)] as const);
    expect(gpl![1].json, 'the .gpl import is the palette asset {colors} of the 16 colors in the file\'s order, lowercase, with no labels').toEqual({ colors: SIXTEEN });
    for (const [file, p] of others) {
      expect(p.id, `the ${file} import has the .gpl import's hash: ${firstColorDiffering(SIXTEEN, p.colors, 'the .gpl') ?? `its colors match, its asset is ${p.bytes.toString('utf8').slice(0, 300)}`}`).toBe(gpl![1].id);
    }
  }, TIMEOUT);

  it(`${AC[1]} planted act_reads_bgr gives the .act import another hash than the .gpl's, and the first color it names differing is color 1`, () => {
    const gpl = paletteFrom(runPalette({ from: 'palette', file: '.gpl' }, sixteenGpl()), 'the .gpl import');
    const act = paletteFrom(runPalette({ from: 'palette', file: '.act' }, sixteenAct(), 'act_reads_bgr'), 'the planted .act import');
    expect(act.id, 'the planted .act import has another hash than the .gpl import').not.toBe(gpl.id);
    expect(firstColorDiffering(gpl.colors, act.colors, 'the .gpl'), 'the first color differing is color 1, read blue, green, red').toBe(`color 1 is ${bgrOf(SIXTEEN[0]!)}, where the .gpl gives ${SIXTEEN[0]}`);
  }, TIMEOUT);
});
