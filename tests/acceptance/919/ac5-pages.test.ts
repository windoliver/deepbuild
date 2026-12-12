import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BURST, DOC, FULL, TIMEOUT, burstDoc, cellsOf, framesOf, gridFailures, importSheet, imported, importedFrames, jsonOutput, none, picture, sameCells, sha256, sheetCall,
  sheetFiles, sheetReceipt, showRun, useShow, useTemp, type Sheet,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const MAX = 256;
const COLS = 3;
const PER_PAGE = 9;
const PAGES = 2;

function pagedSheet(): { sheet: Sheet; pages: string[] } {
  const out = join(temp(), 'burst.json');
  const [reply] = showRun(shows.bin(FULL), temp(), [[DOC.a, burstDoc()]], [sheetCall(DOC.a, out, BURST.frames, { item: 'burst', pivot: 'burst#emitter', max: MAX })], `the burst sheet at max ${MAX}`);
  const receipt = sheetReceipt(reply!, 'the paged sheet');
  expect([receipt.frames, receipt.cell, receipt.cols, receipt.pages.length], 'the receipt: 18 frames of 83 × 68 in 3 columns on 2 pages').toEqual([BURST.frames, BURST.cell, COLS, PAGES]);
  return { sheet: sheetFiles(out, PAGES, false, 'the paged sheet'), pages: receipt.pages };
}

describe(`${AC[5]} cells past max split onto pages that the import joins in order, and the same revision gives the same bytes`, () => {
  it(`${AC[5]} at max 256 the 83 × 68 cells run 3 a row and 3 rows a page: frames 0 to 8 on burst.png and 9 to 17 on burst-1.png, each named by its page, and the import reads both pages as one flipbook of the 18 cells in order`, async () => {
    const { sheet, pages } = pagedSheet();
    expect(pages, 'the receipt lists burst.png and burst-1.png by SHA-256').toEqual(sheet.pages.map((p) => sha256(p)));
    const frames = framesOf(sheet.json, 'burst.json');
    none(gridFailures(frames, BURST.cell, COLS, PER_PAGE), 'each frame\'s page and rect');
    const images = sheet.pages.map((p, i) => picture(p, `page ${i}`));
    expect(images.map((p) => [p.width, p.height]), 'each page is 3 cells by 3').toEqual([[COLS * BURST.cell[0], 3 * BURST.cell[1]], [COLS * BURST.cell[0], 3 * BURST.cell[1]]]);
    const outputs = imported(await importSheet(sheet.jsonBytes, sheet.pages), 'the two pages');
    none(sameCells(importedFrames(outputs, 'the import'), cellsOf(images, frames), 'the imported frames'), 'the flipbook against the cells of both pages, in order');
    expect(jsonOutput(outputs, 'clips', 'the import'), 'one clip of the 18 frames in order').toEqual({ burst: frames.map((f, frame) => ({ frame, ms: f.duration })) });
  }, TIMEOUT);

  it(`${AC[5]} exporting the same revision twice, in two runs, writes byte-identical pages and JSON`, () => {
    const first = pagedSheet();
    const second = pagedSheet();
    expect(second.sheet.pages.map((p) => sha256(p)), 'the pages').toEqual(first.sheet.pages.map((p) => sha256(p)));
    expect(sha256(second.sheet.jsonBytes), 'the JSON').toBe(sha256(first.sheet.jsonBytes));
  }, TIMEOUT);
});
