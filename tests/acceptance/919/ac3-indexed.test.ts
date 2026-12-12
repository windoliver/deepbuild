import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gridHolds } from '../../../packages/jobs/asset-tools/check/pixel.mjs';
import {
  AC, CORE, DOC, FULL, INDEXED, INDEXED_PALETTE, TIMEOUT, cellsOf, framesOf, glowAt, indexedDoc, none, picture, rgbOf, rgbaAt, sheetCall, sheetFiles,
  sheetReceipt, showRun, useShow, useTemp, type Box, type Image, type JsonValue, type Sheet,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const PALETTE = Object.values(INDEXED_PALETTE);
const inside = ([bx, by, bw, bh]: Box, x: number, y: number): boolean => x >= bx && x < bx + bw && y >= by && y < by + bh;
const toTarget = (x: number, y: number): [number, number] => [INDEXED.origin[0] + x, INDEXED.origin[1] + y];

function indexedSheet(light: JsonValue, mode: 'bake' | 'separate'): { sheet: Sheet; cells: Image[]; light: Image[] } {
  const evidence = temp();
  const out = join(temp(), 'fx.json');
  const [reply] = showRun(shows.bin(FULL), evidence, [[DOC.a, indexedDoc(evidence, light)]], [sheetCall(DOC.a, out, INDEXED.frames, { item: 'fx', light: mode })], `the indexed sheet (light ${JSON.stringify(light)}, ${mode})`);
  const receipt = sheetReceipt(reply!, 'the indexed sheet');
  expect([receipt.frames, receipt.cell, receipt.light.length], 'the receipt: 6 frames of 24 × 14 target px at scale 1, a light page only with separate').toEqual([INDEXED.frames, INDEXED.cell, mode === 'separate' ? 1 : 0]);
  const sheet = sheetFiles(out, 1, mode === 'separate', 'the indexed sheet');
  const frames = framesOf(sheet.json, 'fx.json');
  return { sheet, cells: cellsOf([picture(sheet.pages[0]!, 'fx.png')], frames), light: mode === 'separate' ? cellsOf([picture(sheet.light[0]!, 'fx-light.png')], frames) : [] };
}

function offPalette(cells: Image[]): string[] {
  const keys = new Set(PALETTE);
  const out: string[] = [];
  cells.forEach((c, k) => {
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const [r, g, b, a] = rgbaAt(c, x, y);
      const hex = `#${[r, g, b].map((v) => v!.toString(16).padStart(2, '0')).join('')}`;
      if (a !== 0 && a !== 255) { out.push(`frame ${k} pixel (${x}, ${y}) has alpha ${a}`); return; }
      if (a === 255 && !keys.has(hex)) { out.push(`frame ${k} pixel (${x}, ${y}) is ${hex}, no palette color`); return; }
    }
  });
  return out;
}

const gridOf = (page: Buffer): string[] => gridHolds([{ name: 'fx.png', bytes: page, frame: 1 }], PALETTE, [...INDEXED.cell]);

describe(`${AC[3]} an indexed look's sheet: palette pixels by nearest, its light baked or on a sheet of its own`, () => {
  it(`${AC[3]} with the look's light target off, every pixel of every cell is a palette color at alpha 0 or 255, and pixel.grid passes on the sheet`, () => {
    const { sheet, cells } = indexedSheet('none', 'bake');
    none(offPalette(cells), 'every cell pixel a palette color or clear');
    none(gridOf(sheet.pages[0]!), 'pixel.grid on fx.png');
  }, TIMEOUT);

  it(`${AC[3]} with light: separate, the color sheet passes pixel.grid and the light sheet holds the light target's (200, 100, 0) at exactly the glow's pixels of each cell and nothing elsewhere`, () => {
    const { sheet, light } = indexedSheet({ max: 255 }, 'separate');
    none(gridOf(sheet.pages[0]!), 'pixel.grid on the color sheet fx.png');
    const failures: string[] = [];
    light.forEach((c, k) => {
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        const want = inside(glowAt(k), ...toTarget(x, y)) ? INDEXED.hot : [0, 0, 0];
        const got = rgbaAt(c, x, y).slice(0, 3);
        if (got.some((v, i) => v !== want[i])) { failures.push(`frame ${k} light pixel (${x}, ${y}) is (${got.join(', ')}), the light target's (${want.join(', ')})`); return; }
      }
    });
    none(failures, 'the light sheet against the light target');
  }, TIMEOUT);

  it(`${AC[3]} with light: bake, the glow's (200, 100, 0) over a clear pixel becomes (255, 128, 0) at alpha 200, and over a colored one the saturated sum at alpha 255`, () => {
    const { cells } = indexedSheet({ max: 255 }, 'bake');
    const core = rgbOf(INDEXED_PALETTE['p3']!);
    const failures: string[] = [];
    cells.forEach((c, k) => {
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        const [tx, ty] = toTarget(x, y);
        if (!inside(glowAt(k), tx, ty)) continue;
        const want = inside(CORE, tx, ty) ? [...core.map((v, i) => Math.min(255, v + INDEXED.hot[i]!)), 255] : [255, 128, 0, 200];
        const got = rgbaAt(c, x, y);
        if (got.some((v, i) => v !== want[i])) failures.push(`frame ${k} pixel (${x}, ${y}) is (${got.join(', ')}), not (${want.join(', ')})`);
      }
    });
    none(failures, 'the baked light');
  }, TIMEOUT);
});
