import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COLLISION, book, passingThrough, spread } from './cards.ts';
import {
  DIELINE_DEFAULTS, DPI, SHEET_MM, dieline, docId, filesUnder, popupDocument, presented, receiptOf, refusedExport, run, scenario, sha256, show, useShow, type JsonObject, type Receipt,
} from './helpers.ts';

const AC10 = 'AC10 #829.d0f7a980';
const bins = useShow();
const DOC = docId(1);
const POINTS_PER_MM = 72 / 25.4;

function inItsOwnFolder(folder: string, name: string, file: string): string {
  mkdirSync(join(folder, name));
  return join(folder, name, file);
}

interface Written { pdf: Buffer; svg: Record<string, string>; receipts: Receipt[] }
function exportedTwice(): Written {
  const evidence = bins.folder();
  const folder = bins.folder();
  const outs = [['one', 'book.pdf'], ['two', 'book.pdf'], ['three', 'book'], ['four', 'book']].map(([name, file]) => inItsOwnFolder(folder, name!, file!));
  const drawn = popupDocument('A three-spread pop-up book', book(), evidence);
  const [shownReply, ...exports] = run(bins.debug(), scenario(evidence, [DOC], [
    show(DOC, drawn.document), dieline(DOC, outs[0]!), dieline(DOC, outs[1]!), dieline(DOC, outs[2]!, { format: 'svg' }), dieline(DOC, outs[3]!, { format: 'svg' }),
  ]), 'the book exported twice in each format');
  presented(shownReply!, 'the three-spread book');
  const receipts = exports.map((reply, k) => receiptOf(reply, `export ${k + 1} of the book`));
  for (const out of outs.slice(0, 2)) expect(existsSync(out) && statSync(out).isFile(), 'with the default format, pdf, out is one file').toBe(true);
  const [first, second] = [readFileSync(outs[0]!), readFileSync(outs[1]!)];
  expect(first.equals(second), `two exports of one revision give the same PDF bytes (${sha256(first)} and ${sha256(second)})`).toBe(true);
  const hashes = (out: string): Record<string, string> => Object.fromEntries(filesUnder(out).map((name) => [name, sha256(readFileSync(join(out, name)))]));
  expect(Object.keys(hashes(outs[2]!)).length, 'with format svg, out is a folder of files').toBeGreaterThanOrEqual(2);
  expect(hashes(outs[3]!), 'two exports of one revision give the same SVG files, byte for byte').toEqual(hashes(outs[2]!));
  for (const out of outs) expect(filesUnder(dirname(out)).filter((name) => !join(dirname(out), name).startsWith(out)), 'an export leaves nothing beside its delivery').toEqual([]);
  return { pdf: first, svg: hashes(outs[2]!), receipts };
}

describe(`${AC10} an export is whole or absent, and the same revision gives the same bytes`, () => {
  it(`${AC10} exporting the same revision twice gives byte-identical files, in one process and in another, as PDF by default and as SVG`, () => {
    const first = exportedTwice();
    expect(first.pdf.subarray(0, 5).toString('latin1'), 'the default format writes a PDF').toBe('%PDF-');
    const sheet = SHEET_MM[DIELINE_DEFAULTS.sheet]!;
    const text = first.pdf.toString('latin1');
    const pages = text.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
    expect(pages, 'the PDF has one page per sheet of the receipt and a last page for the order').toBe(first.receipts[0]!.sheets.length + 1);
    const boxes = [...text.matchAll(/\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/g)].map((m) => [Number(m[3]) - Number(m[1]), Number(m[4]) - Number(m[2])]);
    expect(boxes.length, 'the PDF states its page size').toBeGreaterThan(0);
    for (const [wide, high] of boxes) expect([Math.abs(wide! - sheet[0] * POINTS_PER_MM) <= 0.01, Math.abs(high! - sheet[1] * POINTS_PER_MM) <= 0.01], `a page is ${wide} × ${high} pt, and an a4 sheet at 1:1 is ${(sheet[0] * POINTS_PER_MM).toFixed(2)} × ${(sheet[1] * POINTS_PER_MM).toFixed(2)} pt`).toEqual([true, true]);
    const laid = (r: Receipt): JsonObject => ({ sheets: r.raw['sheets']!, order: r.raw['order']!, art: r.raw['art']! });
    for (const receipt of first.receipts.slice(1)) expect(laid(receipt), 'every export of the revision, PDF or SVG, lays the same pieces on the same sheets in the same order').toEqual(laid(first.receipts[0]!));

    const later = exportedTwice();
    expect(sha256(later.pdf), 'another process, with another evidence store, writes the same PDF bytes').toBe(sha256(first.pdf));
    expect(later.svg, 'another process, with another evidence store, writes the same SVG files').toEqual(first.svg);
  });

  it(`${AC10} an export that stops at its last card leaves no file, as PDF and as SVG`, () => {
    const evidence = bins.folder();
    const whole = popupDocument('A three-spread pop-up book', book(), evidence);
    const last = whole.cards[whole.cards.length - 1]!.id;
    const low = popupDocument('The book whose last card has art at half the dpi', book(), evidence, (card) => (card.id === last ? DPI / 2 : DPI));
    const [WHOLE, LOW] = [docId(1), docId(2)];
    const folder = bins.folder();
    const outs = [['whole', 'book.pdf'], ['low-pdf', 'book.pdf'], ['low-svg', 'book']].map(([name, file]) => inItsOwnFolder(folder, name!, file!));
    const [shownWhole, exported, shownLow, stoppedPdf, stoppedSvg] = run(bins.debug(), scenario(evidence, [WHOLE, LOW], [
      show(WHOLE, whole.document), dieline(WHOLE, outs[0]!), show(LOW, low.document), dieline(LOW, outs[1]!), dieline(LOW, outs[2]!, { format: 'svg' }),
    ]), 'the book and its twin with low art');
    presented(shownWhole!, 'the three-spread book');
    receiptOf(exported!, 'the book\'s export');
    expect(existsSync(outs[0]!), 'the whole book\'s export leaves its file').toBe(true);
    presented(shownLow!, 'the book whose last card has low art');
    refusedExport(stoppedPdf!, `the PDF export that stops at ${last}`);
    refusedExport(stoppedSvg!, `the SVG export that stops at ${last}`);
    for (const out of outs.slice(1)) {
      expect(existsSync(out), 'a stopped export leaves nothing at out').toBe(false);
      expect(filesUnder(dirname(out)), 'a stopped export leaves no file at a temporary name beside out').toEqual([]);
    }
  });
});

describe('It can never: export a spread whose fold check hasn\'t passed', () => {
  it('a spread whose two cards pass through each other is refused by the dieline export, which leaves no file, and exports once one card is moved', () => {
    const evidence = bins.folder();
    const colliding = popupDocument('Two cards that pass through each other', [spread('book', (left, right) => passingThrough(left, right))], evidence);
    const moved = popupDocument('The same two cards, one moved', [spread('book', (left, right) => passingThrough(left, right, COLLISION.moved))], evidence);
    const [COLLIDING, MOVED] = [docId(1), docId(2)];
    const folder = bins.folder();
    const outs = ['moved', 'colliding'].map((name) => inItsOwnFolder(folder, name, 'book.pdf'));
    const [shownMoved, exported, shownColliding, refused] = run(bins.debug(), scenario(evidence, [COLLIDING, MOVED], [
      show(MOVED, moved.document), dieline(MOVED, outs[0]!), show(COLLIDING, colliding.document), dieline(COLLIDING, outs[1]!),
    ]), 'the colliding spread and its twin');
    presented(shownMoved!, 'the spread whose cards miss each other');
    receiptOf(exported!, 'the export of the spread whose cards miss each other');
    presented(shownColliding!, 'the spread whose cards pass through each other');
    refusedExport(refused!, 'the export of the spread whose fold check fails');
    expect(filesUnder(dirname(outs[1]!)), 'the refused export leaves no file').toEqual([]);
  });
});
