import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { photoPixels, sheetDoc } from './fixtures.ts';
import { AC, TIMEOUT, attempt, docId, exportPage, fmt, none, pdfAt, plantedFails, presented, putEvidence, receiptOf, run, scenario, show, stripedPng, useShow } from './helpers.ts';
import { readPng } from './png.ts';

const ID = AC[1];
const shows = useShow();
const DOC = docId(1);
const PNG_PX = [3508, 2480] as const;
const PX_PER_M = 11_811;
const MEDIA_PT = [841.89, 595.28] as const;

function sheetFailures(plant?: string): string[] {
  const out: string[] = [];
  const evidence = shows.folder();
  const folder = shows.folder();
  const photo = putEvidence(evidence, stripedPng(...photoPixels(300), [200, 80, 40]));
  const [png, pdf] = [join(folder, 'sheet.png'), join(folder, 'sheet.pdf')];
  const r = run(shows.bin(), scenario(evidence, [DOC], [show(DOC, sheetDoc(300, photo)), exportPage(DOC, png, 'png'), exportPage(DOC, pdf, 'pdf')]), 'the A4 landscape sheet at 300 dpi', plant);
  attempt(out, 'the sheet', () => presented(r[0]!, 'the A4 landscape sheet'));
  attempt(out, 'the PNG', () => {
    receiptOf(r[1]!, 'the PNG export');
    if (!existsSync(png)) { out.push('the PNG export wrote no file'); return; }
    const p = readPng(readFileSync(png));
    if (p.width !== PNG_PX[0] || p.height !== PNG_PX[1]) out.push(`the PNG is ${p.width} × ${p.height} px, not ${PNG_PX[0]} × ${PNG_PX[1]}`);
    if (!p.phys) out.push('the PNG has no pHYs chunk');
    else if (p.phys.unit !== 1 || p.phys.x !== PX_PER_M || p.phys.y !== PX_PER_M) out.push(`the PNG's pHYs is ${p.phys.x} × ${p.phys.y} per ${p.phys.unit === 1 ? 'metre' : 'unknown unit'}, not 11,811 px/m`);
  });
  attempt(out, 'the PDF', () => {
    receiptOf(r[2]!, 'the PDF export');
    const pages = pdfAt(pdf, 'the PDF export');
    if (pages.length !== 1) out.push(`the PDF has ${pages.length} pages, not 1`);
    const box = pages[0]?.mediaBox;
    if (!box) return;
    const [w, h] = [box[2] - box[0], box[3] - box[1]];
    if (Math.abs(w - MEDIA_PT[0]) > 0.01 || Math.abs(h - MEDIA_PT[1]) > 0.01) out.push(`the PDF's MediaBox is ${fmt(w, 3)} × ${fmt(h, 3)} pt, not ${MEDIA_PT[0]} × ${MEDIA_PT[1]} within 0.01`);
  });
  return out;
}

describe(`${ID} an A4 landscape page at 300 dpi has its real size in the PNG and the PDF`, () => {
  it(`${ID} the PNG is 3508 × 2480 px with pHYs 11,811 px/m and the PDF's MediaBox is 841.89 × 595.28 pt within 0.01`, () => {
    none(sheetFailures(), 'the A4 landscape sheet at 300 dpi measures its real size');
  }, TIMEOUT);

  it(`${ID} a writer whose MediaBox leaves out the margins, and one that writes no pHYs, each fail naming what is wrong`, () => {
    plantedFails(sheetFailures('mediabox_inside_margin'), 'MediaBox', 'mediabox_inside_margin');
    plantedFails(sheetFailures('png_without_phys'), 'pHYs', 'png_without_phys');
  }, TIMEOUT);
});
