import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readPng, type Image } from '../1374/helpers.ts';
import { CLASSES, COVER, CRS, GROUND, LOOK2D, ROLE_HEX, UNIT, U_PER_DEGREE, cellCenter, coverFigure, importCover, roleOf, toPage, without } from './fixtures.ts';
import { decodeGrid } from './grid.ts';
import { AC, TIMEOUT, codeOff, hexRgb, none, plantedFails, putAsset, removeTemps, render, sha256, temp, type JsonObject, type Planted, type Rgb } from './helpers.ts';

afterAll(removeTemps);

const ZOOMS = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16];
const PALETTE: Rgb[] = [GROUND, ...['c1', 'c2', 'c3', 'c4'].map((r) => hexRgb(ROLE_HEX[r]!))];
const pixel = (im: Image, x: number, y: number): Rgb => { const o = (y * im.width + x) * 4; return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!]; };
const masked = (col: number, row: number): boolean => col === COVER.mask[0] && row === COVER.mask[1];

function rasters(doc: JsonObject, bytes: Buffer, zooms: number[], antialias: boolean, planted?: Planted): Image[] {
  const store = temp('store');
  putAsset(store, bytes);
  const outs = zooms.map((zoom) => join(temp('png'), `cover-${zoom}.png`));
  render('raster', zooms.map((zoom, i) => ({ out: outs[i]!, doc, look: LOOK2D, t: 0, view: { zoom }, antialias, store })), planted);
  return outs.map((out) => readPng(out));
}

function assetFailures(bytes: Buffer): string[] {
  const grid = decodeGrid(bytes);
  const failures: string[] = [];
  if (grid.width !== COVER.width || grid.height !== COVER.height) failures.push(`the grid is ${grid.width} × ${grid.height}, want ${COVER.width} × ${COVER.height}`);
  if (grid.dtype !== 'u8') failures.push(`the grid's dtype is ${grid.dtype}, want the file's u8`);
  if (Math.abs(grid.origin[0] - COVER.west) > 1e-12 || Math.abs(grid.origin[1] - COVER.north) > 1e-12) failures.push(`the grid's origin is (${grid.origin.join(', ')}), want (${COVER.west}, ${COVER.north})`);
  if (grid.cell.some((c) => Math.abs(c - COVER.step) > 1e-12)) failures.push(`the grid's cell is ${grid.cell.join(' × ')}, want ${COVER.step} × ${COVER.step}`);
  if (grid.crs !== CRS || grid.unit !== UNIT) failures.push(`the grid names projection ${JSON.stringify(grid.crs)} and unit ${JSON.stringify(grid.unit)}, want ${CRS} and ${UNIT}`);
  if (failures.length) return failures;
  CLASSES.forEach((cells, row) => cells.forEach((value, col) => {
    const k = row * COVER.width + col;
    if (grid.masked[k] !== masked(col, row)) failures.push(`cell (${col}, ${row}) is ${grid.masked[k] ? '' : 'not '}masked`);
    if (value !== null && grid.values[k] !== value) failures.push(`cell (${col}, ${row}) holds ${grid.values[k]}, the file ${value}`);
  }));
  return failures;
}

function footprintFailures(images: Image[]): string[] {
  const [west, north] = toPage([COVER.west, COVER.north]);
  const [east, south] = toPage([COVER.west + COVER.width * COVER.step, COVER.north - COVER.height * COVER.step]);
  return images.flatMap((im, i) => {
    const zoom = ZOOMS[i]!;
    const xs = [Math.max(0, Math.floor(west * zoom) - 2), Math.min(im.width, Math.ceil(east * zoom) + 2)];
    const ys = [Math.max(0, Math.floor(north * zoom) - 2), Math.min(im.height, Math.ceil(south * zoom) + 2)];
    let off = 0;
    let first = '';
    for (let y = ys[0]!; y < ys[1]!; y++) for (let x = xs[0]!; x < xs[1]!; x++) {
      const c = pixel(im, x, y);
      if (PALETTE.every((p) => codeOff(c, p) > 1)) { off++; if (!first) first = `(${x}, ${y}) is (${c.join(', ')})`; }
    }
    return off ? [`at zoom ${zoom}, ${off} pixels of the grid's footprint hold a color outside the palette; first ${first}`] : [];
  });
}

describe(`${AC[1]} an asymmetric 3 × 4 land-cover grid with one masked cell`, () => {
  it(`${AC[1]} the asset holds the file cell for cell with one mask bit, each cell center reads its palette color within 1 code value, and the masked cell's pixels equal the frame without the grid`, () => {
    const bytes = importCover();
    none(assetFailures(bytes), 'the geo.grid@1 asset against the GeoTIFF');
    const doc = coverFigure(sha256(bytes));
    const zoom = 4;
    const [drawn] = rasters(doc, bytes, [zoom], true);
    const [bare] = rasters(without(doc, 'cover'), bytes, [zoom], true);
    const failures: string[] = [];
    CLASSES.forEach((cells, row) => cells.forEach((value, col) => {
      if (value === null) return;
      const [x, y] = toPage(cellCenter(col, row)).map((u) => Math.floor(u * zoom)) as [number, number];
      const got = pixel(drawn!, x, y);
      const want = hexRgb(ROLE_HEX[roleOf(value)]!);
      if (codeOff(got, want) > 1) failures.push(`cell (${col}, ${row})'s center (${x}, ${y}) reads (${got.join(', ')}), its ${roleOf(value)} is (${want.join(', ')})`);
    }));
    const [west, north] = toPage([COVER.west + COVER.mask[0] * COVER.step, COVER.north - COVER.mask[1] * COVER.step]);
    let judged = 0;
    let differ = 0;
    const side = COVER.step * U_PER_DEGREE;
    for (let y = Math.round(north * zoom); y < Math.round((north + side) * zoom); y++) for (let x = Math.round(west * zoom); x < Math.round((west + side) * zoom); x++) {
      judged++;
      if (codeOff(pixel(drawn!, x, y), pixel(bare!, x, y)) > 0) differ++;
    }
    expect(judged, 'the masked cell covers 80 × 80 pixels at zoom 4').toBe(6400);
    if (differ) failures.push(`${differ} of the masked cell's ${judged} pixels differ from the frame without the grid`);
    none(failures, 'the drawn grid at zoom 4');
  }, TIMEOUT);

  it(`${AC[1]} with antialiasing off no pixel at 8 zoom buckets holds a color outside the palette, and a planted grid that samples bilinearly fails, naming the count`, () => {
    const bytes = importCover();
    const doc = coverFigure(sha256(bytes));
    none(footprintFailures(rasters(doc, bytes, ZOOMS, false)), 'the grid at 8 zoom buckets');
    plantedFails(footprintFailures(rasters(doc, bytes, ZOOMS, false, 'bilinear_grid')), 'pixels of the grid\'s footprint hold a color outside the palette', 'bilinear_grid');
  }, TIMEOUT);
});
