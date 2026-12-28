import { describe, expect, it } from 'vitest';
import { CHECK, PASSES, SHEET, brief, holds, judge, overlayCheck, putEvidence, useBins, useFolders } from '../1260/helpers.ts';
import { DRAWN_DPI, PAGES, docId, pdfDoc, planPdf } from './pdf.ts';

const ID = '#5882.02e145cd';
const IMAGE = `items/${SHEET}/params/image`;
const isImage = (s: string): boolean => s === IMAGE || s.endsWith(`/${IMAGE}`);
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} a sheet naming page ${PAGES + 1} of a ${PAGES}-page PDF`, () => {
  it(`${ID} page ${PAGES + 1} is blocked, naming the sheet's params/image, where page ${PAGES} of the same PDF is read`, () => {
    const evidence = folder();
    putEvidence(evidence, planPdf().pdf);
    const [last, past] = judge(bin('deep-show'), evidence, [
      { doc: docId(20), document: pdfDoc(PAGES, DRAWN_DPI), check: overlayCheck() },
      { doc: docId(21), document: pdfDoc(PAGES + 1, DRAWN_DPI), check: overlayCheck() },
    ]);
    expect(last!.result, `page ${PAGES}, the PDF's last, is read: its ${CHECK} row is not BLOCKED: ${brief(last!.raw)}`).not.toBe('BLOCKED');
    expect(PASSES.filter((pass) => !last!.results.some((r) => r['pass'] === pass)), `page ${PAGES} gives a result for each pass: ${brief(last!.raw)}`).toEqual([]);
    expect(past!.result, `page ${PAGES + 1}'s ${CHECK} row is BLOCKED: ${brief(past!.raw)}`).toBe('BLOCKED');
    expect(past!.blocked.some((b) => holds(b, isImage)), `a refusal in page ${PAGES + 1}'s blocked names ${IMAGE}: ${brief(past!.blocked)}`).toBe(true);
  });
});
