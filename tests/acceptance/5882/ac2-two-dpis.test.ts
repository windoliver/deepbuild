import { describe, expect, it } from 'vitest';
import { PASSES, brief, judge, numberAt, overlayCheck, putEvidence, resultOf, useBins, useFolders } from '../1260/helpers.ts';
import { docId, mPerPxAt, pdfDoc, planPdf } from './pdf.ts';

const ID = '#5882.361ec3ec';
const DPIS = [300, 150] as const;
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} the same one-page PDF rendered at ${DPIS.join(' and ')} dpi, each calibrated from its printed 5.000 m dimension`, () => {
  it(`${ID} the two reads give the same m_per_px within 0.1% of each other, compared at one raster resolution`, () => {
    const evidence = folder();
    putEvidence(evidence, planPdf().pdf);
    const rows = judge(bin('deep-show'), evidence, DPIS.map((dpi, n) => ({ doc: docId(10 + n), document: pdfDoc(1, dpi), check: overlayCheck() })));
    for (const pass of PASSES) {
      const [hi, lo] = rows.map((row) => numberAt(resultOf(row, pass), 'm_per_px'));
      const ratio = (lo! * DPIS[1]) / (hi! * DPIS[0]);
      expect(Math.abs(ratio - 1), `the ${pass} pass: ${hi} m a px at ${DPIS[0]} dpi (${mPerPxAt(DPIS[0])} expected) and ${lo} m a px at ${DPIS[1]} dpi (${mPerPxAt(DPIS[1])} expected), brought to ${DPIS[0]} dpi ${(lo! * DPIS[1]) / DPIS[0]}, differ by ${ratio - 1}: ${brief(rows.map((r) => r.result))}`).toBeLessThanOrEqual(0.001);
    }
  });
});
