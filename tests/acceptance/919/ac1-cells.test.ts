import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BURST, DOC, FULL, TIMEOUT, burstDoc, cellOf, cellsOf, durationFailures, failsNaming, framesOf, gridFailures, metaOf, none, picture, pivotOf, placementFailures,
  sha256, sheetCall, sheetFiles, sheetReceipt, showRun, sizeFailures, sparksAt, useShow, useTemp,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();

function burstSheet(planted?: string): { reply: Record<string, unknown>; out: string } {
  const out = join(temp(), 'burst.json');
  const [reply] = showRun(shows.bin(FULL), temp(), [[DOC.a, burstDoc()]], [sheetCall(DOC.a, out, BURST.frames, { item: 'burst', pivot: 'burst#emitter' })], 'the burst sheet', planted);
  return { reply: reply!, out };
}

describe(`${AC[1]} the 0.6 s burst at 30 fps: 18 frames in one cell, the union of its bounds plus 1 px, durations that keep each flick, one pivot`, () => {
  it(`${AC[1]} 18 frames of one 83 × 68 cell (the 81 × 66 union plus 1 px a side) in one row, 33 or 34 ms each summing to 600 within 0.5 ms of every flick, and the emitter at pivot (49, 49) of every cell`, () => {
    const { reply, out } = burstSheet();
    const receipt = sheetReceipt(reply as never, 'the burst sheet');
    const sheet = sheetFiles(out, 1, false, 'the burst sheet');
    expect([receipt.frames, receipt.cell, receipt.cols], 'the receipt: 18 frames of 83 × 68 in 18 columns').toEqual([BURST.frames, BURST.cell, BURST.frames]);
    expect([receipt.json, receipt.pages, receipt.light], 'the receipt lists the JSON and the one page by SHA-256, and no light sheet').toEqual([sha256(sheet.jsonBytes), [sha256(sheet.pages[0]!)], []]);
    const frames = framesOf(sheet.json, 'burst.json');
    const meta = metaOf(sheet.json, 'burst.json');
    expect(frames.length, 'burst.json lists 18 frames').toBe(BURST.frames);
    expect(cellOf(meta, 'burst.json'), 'meta.cell is 83 × 68').toEqual(BURST.cell);
    expect([meta['columns'], meta['frame_rate'], meta['loop']], 'meta: 18 columns, 30/1, no loop').toEqual([BURST.frames, [30, 1], false]);
    none(sizeFailures(frames), 'every frame\'s rect is one size');
    none(gridFailures(frames, BURST.cell, BURST.frames, BURST.frames), 'cells left to right on page 0');
    none(durationFailures(frames, 600), 'the durations');
    const pivot = pivotOf(meta, 'burst.json');
    expect(pivot, 'meta.pivot is the emitter (80, 80) less the cell\'s top left (31, 31)').toEqual(BURST.pivot);
    const page = picture(sheet.pages[0]!, 'burst.png');
    expect([page.width, page.height], 'burst.png is 18 cells wide and one high').toEqual([BURST.cell[0] * BURST.frames, BURST.cell[1]]);
    const origin: [number, number] = [BURST.emitter[0] - pivot[0], BURST.emitter[1] - pivot[1]];
    none(placementFailures(cellsOf([page], frames), origin, sparksAt), 'each cell holds the sparks where they are at its time, placed by the one pivot');
  }, TIMEOUT);

  it(`${AC[1]} a planted exporter that crops each frame to its own bounds gives cells of different sizes and fails, naming frame 1`, () => {
    const { reply, out } = burstSheet('sheet_crops_each_frame');
    expect(reply['outcome'], 'the planted exporter writes its sheet').toBe('exported');
    const frames = framesOf(JSON.parse(readFileSync(out, 'utf8')), 'the planted burst.json');
    const failures = sizeFailures(frames);
    failsNaming(failures, /^frame 1's rect/, 'the planted cropping exporter');
    expect(failures[0], 'the first failure names frame 1, the first whose rect differs from frame 0\'s').toMatch(/^frame 1's rect/);
  }, TIMEOUT);
});
