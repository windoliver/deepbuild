import { describe, expect, it } from 'vitest';
import {
  LOOK, THAI_SENTENCE, TIMEOUT, accepted, boundaries, codePoints, cutProblems, drawLine, expectedFace, faceOrder, failsNaming, figure, glyphsOf, graphemes,
  lookOf, num, run, scratch, shown, shownOf, str, useBin,
} from './helpers.ts';

const render = useBin('deep-canvas-render');
const text = useBin('deep-text');
const dir = scratch('ac5');
const BOX = { w: 120, h: 24 };
const THAI = /\p{Script=Thai}/u;

describe('#1496 AC5 a Thai sentence wider than its box reports that it doesn\'t fit and ellipsizes on a grapheme boundary; a planted cut inside a cluster fails, naming the cluster', () => {
  it('AC5 the Thai sentence in a 120 u box reports fits: false, and the fit check and the canvas cut it on one grapheme boundary, ending in an ellipsis, its Thai drawn from the expected face', () => {
    const [whole, boxed] = run(text(), ['fit'], [{ text: THAI_SENTENCE }, { text: THAI_SENTENCE, box: BOX, max_lines: 1 }]);
    const width = num(accepted(whole!, 'deep-text fit, no box')['width'], 'width');
    expect(width, `the sentence is wider than its ${BOX.w} u box`).toBeGreaterThan(BOX.w);
    const fit = accepted(boxed!, 'deep-text fit in the box');
    const cut = str(fit['shown'], 'shown');
    const problems: string[] = [];
    if (fit['fits'] !== false) problems.push(`the fit check reports fits: ${shown(fit['fits'])}`);
    if (cut === THAI_SENTENCE) problems.push('the fit check shows the whole sentence');
    problems.push(...cutProblems(THAI_SENTENCE, cut));
    const [drawn] = run(render(), ['raster'], [drawLine(dir, figure('ac5-thai', [240, 32], [{ id: 'text', text: THAI_SENTENCE, params: { box: BOX, max_lines: 1 } }]))]);
    const painted = shownOf(accepted(drawn!, 'raster'), 'text', 'raster');
    if (painted !== cut) problems.push(`the fit check reports ${JSON.stringify(cut)} but the canvas draws ${JSON.stringify(painted)}`);
    const order = faceOrder(lookOf(render(), LOOK));
    const glyphs = glyphsOf(drawn!, 'text', 'raster');
    graphemes(painted).forEach((g, k) => {
      if (!THAI.test(g)) return;
      const want = expectedFace(order, g);
      const own = glyphs.filter((x) => x.grapheme === k);
      if (want === null || own.length === 0 || own.some((x) => x.id === 0 || x.font !== want)) problems.push(`the drawn Thai grapheme ${k} ${JSON.stringify(g)} is ${shown(own.map((x) => [x.font, x.id]))}, not glyphs of ${want}`);
    });
    expect(problems).toEqual([]);
  }, TIMEOUT);

  it('AC5 a planted cut inside a Thai cluster fails the cut check, naming the cluster', () => {
    const clusters = graphemes(THAI_SENTENCE);
    const k = clusters.findIndex((g, i) => i > 4 && codePoints(g) > 1);
    const cluster = clusters[k]!;
    const planted = `${THAI_SENTENCE.slice(0, boundaries(THAI_SENTENCE)[k]! + 1)}…`;
    failsNaming(cutProblems(THAI_SENTENCE, planted), cluster, `the cut ${JSON.stringify(planted)}`);
  });
});
