import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FONT_DIR, KSSA, REPO, THAI_ABOVE_MARK, TIMEOUT, accepted, arr, binBesideFonts, codePoints, drawLine, failsNaming, fixture, fixtureFigure,
  glyphsOf, graphemes, inkBox, num, run, scratch, shown, useBin, withoutShapingTables, type Glyph,
} from './helpers.ts';

const render = useBin('deep-canvas-render');
const text = useBin('deep-text');
const dir = scratch('ac2');
const HINDI = fixture('Devanagari');
const THAI = fixture('Thai');
const HEBREW = fixture('Hebrew');

function clusterProblems(source: string, glyphs: Glyph[]): string[] {
  const k = graphemes(source).indexOf(KSSA);
  if (k < 0) return [`${JSON.stringify(source)} holds no grapheme ${KSSA}`];
  const own = glyphs.filter((g) => g.grapheme === k);
  const out: string[] = [];
  if (own.length === 0) out.push(`the cluster ${KSSA} (grapheme ${k}) draws no glyph`);
  if (own.length >= codePoints(KSSA)) out.push(`the cluster ${KSSA} draws ${own.length} glyphs for its ${codePoints(KSSA)} code points: it isn't shaped into a conjunct`);
  if (own.some((g) => g.id === 0)) out.push(`the cluster ${KSSA} draws .notdef`);
  return out;
}

function markProblems(source: string, glyphs: Glyph[]): string[] {
  const out: string[] = [];
  graphemes(source).forEach((g, k) => {
    if (!THAI_ABOVE_MARK.test(g)) return;
    const own = glyphs.filter((x) => x.grapheme === k);
    if (own.length < 2) { out.push(`the Thai cluster ${JSON.stringify(g)} draws ${own.length} glyph, not a base and its mark`); return; }
    const base = own.reduce((a, b) => (b.advance > a.advance ? b : a));
    const b = inkBox(base);
    if (!b) { out.push(`the base of ${JSON.stringify(g)} draws no ink`); return; }
    for (const mark of own.filter((x) => x !== base)) {
      const m = inkBox(mark);
      if (!m) { out.push(`a mark of ${JSON.stringify(g)} draws no ink`); continue; }
      const cx = (m.x0 + m.x1) / 2;
      const cy = (m.y0 + m.y1) / 2;
      if (cx < b.x0 || cx > b.x1) out.push(`the mark of ${JSON.stringify(g)} centres at x = ${cx.toFixed(2)}, off its base's ink ${b.x0.toFixed(2)}..${b.x1.toFixed(2)}`);
      if (!(cy < b.y0)) out.push(`the mark of ${JSON.stringify(g)} centres at y = ${cy.toFixed(2)}, not above its base's top at ${b.y0.toFixed(2)}`);
    }
  });
  return out;
}

function rtlProblems(source: string, glyphs: Glyph[]): string[] {
  const out: string[] = [];
  const left = graphemes(source).map((_, k) => Math.min(...glyphs.filter((g) => g.grapheme === k).map((g) => g.pen[0])));
  left.forEach((x, k) => {
    if (!Number.isFinite(x)) out.push(`grapheme ${k} of ${JSON.stringify(source)} draws no glyph`);
    else if (k > 0 && !(x < left[k - 1]!)) out.push(`grapheme ${k} of ${JSON.stringify(source)} starts at x = ${x.toFixed(2)}, not left of grapheme ${k - 1} at ${left[k - 1]!.toFixed(2)}`);
  });
  return out;
}

describe('#1496 AC2 shaping is real: क्ष is one grapheme and fewer glyphs than code points, a Thai mark sits on its base, a Hebrew line runs right to left; a planted face with its shaping tables stripped fails, naming the cluster', () => {
  it('AC2 the shaper reads क्ष as one grapheme of the Hindi fixture, and the canvas draws it in fewer glyphs than its three code points', () => {
    const [read] = run(text(), ['graphemes'], [{ text: HINDI.text }]);
    const ends = arr(accepted(read!, 'deep-text graphemes')['breaks'], 'breaks').map((v) => num(v, 'break'));
    let at = 0;
    const want = graphemes(HINDI.text).map((g) => (at += codePoints(g)));
    expect(ends, `the grapheme ends of ${JSON.stringify(HINDI.text)} in code points, ${KSSA} the first`).toEqual(want);
    const [drawn] = run(render(), ['raster'], [drawLine(dir, fixtureFigure(HINDI))]);
    expect(clusterProblems(HINDI.text, glyphsOf(accepted(drawn!, 'raster Hindi'), 'text', 'raster Hindi'))).toEqual([]);
  }, TIMEOUT);

  it('AC2 each Thai mark of สวัสดีครับ draws over its base\'s ink, above its top, and the Hebrew line שלום עולם runs right to left', () => {
    const [thai, hebrew] = run(render(), ['raster'], [drawLine(dir, fixtureFigure(THAI)), drawLine(dir, fixtureFigure(HEBREW))]);
    expect(markProblems(THAI.text, glyphsOf(accepted(thai!, 'raster Thai'), 'text', 'raster Thai'))).toEqual([]);
    expect(rtlProblems(HEBREW.text, glyphsOf(accepted(hebrew!, 'raster Hebrew'), 'text', 'raster Hebrew'))).toEqual([]);
  }, TIMEOUT);

  it('AC2 the Devanagari face with its GSUB, GPOS and GDEF tables stripped, drawn through the planted loader that takes a face\'s bytes as read, fails the shaping check, naming क्ष', () => {
    const [real] = run(render(), ['raster'], [drawLine(dir, fixtureFigure(HINDI))]);
    const k = graphemes(HINDI.text).indexOf(KSSA);
    const faces = [...new Set(glyphsOf(accepted(real!, 'raster Hindi'), 'text', 'raster Hindi').filter((g) => g.grapheme === k).map((g) => g.font))];
    expect(faces.length, `${KSSA} is drawn from one bundled face: ${shown(faces)}`).toBe(1);
    const face = faces[0]!;
    expect(face, `${KSSA} is drawn from a face in ${FONT_DIR}`).not.toBe('');
    const planted = binBesideFonts(render(), dir, new Map([[face, withoutShapingTables(readFileSync(join(REPO, FONT_DIR, face)))]]));
    const [twin] = run(planted, ['raster'], [drawLine(dir, fixtureFigure(HINDI), 'clean', { planted: 'font_skips_digest' })]);
    const glyphs = glyphsOf(accepted(twin!, 'raster Hindi with the stripped face'), 'text', 'raster Hindi with the stripped face');
    expect([...new Set(glyphs.filter((g) => g.grapheme === k).map((g) => g.font))], `the planted line draws ${KSSA} from the stripped ${face}`).toEqual([face]);
    failsNaming(clusterProblems(HINDI.text, glyphs), KSSA, 'the stripped face');
  }, TIMEOUT);
});
