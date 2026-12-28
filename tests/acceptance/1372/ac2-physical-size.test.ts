import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { LABEL_PT, RULE_AT_MM, RULE_MM, RULE_THICK_MM, SHEET, photoPixels, sheetDoc } from './fixtures.ts';
import { AC, REPO, TIMEOUT, attempt, docId, exportPage, fmt, none, pdfAt, plantedFails, presented, putEvidence, receiptOf, run, scenario, show, stripedPng, useShow } from './helpers.ts';
import { boundsOf, type PdfPage } from './pdf.ts';
import { readPng, rgbAt, type Png } from './png.ts';

const ID = AC[2];
const shows = useShow();
const DPIS = [150, 300] as const;
const BODY_FACE = join(REPO, 'crates', 'deep-text', 'fonts', 'InterVariable.ttf');
const RULE_TOLERANCE_MM = 0.1;
const LABEL_REGION_MM = [5, 43, 75, 66] as const;

function capHeightEm(font: Buffer): number {
  const tables = new Map<string, number>();
  for (let k = 0; k < font.readUInt16BE(4); k++) tables.set(font.toString('latin1', 12 + k * 16, 16 + k * 16), font.readUInt32BE(20 + k * 16));
  const head = tables.get('head'), os2 = tables.get('OS/2');
  if (head === undefined || os2 === undefined || font.readUInt16BE(os2) < 2) throw Error('the body face has no head table or no OS/2 cap height');
  return font.readInt16BE(os2 + 88) / font.readUInt16BE(head + 18);
}

const luminance = ([r, g, b]: [number, number, number]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const pxOf = (mm: number, dpi: number): number => Math.floor((mm * dpi) / 25.4);

function ruleInPng(p: Png, dpi: number): number {
  const ground = luminance(rgbAt(p, pxOf(60, dpi), pxOf(32, dpi)));
  const y = pxOf(RULE_AT_MM[1] + RULE_THICK_MM / 2, dpi);
  const ink = luminance(rgbAt(p, pxOf(RULE_AT_MM[0] + RULE_MM / 2, dpi), y));
  let covered = 0;
  for (let x = pxOf(RULE_AT_MM[0] - 10, dpi); x <= pxOf(RULE_AT_MM[0] + RULE_MM + 10, dpi); x++) covered += Math.min(1, Math.max(0, (ground - luminance(rgbAt(p, x, y))) / (ground - ink)));
  return (covered * 25.4) / dpi;
}

function labelInPng(p: Png, dpi: number): number {
  const [x0, y0, x1, y1] = LABEL_REGION_MM.map((v) => pxOf(v, dpi)) as [number, number, number, number];
  const ground = luminance(rgbAt(p, pxOf(60, dpi), pxOf(32, dpi)));
  let ink = ground;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const l = luminance(rgbAt(p, x, y)); if (Math.abs(ground - l) > Math.abs(ground - ink)) ink = l; }
  if (Math.abs(ground - ink) < 32) return 0;
  let rows = 0;
  for (let y = y0; y <= y1; y++) {
    let dark = 0;
    for (let x = x0; x <= x1; x++) dark = Math.max(dark, (ground - luminance(rgbAt(p, x, y))) / (ground - ink));
    rows += Math.min(1, Math.max(0, dark));
  }
  return (rows * 25.4) / dpi;
}

function inPdf(page: PdfPage, item: string, measure: 'width' | 'height'): number | null {
  const fills = page.paths.filter((p) => p.item === item && p.fill && !p.stroke);
  if (!fills.length) return null;
  const [x0, y0, x1, y1] = boundsOf(fills.flatMap((p) => p.subpaths.flatMap((s) => s.points)));
  return measure === 'width' ? x1 - x0 : y1 - y0;
}

function sizeFailures(plant?: string): string[] {
  const out: string[] = [];
  const evidence = shows.folder();
  const folder = shows.folder();
  const photo = putEvidence(evidence, stripedPng(...photoPixels(300), [200, 80, 40]));
  const capMm = capHeightEm(readFileSync(BODY_FACE)) * LABEL_PT * (25.4 / 72);
  const docs = DPIS.map((_, k) => docId(k + 1));
  const files = DPIS.map((dpi) => ({ pdf: join(folder, `sheet-${dpi}.pdf`), png: join(folder, `sheet-${dpi}.png`) }));
  const calls = DPIS.flatMap((dpi, k) => [show(docs[k]!, sheetDoc(dpi, photo)), exportPage(docs[k]!, files[k]!.pdf, 'pdf'), exportPage(docs[k]!, files[k]!.png, 'png')]);
  const r = run(shows.bin(), scenario(evidence, docs, calls), 'the A4 sheet at 150 and 300 dpi', plant);
  const label: Record<string, number[]> = { pdf: [], png: [] };
  DPIS.forEach((dpi, k) => {
    const at = `at ${dpi} dpi`;
    attempt(out, `the sheet ${at}`, () => presented(r[k * 3]!, `the sheet ${at}`));
    attempt(out, `the PDF ${at}`, () => {
      receiptOf(r[k * 3 + 1]!, `the PDF export ${at}`);
      const page = pdfAt(files[k]!.pdf, `the PDF ${at}`)[0];
      if (!page) { out.push(`the PDF ${at} has no page`); return; }
      const rule = inPdf(page, SHEET.rule, 'width');
      if (rule === null) out.push(`item ${SHEET.rule}: no filled path in the PDF ${at}`);
      else if (Math.abs(rule - RULE_MM) > RULE_TOLERANCE_MM) out.push(`item ${SHEET.rule}: measures ${fmt(rule)} mm in the PDF ${at}, not ${RULE_MM} mm within ${RULE_TOLERANCE_MM}`);
      const cap = inPdf(page, SHEET.label, 'height');
      if (cap === null) out.push(`item ${SHEET.label}: no filled outline in the PDF ${at}`);
      else {
        label['pdf']!.push(cap);
        if (Math.abs(cap - capMm) > 0.1) out.push(`item ${SHEET.label}: its 9 pt capitals stand ${fmt(cap)} mm in the PDF ${at}, not the body face's ${fmt(capMm)} mm within 0.1`);
      }
    });
    attempt(out, `the PNG ${at}`, () => {
      receiptOf(r[k * 3 + 2]!, `the PNG export ${at}`);
      if (!existsSync(files[k]!.png)) { out.push(`the PNG export ${at} wrote no file`); return; }
      const p = readPng(readFileSync(files[k]!.png));
      const perMm = p.phys && p.phys.unit === 1 ? p.phys.x / 1000 : dpi / 25.4;
      const rule = (ruleInPng(p, dpi) * dpi) / 25.4 / perMm;
      if (Math.abs(rule - RULE_MM) > RULE_TOLERANCE_MM) out.push(`item ${SHEET.rule}: measures ${fmt(rule)} mm in the PNG ${at} at its pHYs, not ${RULE_MM} mm within ${RULE_TOLERANCE_MM}`);
      const cap = (labelInPng(p, dpi) * dpi) / 25.4 / perMm;
      label['png']!.push(cap);
      const pixel = 25.4 / dpi;
      if (Math.abs(cap - capMm) > Math.max(0.1, pixel)) out.push(`item ${SHEET.label}: its 9 pt capitals stand ${fmt(cap)} mm in the PNG ${at} at its pHYs, not the body face's ${fmt(capMm)} mm within ${fmt(Math.max(0.1, pixel), 2)}`);
    });
  });
  for (const [format, heights] of Object.entries(label)) {
    if (heights.length === 2 && Math.abs(heights[0]! - heights[1]!) > (format === 'png' ? 25.4 / 150 : 0.1)) out.push(`item ${SHEET.label}: its capitals stand ${fmt(heights[0]!)} mm at 150 dpi and ${fmt(heights[1]!)} mm at 300 dpi in the ${format.toUpperCase()}`);
  }
  return out;
}

describe(`${ID} a 100 mm rule and 9 pt text measure the same in mm at 150 and 300 dpi`, () => {
  it(`${ID} the rule measures 100 mm within 0.1 and the 9 pt label's capitals the body face's cap height, in the PDF and in the PNG at its pHYs, at 150 and at 300 dpi`, () => {
    none(sizeFailures(), 'the rule and the label measure their real size at both dpi');
  }, TIMEOUT);

  it(`${ID} a planted writer that writes document px as print units fails, naming the item`, () => {
    plantedFails(sizeFailures('writer_in_px'), `item ${SHEET.rule}: measures`, 'writer_in_px');
  }, TIMEOUT);
});
