import { describe, it } from 'vitest';
import { AC, GRID, clean, drawFailures, useBins, useDir, type Mode } from './helpers.ts';

const bin = useBins('deep-gpu');
const dir = useDir();
const MARGINS = { left: 7, top: 6, right: 7, bottom: 6 };
const MODES: Mode[] = ['tile', 'tile_fit', 'stretch'];

describe('Axis stretch modes', () => {
  it(`${AC[2]} axis_h tile, tile_fit and stretch each fill the top and bottom edges and the centre along x as named`, () => {
    clean(drawFailures(bin('deep-gpu'), dir(), MODES.map((m) => ({ name: `axis_h ${m}`, patch: { texture: GRID, margins: MARGINS, axisH: m } })), 'axis_h'), 'axis_h');
  });

  it(`${AC[2]} axis_v tile, tile_fit and stretch each fill the left and right edges and the centre along y as named`, () => {
    clean(drawFailures(bin('deep-gpu'), dir(), MODES.map((m) => ({ name: `axis_v ${m}`, patch: { texture: GRID, margins: MARGINS, axisV: m } })), 'axis_v'), 'axis_v');
  });

  it(`${AC[2]} axis_h tile with axis_v tile_fit fills each axis by its own mode`, () => {
    clean(drawFailures(bin('deep-gpu'), dir(), [{ name: 'axis_h tile, axis_v tile_fit', patch: { texture: GRID, margins: MARGINS, axisH: 'tile', axisV: 'tile_fit' } }], 'both axes'), 'both axes');
  });
});
