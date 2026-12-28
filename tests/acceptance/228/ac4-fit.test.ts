import { describe, it } from 'vitest';
import {
  AC, SAME_U, TERM, boxed, document, expectBox, expectClean, fitFailures, fitJudgeFailsItsPlants, fixtureBytes, formula, geometry, item, none, outlineOf,
  partBox, putStore, stroke, termBox, tightBox, useRender, type Box, type JsonObject, type Subpath,
} from './helpers.ts';

const bins = useRender();
const SIZE: [number, number] = [960, 540];
const PAD = 8;
const DRAWN: Subpath = {
  closed: false,
  verbs: ['M', 'C', 'L', 'C', 'C', 'L', 'C'],
  points: [[0, 20], [0, 35], [10, 40], [30, 40], [80, 40], [95, 40], [100, 45], [100, 60], [100, 45], [105, 40], [120, 40], [170, 40], [190, 40], [200, 35], [200, 20]],
};
function pathData(sp: Subpath): string {
  let at = 0;
  return sp.verbs.map((verb) => {
    const n = verb === 'C' ? 3 : 1;
    const points = sp.points.slice(at, at + n);
    at += n;
    return `${verb} ${points.map((p) => `${p[0]} ${p[1]}`).join(' ')}`;
  }).join(' ');
}
const OWN = tightBox([DRAWN]);
const TERM_BOX = termBox(0);

const fitted = (id: string, fit: JsonObject): JsonObject => document(id, 'A drawn brace fitted to a formula\'s term', SIZE, [
  formula(putStore(bins.dir(), fixtureBytes('pythagoras.svg'))),
  item('brace', 'path@1', 'a2', { d: pathData(DRAWN), paint: stroke() }, { fit }),
]);
function read(doc: JsonObject): { drawn: Box; box: Box } {
  const [brace, whole] = geometry(bins.debug(), bins.dir(), [{ doc, item: 'brace' }, { doc, item: 'formula' }]);
  expectBox(partBox(whole!, TERM), TERM_BOX, SAME_U, `the box of formula#${TERM}`);
  return { drawn: tightBox(outlineOf(brace!)), box: boxed(brace!) };
}
function judge(id: string, fit: JsonObject, want: { width?: number; height?: number }, what: string): void {
  fitJudgeFailsItsPlants();
  const doc = fitted(id, fit);
  expectClean(bins.debug(), [doc], bins.dir());
  const { drawn, box } = read(doc);
  none(fitFailures(drawn, box, want, what), `the brace drawn ${OWN[2]} u wide and ${OWN[3]} u high, fitted to the term ${TERM_BOX[2]} u wide and ${TERM_BOX[3]} u high`);
}

describe(`${AC[4]} a brace fitted to a term's width`, () => {
  it(`${AC[4]} a brace with fit {to: term, dim: width, pad: 8} is the term's width + 16 u ± 0.5 px`, () => {
    judge('fit-width', { to: `formula#${TERM}`, dim: 'width', pad: PAD }, { width: TERM_BOX[2] + 2 * PAD }, 'fit to the term\'s width, pad 8');
  });
});

describe('Fields `at.fit`: its other dimension, its modes and the frame', () => {
  it('Fields `at.fit`: dim: height makes the box\'s height the target\'s plus 2 × pad', () => {
    judge('fit-height', { to: `formula#${TERM}`, dim: 'height', pad: PAD }, { height: TERM_BOX[3] + 2 * PAD }, 'fit to the term\'s height, pad 8');
  });

  it('Fields `at.fit`: mode: scale | stretch = scale: scaled, the brace keeps its shape; stretched, only the fitted dimension changes', () => {
    const width = TERM_BOX[2] + 2 * PAD;
    const to = { to: `formula#${TERM}`, dim: 'width', pad: PAD };
    judge('fit-scale', to, { width, height: (OWN[3] * width) / OWN[2] }, 'mode left at scale');
    judge('fit-stretch', { ...to, mode: 'stretch' }, { width, height: OWN[3] }, 'mode: stretch');
  });

  it('Fields `at.fit`: to: frame fits the item to the frame at size', () => {
    judge('fit-frame', { to: 'frame', dim: 'width' }, { width: SIZE[0] }, 'fit to the frame\'s width, pad left at 0');
  });
});
