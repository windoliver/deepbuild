import { describe, expect, it } from 'vitest';
import {
  KSSA, TIMEOUT, accepted, arr, boundaries, codePoints, cutProblems, drawLine, failsNaming, figure, fixture, glyphsOf, graphemes, isObject, needsGlyph,
  num, obj, run, scratch, shown, shownOf, str, useBin, type Glyph, type JsonObject,
} from './helpers.ts';

const render = useBin('deep-canvas-render');
const text = useBin('deep-text');
const dir = scratch('ac4');
const HINDI = fixture('Devanagari').text;
const G = graphemes(HINDI);
const RUNS = [{ from: 0, to: 1, role: 'accent' }, { from: 1, to: 2, role: 'muted' }];
const styled = (index: number): string | null => RUNS.find((r) => index >= r.from && index < r.to)?.role ?? null;
const runDoc = (): JsonObject => figure('ac4-runs', [240, 32], [{ id: 'text', text: HINDI, params: { runs: RUNS } }]);

function countProblems(glyphs: Glyph[]): string[] {
  const out: string[] = [];
  const order: number[] = [];
  for (const g of glyphs) if (!order.includes(g.grapheme)) order.push(g.grapheme);
  let next = 0;
  for (const seen of order) {
    while (next < G.length && !needsGlyph(G[next]!) && seen !== next) next++;
    if (seen !== next) {
      const before = G[next - 1];
      out.push(before !== undefined && codePoints(before) > 1
        ? `after the cluster ${before} (grapheme ${next - 1}, ${codePoints(before)} code points) the next glyphs count as index ${seen}, not ${next}`
        : `the glyphs count index ${seen} where grapheme ${next} ${JSON.stringify(G[next])} comes`);
      break;
    }
    next++;
  }
  if (out.length === 0 && order.length < G.filter(needsGlyph).length) out.push(`the glyphs count ${order.length} graphemes, not ${G.filter(needsGlyph).length}`);
  for (const g of glyphs) {
    if (g.grapheme >= G.length) out.push(`a glyph counts index ${g.grapheme} past the ${G.length} graphemes of ${JSON.stringify(HINDI)}`);
    const want = styled(g.grapheme);
    if (want !== null && g.role !== want) out.push(`a glyph of grapheme ${g.grapheme} ${JSON.stringify(G[g.grapheme])} takes role ${g.role}, not its run's ${want}`);
    if (want === null && RUNS.some((r) => r.role === g.role)) out.push(`a glyph of grapheme ${g.grapheme} ${JSON.stringify(G[g.grapheme])} takes a run's role ${g.role} outside it`);
  }
  return out;
}

function byCodePoint(glyphs: Glyph[]): Glyph[] {
  const starts = boundaries(HINDI).map((b) => codePoints(HINDI.slice(0, b)));
  return glyphs.map((g) => {
    const index = starts[g.grapheme]!;
    return { ...g, grapheme: index, role: styled(index) ?? 'ink' };
  });
}

interface Span { k: number; x0: number; x1: number; y: number }
function spans(glyphs: Glyph[]): Span[] {
  return G.map((_, k) => {
    const own = glyphs.filter((g) => g.grapheme === k);
    return { k, x0: Math.min(...own.map((g) => g.pen[0])), x1: Math.max(...own.map((g) => g.pen[0] + g.advance)), y: own[0]?.pen[1] ?? NaN };
  });
}
const samples = (s: Span): [number, number][] => [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => [s.x0 + t * (s.x1 - s.x0), s.y - 4]);

function hitProblems(points: { at: [number, number]; within: number }[], hits: (number | null)[], carets: number[][]): string[] {
  const out: string[] = [];
  const cluster = G.indexOf(KSSA);
  points.forEach((p, i) => {
    if (hits[i] !== p.within) out.push(`a hit at x = ${p.at[0].toFixed(2)} inside grapheme ${p.within} ${JSON.stringify(G[p.within])} answers index ${shown(hits[i])}${p.within === cluster ? `, inside the cluster ${KSSA}` : ''}`);
  });
  if (carets.length !== G.length + 1) out.push(`${carets.length} carets for ${G.length} graphemes: ${carets.length > G.length + 1 ? `a caret lands inside the cluster ${KSSA}` : 'a grapheme has no caret'}`);
  return out;
}

describe('#1496 AC4 runs, hit tests and the fit check treat a cluster as one grapheme; a planted count by code point fails, naming the cluster', () => {
  it('AC4 runs on graphemes 0 and 1 of क्षमा करें style every glyph of क्ष and of मा, the glyphs counting one index a grapheme', () => {
    const [drawn] = run(render(), ['raster'], [drawLine(dir, runDoc())]);
    expect(countProblems(glyphsOf(accepted(drawn!, 'raster with runs'), 'text', 'raster with runs'))).toEqual([]);
  }, TIMEOUT);

  it('AC4 a hit test across the ink of क्ष and of मा answers that grapheme\'s index, and the text has one caret a grapheme boundary', () => {
    const [drawn] = run(render(), ['raster'], [drawLine(dir, runDoc())]);
    const s = spans(glyphsOf(accepted(drawn!, 'raster'), 'text', 'raster'));
    const points = [0, 1].flatMap((k) => samples(s[k]!).map((at) => ({ at, within: k })));
    const answers = run(render(), ['raster'], points.map((p) => drawLine(dir, runDoc(), 'clean', { hit: p.at })));
    const hits = answers.map((a, i) => {
      const h = accepted(a, `raster hit ${i}`)['hit'];
      return isObject(h) && h['item'] === 'text' && typeof h['index'] === 'number' ? h['index'] : null;
    });
    const carets = arr(obj(obj(answers[0]!['texts'], 'texts')['text'], 'texts.text')['carets'], 'texts.text.carets').map((c) => arr(c, 'caret').map((v) => num(v, 'caret')));
    expect(hitProblems(points, hits, carets)).toEqual([]);
  }, TIMEOUT);

  it('AC4 the fit check of क्षमा करें in boxes from 4 u to its width cuts on grapheme boundaries only, reports each cut text as not fitting, and draws the cut it reports', () => {
    const [whole] = run(text(), ['fit'], [{ text: HINDI }]);
    const width = num(accepted(whole!, 'deep-text fit')['width'], 'width');
    const boxes: number[] = [];
    for (let w = 4; w < width; w += 3) boxes.push(w);
    const fits = run(text(), ['fit'], boxes.map((w) => ({ text: HINDI, box: { w, h: 24 }, max_lines: 1 })));
    const drawn = run(render(), ['raster'], boxes.map((w) => drawLine(dir, figure('ac4-fit', [240, 32], [{ id: 'text', text: HINDI, params: { box: { w, h: 24 }, max_lines: 1 } }]))));
    const problems: string[] = [];
    boxes.forEach((w, i) => {
      const f = accepted(fits[i]!, `deep-text fit at ${w} u`);
      const cut = str(f['shown'], 'shown');
      problems.push(...cutProblems(HINDI, cut).map((p) => `at ${w} u the fit check: ${p}`));
      if (cut !== HINDI && f['fits'] !== false) problems.push(`at ${w} u the fit check cuts ${JSON.stringify(cut)} yet reports fits: ${shown(f['fits'])}`);
      const painted = shownOf(accepted(drawn[i]!, `raster at ${w} u`), 'text', `raster at ${w} u`);
      if (painted !== cut) problems.push(`at ${w} u the fit check reports ${JSON.stringify(cut)} but the canvas draws ${JSON.stringify(painted)}`);
    });
    expect(problems).toEqual([]);
    expect(fits.some((f) => String(f['shown']).startsWith(KSSA) && f['shown'] !== HINDI), `some box keeps ${KSSA} and cuts after it`).toBe(true);
  }, TIMEOUT);

  it('AC4 the planted count by code point fails the run, hit and cut checks, naming क्ष', () => {
    const [drawn] = run(render(), ['raster'], [drawLine(dir, runDoc())]);
    const glyphs = glyphsOf(accepted(drawn!, 'raster with runs'), 'text', 'raster with runs');
    failsNaming(countProblems(byCodePoint(glyphs)), KSSA, 'runs counted by code point');
    const s = spans(glyphs)[0]!;
    const points = samples(s).map((at) => ({ at, within: 0 }));
    const plantedHits = points.map((p) => Math.floor(((p.at[0] - s.x0) / (s.x1 - s.x0)) * codePoints(KSSA)));
    const plantedCarets = Array.from({ length: codePoints(HINDI) + 1 }, () => [0, 0, 0, 0]);
    failsNaming(hitProblems(points, plantedHits, plantedCarets), KSSA, 'hit tests counted by code point');
    failsNaming(cutProblems(HINDI, `${HINDI.slice(0, 2)}…`), KSSA, 'a cut by code point');
  }, TIMEOUT);
});
