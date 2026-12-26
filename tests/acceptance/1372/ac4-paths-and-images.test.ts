import { join } from 'node:path';
import { describe, it } from 'vitest';
import { HALO_STROKE_MM, SHEET, SHEET_ITEMS, SHEET_LABELS, SHEET_MARKS, photoPixels, sheetDoc } from './fixtures.ts';
import { AC, TIMEOUT, attempt, docId, exportPage, fmt, none, pdfAt, plantedFails, presented, putEvidence, receiptOf, run, scenario, show, stripedPng, svgAt, useShow } from './helpers.ts';
import type { P2, Subpath } from './pdf.ts';

const ID = AC[4];
const shows = useShow();
const DOC = docId(1);

interface Drawn { item: string | null; subpaths: Subpath[]; fill: boolean; stroke: boolean; width: number; round: boolean; order: number }
interface Read { paths: Drawn[]; images: (string | null)[]; texts: (string | null)[] }

const pointsOf = (paths: Drawn[]): P2[] => paths.flatMap((p) => p.subpaths.flatMap((s) => s.points));

function haloFailures(read: Read, label: string, format: string): string[] {
  const fills = read.paths.filter((p) => p.item === label && p.fill && !p.stroke);
  const halos = read.paths.filter((p) => p.item === label && p.stroke && !p.fill);
  if (!fills.length || !halos.length) return [`item ${label}: the ${format} has ${fills.length} filled outlines and ${halos.length} stroked halos`];
  const out: string[] = [];
  const [a, b] = [pointsOf(fills), pointsOf(halos)];
  if (a.length !== b.length || a.some((p, k) => Math.hypot(p[0] - b[k]![0], p[1] - b[k]![1]) > 0.01)) out.push(`item ${label}: its halo in the ${format} is not the same path as its outline`);
  const widths = halos.filter((h) => Math.abs(h.width - HALO_STROKE_MM) > 0.01);
  if (widths.length) out.push(`item ${label}: its halo in the ${format} is stroked ${fmt(widths[0]!.width)} mm wide, not twice 0.5 pt (${fmt(HALO_STROKE_MM)} mm)`);
  if (halos.some((h) => !h.round)) out.push(`item ${label}: its halo in the ${format} does not have round joins`);
  if (Math.max(...halos.map((h) => h.order)) > Math.min(...fills.map((f) => f.order))) out.push(`item ${label}: its halo in the ${format} is drawn over its outline, not beneath`);
  return out;
}

function objectFailures(read: Read, listed: string[], format: string): string[] {
  const out: string[] = [];
  for (const id of [...SHEET_LABELS, ...SHEET_MARKS]) if (!read.paths.some((p) => p.item === id)) out.push(`item ${id}: no path object in the ${format}`);
  for (const t of read.texts) out.push(`item ${t ?? '(none)'}: written as live text in the ${format}, not outlines`);
  const inFile = read.images.map((i) => i ?? '(no item)').sort();
  const inReceipt = [...listed].sort();
  for (const i of new Set([...inFile, ...inReceipt])) {
    const [f, r] = [inFile.filter((x) => x === i).length, inReceipt.filter((x) => x === i).length];
    if (f !== r) out.push(`item ${i}: ${f} image objects in the ${format}, ${r} in the receipt's list`);
  }
  return out;
}

function pageFailures(plant?: string): string[] {
  const out: string[] = [];
  const evidence = shows.folder();
  const folder = shows.folder();
  const photo = putEvidence(evidence, stripedPng(...photoPixels(300), [200, 80, 40]));
  const [pdf, svg] = [join(folder, 'sheet.pdf'), join(folder, 'sheet.svg')];
  const r = run(shows.bin(), scenario(evidence, [DOC], [show(DOC, sheetDoc(300, photo)), exportPage(DOC, pdf, 'pdf'), exportPage(DOC, svg, 'svg')]), 'the A4 sheet as vectors', plant);
  attempt(out, 'the sheet', () => presented(r[0]!, 'the A4 sheet'));
  attempt(out, 'the PDF', () => {
    const listed = receiptOf(r[1]!, 'the PDF export').pages[0]?.images.map((i) => i.item) ?? [];
    const page = pdfAt(pdf, 'the PDF export')[0];
    if (!page) { out.push('the PDF has no page'); return; }
    const read: Read = { paths: page.paths.map((p) => ({ ...p, round: p.join === 1 })), images: page.images.map((i) => i.item), texts: page.texts.map((t) => t.item) };
    out.push(...objectFailures(read, listed, 'PDF'), ...SHEET_LABELS.flatMap((l) => haloFailures(read, l, 'PDF')));
  });
  attempt(out, 'the SVG', () => {
    const listed = receiptOf(r[2]!, 'the SVG export').pages[0]?.images.map((i) => i.item) ?? [];
    const page = svgAt(svg, SHEET_ITEMS, 'the SVG export');
    const read: Read = { paths: page.paths.map((p) => ({ ...p, fill: p.fill !== null, stroke: p.stroke !== null, round: p.join === 'round' })), images: page.images.map((i) => i.item), texts: page.texts.map((t) => t.item) };
    out.push(...objectFailures(read, listed, 'SVG'), ...SHEET_LABELS.flatMap((l) => haloFailures(read, l, 'SVG')));
  });
  return out;
}

describe(`${ID} every label and mark is a path object, and the image objects are the receipt's list`, () => {
  it(`${ID} in the PDF and the SVG every label and mark of the sheet has path objects, labels are outlines with their halo as the same path stroked at twice its width with round joins beneath, and the image objects equal the receipt's list`, () => {
    none(pageFailures(), 'the sheet exports as path objects and listed images');
  }, TIMEOUT);

  it(`${ID} a planted export that flattens the page into one image fails naming an item, and one whose receipt leaves an image out fails naming it`, () => {
    plantedFails(pageFailures('flattens_page'), `item ${SHEET.title}: no path object`, 'flattens_page');
    plantedFails(pageFailures('receipt_omits_image'), `item ${SHEET.photo}: 1 image objects`, 'receipt_omits_image');
  }, TIMEOUT);
});
