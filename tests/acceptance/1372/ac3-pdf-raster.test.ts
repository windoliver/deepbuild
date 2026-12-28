import { join } from 'node:path';
import { describe, it } from 'vitest';
import { PROOF_PX, proofDoc } from './fixtures.ts';
import { AC, TIMEOUT, attempt, docId, exportPage, fmt, none, pixelsAt, plantedFails, presented, putEvidence, receiptOf, run, scenario, show, snapshotOf, stripedPng, usePdfRaster, useShow } from './helpers.ts';
import { readPng, rgbAt } from './png.ts';

const ID = AC[3];
const shows = useShow();
const raster = usePdfRaster();
const DOC = docId(1);
const LEVELS = 2;
const SHARE = 0.999;

function rasterFailures(plant?: string): string[] {
  const out: string[] = [];
  const evidence = shows.folder();
  const folder = shows.folder();
  const photo = putEvidence(evidence, stripedPng(473, 355, [40, 150, 90]));
  const pdf = join(folder, 'proof.pdf');
  const r = run(shows.bin(), scenario(evidence, [DOC], [show(DOC, proofDoc(photo)), exportPage(DOC, pdf, 'pdf'), pixelsAt(DOC)]), 'the 10 × 7 inch proof page', plant);
  attempt(out, 'the proof page', () => presented(r[0]!, 'the proof page'));
  const exported = attempt(out, 'the PDF', () => receiptOf(r[1]!, 'the PDF export'));
  const canvas = attempt(out, 'the canvas page', () => readPng(snapshotOf(evidence, r[2]!, 'the canvas page at t = 0')));
  if (!exported || !canvas) return out;
  const read = readPng(raster.rasterize(pdf, 1, 300, join(folder, 'proof-300.png')));
  if (read.width !== PROOF_PX[0] || read.height !== PROOF_PX[1]) out.push(`the pinned reader's 300 dpi raster is ${read.width} × ${read.height} px, not ${PROOF_PX[0]} × ${PROOF_PX[1]}`);
  if (canvas.width !== PROOF_PX[0] || canvas.height !== PROOF_PX[1]) out.push(`the canvas page is ${canvas.width} × ${canvas.height} px, not ${PROOF_PX[0]} × ${PROOF_PX[1]}`);
  if (out.length) return out;
  let close = 0;
  for (let y = 0; y < read.height; y++) for (let x = 0; x < read.width; x++) {
    const [a, b] = [rgbAt(read, x, y), rgbAt(canvas, x, y)];
    if (Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) <= LEVELS + 0.5) close++;
  }
  const share = close / (read.width * read.height);
  if (share < SHARE) out.push(`the pinned reader's raster matches the canvas page within ${LEVELS} levels on ${fmt(share * 100, 3)}% of pixels, under ${SHARE * 100}%`);
  return out;
}

describe(`${ID} the PDF read back by the pinned reader is the canvas page`, () => {
  it(`${ID} the pinned reader's 300 dpi raster of the PDF matches the canvas page within 2 levels on 99.9% of pixels`, () => {
    none(rasterFailures(), `the PDF read back by ${raster.reader()} matches the canvas page`);
  }, TIMEOUT);

  it(`${ID} a planted writer that writes colors as linear-light values fails the match`, () => {
    plantedFails(rasterFailures('pdf_color_linear'), `within ${LEVELS} levels`, 'pdf_color_linear');
  }, TIMEOUT);
});
