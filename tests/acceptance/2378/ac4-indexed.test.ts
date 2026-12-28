import { describe, expect, it } from 'vitest';
import { gridHolds } from '../../../packages/jobs/asset-tools/check/pixel.mjs';
import { codesAt } from './compose.ts';
import { INDEXED, PALETTE16, TAG, TRANSPARENT_INDEX, bgIndex, firstTopClearOverColor, hex, mergeExpected, sha256 } from './fixtures.ts';
import { TIMEOUT, frameImage, imported, jsonOutput, namedIn, none, pixelOf, pixelProblems, shown, type Ran } from './helpers.ts';

const CELL = 16;
const frames = INDEXED.durations.map((_, f) => f);
const want = frames.map((f) => mergeExpected(INDEXED, f));
const pixelAtFrame = (ran: Ran, x: number, y: number): number[] => {
  const img = frameImage(ran, TAG, 0);
  return typeof img === 'string' ? [-1, -1, -1, -1] : pixelOf(img, x, y);
};
const mergeProblems = (ran: Ran): string[] => frames.flatMap((f) => pixelProblems(frameImage(ran, TAG, f), want[f]!, INDEXED.width, INDEXED.height, `frame ${f + 1}`));

function paletteProblems(ran: Ran): string[] {
  const asset = jsonOutput(ran, 'palette');
  if (typeof asset === 'string') return [asset];
  const colors = PALETTE16.map(hex);
  return shown(asset['colors']) === shown(colors) ? [] : [`the palette asset's colors are ${shown(asset['colors'])}, where the file's 16 in order are ${shown(colors)}`];
}

describe('AC4 #2378.fa4fa0a8 an indexed file merges by its palette and gives a palette asset', () => {
  it('AC4 #2378.fa4fa0a8 the 16-color indexed fixture, transparent index 3, merges to frames whose upper layer\'s index-3 pixels show the background under them and whose background\'s index-3 pixels show the palette\'s own color; its palette asset holds the file\'s 16 colors in order, and pixel.grid passes every frame against that asset by ID with nothing set by hand', () => {
    const [x, y] = firstTopClearOverColor(INDEXED, 0);
    expect(codesAt(want[0]!, INDEXED.width, x, y).map(Math.round), `the fixture: the upper layer's index 3 at (${x}, ${y}) shows the background's index ${bgIndex(x, y)}`).toEqual(PALETTE16[bgIndex(x, y)]);
    expect(codesAt(want[0]!, INDEXED.width, 0, 0).map(Math.round), 'the fixture: the background\'s index 3 at (0, 0) shows the palette\'s color 3').toEqual(PALETTE16[TRANSPARENT_INDEX]);
    const ran = imported(INDEXED, 'merge');
    none(mergeProblems(ran), 'each merged frame equals the fixture\'s, pixel for pixel within one code');
    none(paletteProblems(ran), 'the palette asset holds the file\'s 16 colors in order');
    const palette = ran.outputs['palette']!;
    const assets = frames.map((f) => {
      const n = (jsonOutput(ran, 'clips') as Record<string, { frame: number }[]>)[TAG]![f]!.frame;
      return { name: `frame ${f + 1}`, bytes: ran.outputs[`frame.${n}`]!, frame: f + 1 };
    });
    none(gridHolds(assets, sha256(palette), CELL, [palette]), `pixel.grid by the palette asset's ID ${sha256(palette)} passes every frame`);
  }, TIMEOUT);

  it('AC4 #2378.fa4fa0a8 planted index_drawn_above draws the upper layer\'s index 3 as its color, hiding what lies under it, and the check fails naming the first such pixel', () => {
    const [x, y] = firstTopClearOverColor(INDEXED, 0);
    const planted = imported(INDEXED, 'merge', 'index_drawn_above');
    expect(pixelAtFrame(planted, x, y), `the planted importer draws the upper layer's index 3 at (${x}, ${y}) as the palette's color 3`).toEqual(PALETTE16[TRANSPARENT_INDEX]);
    const lines = mergeProblems(planted);
    namedIn(lines.slice(0, 1), [new RegExp(`^frame 1's pixel \\(${x}, ${y}\\) is ${PALETTE16[TRANSPARENT_INDEX]!.join(',')}\\b`)], 'the first failure of planted index_drawn_above');
    none(mergeProblems(imported(INDEXED, 'merge')), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);

  it('AC4 #2378.fa4fa0a8 planted background_index_cleared clears index 3 on the background layer, leaving a hole at (0, 0), and the check fails', () => {
    const planted = imported(INDEXED, 'merge', 'background_index_cleared');
    expect(pixelAtFrame(planted, 0, 0)[3], 'the planted importer clears the background\'s index 3 at (0, 0)').toBe(0);
    namedIn(mergeProblems(planted).slice(0, 1), [/^frame 1's pixel \(0, 0\) is \d+,\d+,\d+,0\b/], 'the first failure of planted background_index_cleared');
    none(mergeProblems(imported(INDEXED, 'merge')), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
