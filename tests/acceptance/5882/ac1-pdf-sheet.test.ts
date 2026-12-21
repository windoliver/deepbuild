import { describe, it } from 'vitest';
import {
  M_PER_PX, PASSES, brief, fitOf, judge, none, numberAt, overlayCheck, passesFailures, planDoc, putEvidence, resultOf, useBins, useFolders,
} from '../1260/helpers.ts';
import { DRAWN_DPI, docId, pdfDoc, planPdf } from './pdf.ts';

const ID = '#5882.471a4d90';
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} a one-page PDF of the #1260 plan sheet, page 1 rendered at ${DRAWN_DPI} dpi`, () => {
  it(`${ID} calibrated from the same printed 5.000 m dimension, the PDF reads within 0.1% of 1:100 and passes both passes, as the PNG does`, () => {
    const evidence = folder();
    putEvidence(evidence, planPdf().pdf);
    const [png, pdf] = judge(bin('deep-show'), evidence, [
      { doc: docId(1), document: planDoc(), check: overlayCheck(), right: true },
      { doc: docId(2), document: pdfDoc(1, DRAWN_DPI), check: overlayCheck(), right: true },
    ]);
    none(passesFailures(png!), 'the PNG sheet passes plan.overlay');
    none(passesFailures(pdf!), 'the PDF sheet passes plan.overlay');
    none(PASSES.flatMap((pass) => {
      const r = resultOf(pdf!, pass);
      const scale = numberAt(r, 'm_per_px');
      const [share, fit] = [numberAt(r, 'share'), fitOf(r)];
      return [
        ...(Math.abs(scale / M_PER_PX - 1) <= 0.001 ? [] : [`the PDF's ${pass} pass reads ${scale} m a px, not within 0.1% of 1:100 at ${DRAWN_DPI} dpi (${M_PER_PX}): ${brief(r, 600)}`]),
        ...(share >= 0.95 ? [] : [`the PDF's ${pass} pass's share is ${share}, under 0.95`]),
        ...(fit <= 0.01 ? [] : [`the PDF's ${pass} pass's fit is ${fit} m, past 0.01 m`]),
      ];
    }), 'the PDF sheet\'s scale, share and fit in each pass');
  });
});
