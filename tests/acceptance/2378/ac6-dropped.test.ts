import { describe, expect, it } from 'vitest';
import { DROPPED_LAYER, DROPPING, TAG, WIDE, mergeExpected } from './fixtures.ts';
import { TIMEOUT, frameImage, imported, jsonOutput, namedIn, none, pixelProblems, runImport, shown, type Json } from './helpers.ts';

const WANT = [
  { what: 'tile_layer', where: new RegExp(`\\b${DROPPED_LAYER.tile}\\b`), about: `the tile layer ${DROPPED_LAYER.tile}` },
  { what: 'user_data', where: new RegExp(`\\b${DROPPED_LAYER.userData}\\b`), about: `the user data on the layer ${DROPPED_LAYER.userData}` },
  { what: 'color_profile', where: /\S/, about: 'the embedded color profile, which isn\'t sRGB' },
];

function droppedProblems(dropped: Json | string): string[] {
  if (typeof dropped === 'string') return [dropped];
  if (!Array.isArray(dropped)) return [`dropped is ${shown(dropped)}, not a list of {what, where}`];
  const out: string[] = [];
  for (const w of WANT) {
    if (!dropped.some((d: Json) => d?.['what'] === w.what && typeof d?.['where'] === 'string' && w.where.test(d['where']))) out.push(`dropped names no ${w.what} for ${w.about}; it lists ${shown(dropped)}`);
  }
  if (dropped.length !== WANT.length) out.push(`dropped lists ${dropped.length} entries, where the file holds ${WANT.length} things the import doesn't read: ${shown(dropped)}`);
  return out;
}

describe('AC6 #2378.34d26dfa what the import doesn\'t read is named, and a pixel ratio other than 1:1 is refused', () => {
  it('AC6 #2378.34d26dfa a file holding the tile layer ground, user data on the layer art and an embedded profile that isn\'t sRGB imports its image layers and returns dropped with three entries naming each', () => {
    const ran = imported(DROPPING, 'merge');
    none(pixelProblems(frameImage(ran, TAG, 0), mergeExpected(DROPPING, 0), DROPPING.width, DROPPING.height, 'frame 1'), 'frame 1 is the image layers sky and art merged');
    none(droppedProblems(jsonOutput(ran, 'dropped')), 'dropped names the tile layer, the user data and the profile');
  }, TIMEOUT);

  it('AC6 #2378.34d26dfa a file whose pixels are 2:1 is refused with sprite.pixel_ratio, naming the ratio, and writes nothing', () => {
    expect(WIDE.ratio, 'the fixture: the header\'s pixel width 2 and height 1').toEqual([2, 1]);
    const ran = runImport(WIDE, 'merge');
    expect(ran.refused ?? `not refused; it wrote ${Object.keys(ran.outputs).join(', ')}`, 'refused with sprite.pixel_ratio naming 2:1').toMatch(/^sprite\.pixel_ratio\b(?=.*\b2\s*[:×x/]\s*1\b)/s);
    expect(Object.keys(ran.outputs), 'the refused import writes nothing').toEqual([]);
  }, TIMEOUT);

  it('AC6 #2378.34d26dfa planted drops_tile_layer_silently skips the tile layer and returns an empty dropped list, and the check fails naming the layer ground', () => {
    const planted = jsonOutput(imported(DROPPING, 'merge', 'drops_tile_layer_silently'), 'dropped');
    expect(planted, 'the planted importer returns an empty dropped list').toEqual([]);
    namedIn(droppedProblems(planted), [/^dropped names no tile_layer\b/, /\bground\b/], 'the dropped check on planted drops_tile_layer_silently');
    none(droppedProblems(jsonOutput(imported(DROPPING, 'merge'), 'dropped')), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
