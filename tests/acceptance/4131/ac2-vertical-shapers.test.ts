import { describe, expect, it } from 'vitest';
import { TIMEOUT, arr, none, obj, run, useRender } from '../496/helpers.ts';
import {
  CJK_FILE, PLANT, coveredCodePoints, drawnOf, face, featureLookups, figure, fmt, glyphOf, hex, rasterLine, rowsOf, substitute, textItem,
  verticalOrientation, type JsonObject, type Row, type Vo,
} from '../1215/helpers.ts';
import { AC } from './helpers.ts';

const b = useRender();

const TITLE = '第4窟散花楼';
const TITLE_YS = [0, 64, 128, 192, 256, 320];
const MARKS_TEXT = '（敦煌，莫高窟。）';
const MARKS = ['，', '。', '（', '）'];
const PER_DOC = 1000;

function originFailures(rows: Row[]): string[] {
  const chars = [...TITLE];
  if (rows.length !== chars.length) return [`the run has ${rows.length} glyphs, not ${chars.length}`];
  const x0 = rows[0]!.x;
  return rows.flatMap((r, i) => (r.grapheme !== i || r.font !== CJK_FILE || Math.abs(r.x - x0) > 0.01 || Math.abs(r.y - TITLE_YS[i]!) > 0.01
    ? [`glyph ${i} (${chars[i]}) of grapheme ${r.grapheme} from ${r.font} sits at (${fmt(r.x)}, ${fmt(r.y)}), not (${fmt(x0)}, ${fmt(TITLE_YS[i]!)})`]
    : []));
}

const cpId = (cp: number): string => `c${cp.toString(16)}`;
const upright = (v: Vo): boolean => v === 'U' || v === 'Tu';

function orientationDoc(cps: number[]): JsonObject {
  const params = { size: 16, flow: 'vertical_rl', combine_upright: 0, name: true };
  return figure('ac2-orientation', cps.map((cp, i) => textItem(cpId(cp), String.fromCodePoint(cp), params, [8, 8], `a${String(i).padStart(5, '0')}`)), [64, 64]);
}

function orientationFailures(answer: JsonObject, cps: number[], vo: (cp: number) => Vo, what: string): string[] {
  const texts = obj(drawnOf(answer, what)['texts'], `${what}: texts`);
  return cps.flatMap((cp) => {
    const want = upright(vo(cp)) ? 'upright' : 'turned';
    const label = `${hex(cp)} (${vo(cp)} in VerticalOrientation.txt)`;
    if (texts[cpId(cp)] === undefined) return [`${label}: raster answers no text for it`];
    const glyphs = arr(obj(texts[cpId(cp)], `${what}: texts.${cpId(cp)}`)['glyphs'], `${what}: texts.${cpId(cp)}.glyphs`);
    const got = glyphs.map((g) => obj(g, `${what}: a glyph of ${hex(cp)}`)['orientation']);
    return got.length === 0 || got.some((o) => o !== want) ? [`${label}: set ${got.map((o) => JSON.stringify(o)).join(', ') || 'with no glyph'}, not "${want}"`] : [];
  });
}

function idFailures(rows: Row[], expected: Map<string, number>, what: string): string[] {
  const graphemes = [...new Intl.Segmenter('und', { granularity: 'grapheme' }).segment(MARKS_TEXT)].map((s) => s.segment);
  return graphemes.flatMap((g, i) => {
    const id = expected.get(g);
    if (id === undefined) return [];
    const own = rows.filter((r) => r.grapheme === i);
    return own.length === 1 && own[0]!.id === id && own[0]!.font === CJK_FILE
      ? []
      : [`"${g}" draws ${own.map((r) => `glyph ${r.id} of ${r.font}`).join(', ') || 'no glyph'}, not glyph ${id} of ${CJK_FILE} (${what})`];
  });
}

describe(`${AC[2]} #1215's three planted vertical shapers still fail their checks, and each twin still passes`, () => {
  it(`${AC[2]} the planted ${PLANT.horizontal} fails #1215's origin check naming the second glyph, while the title drawn before and after it in the same raster process passes`, () => {
    const doc = figure('ac2-title', [textItem('title', TITLE, { size: 64, flow: 'vertical_rl', name: true }, [200, 40])], [480, 480]);
    const [before, planted, after] = run(b.bin(), 'raster', [
      rasterLine(b.out(), 'title-before', doc),
      rasterLine(b.out(), 'title-planted', doc, { planted: PLANT.horizontal }),
      rasterLine(b.out(), 'title-after', doc),
    ]);
    none(originFailures(rowsOf(drawnOf(before, 'the title before the plant'), 'title', 'the title before the plant')), `"${TITLE}" before the plant`);
    const failures = originFailures(rowsOf(drawnOf(planted, `planted ${PLANT.horizontal}`), 'title', `planted ${PLANT.horizontal}`));
    expect(failures.length, `the planted ${PLANT.horizontal} passes the origin check it must fail`).toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith('glyph 1 (4)')), `planted ${PLANT.horizontal}: a failure names the second glyph; the failures: ${failures.join(' | ')}`).toBe(true);
    none(originFailures(rowsOf(drawnOf(after, 'the title after the plant'), 'title', 'the title after the plant')), `"${TITLE}" after the plant`);
  }, TIMEOUT);

  it(`${AC[2]} the planted ${PLANT.neverTurns} fails #1215's orientation check naming the first R code point, while the same document drawn before and after it passes`, () => {
    const vo = verticalOrientation();
    const held = coveredCodePoints(face()).filter((cp) => {
      const s = String.fromCodePoint(cp);
      return s.normalize('NFC') === s && !/\p{Default_Ignorable_Code_Point}|[\p{Cc}\p{Zl}\p{Zp}]/u.test(s);
    });
    const cps = held.slice(0, PER_DOC);
    const firstR = held.find((cp) => vo(cp) === 'R')!;
    expect(cps.includes(firstR), `the document holds the first R code point, ${hex(firstR)}`).toBe(true);
    const doc = orientationDoc(cps);
    const [before, planted, after] = run(b.bin(), 'raster', [
      rasterLine(b.out(), 'orientation-before', doc),
      rasterLine(b.out(), 'orientation-planted', doc, { planted: PLANT.neverTurns }),
      rasterLine(b.out(), 'orientation-after', doc),
    ]);
    none(orientationFailures(before!, cps, vo, 'before the plant'), `${cps.length} code points before the plant`);
    const wrong = orientationFailures(planted!, cps, vo, `planted ${PLANT.neverTurns}`);
    expect(wrong.length, `the planted ${PLANT.neverTurns} passes the orientation check it must fail`).toBeGreaterThan(0);
    expect(wrong[0], `planted ${PLANT.neverTurns}: the first failure names ${hex(firstR)}; the failures: ${wrong.slice(0, 5).join(' | ')}`).toMatch(new RegExp(`^${hex(firstR).replace('+', '\\+')} \\(R in VerticalOrientation\\.txt\\)`));
    none(orientationFailures(after!, cps, vo, 'after the plant'), `${cps.length} code points after the plant`);
  }, TIMEOUT);

  it(`${AC[2]} the planted ${PLANT.skipsVert} fails #1215's vert check naming each mark, while vertical flow before and after it draws the vert forms`, () => {
    const f = face();
    const vert = featureLookups(f, 'vert');
    const vertical = new Map(MARKS.map((c) => [c, substitute(f, vert, glyphOf(f, c))]));
    for (const c of MARKS) expect(vertical.get(c), `the font's vert lookup maps "${c}" to a vertical form`).not.toBe(glyphOf(f, c));
    const doc = figure('ac2-marks', [textItem('marks', MARKS_TEXT, { size: 64, flow: 'vertical_rl' }, [40, 40])], [720, 720]);
    const [before, planted, after] = run(b.bin(), 'raster', [
      rasterLine(b.out(), 'marks-before', doc),
      rasterLine(b.out(), 'marks-planted', doc, { planted: PLANT.skipsVert }),
      rasterLine(b.out(), 'marks-after', doc),
    ]);
    none(idFailures(rowsOf(drawnOf(before, 'before the plant'), 'marks', 'before the plant'), vertical, 'the vert form'), `"${MARKS_TEXT}" before the plant`);
    const wrong = idFailures(rowsOf(drawnOf(planted, `planted ${PLANT.skipsVert}`), 'marks', `planted ${PLANT.skipsVert}`), vertical, 'the vert form');
    for (const c of MARKS) expect(wrong.some((m) => m.startsWith(`"${c}"`)), `planted ${PLANT.skipsVert}: a failure names "${c}"; the failures: ${wrong.join(' | ')}`).toBe(true);
    none(idFailures(rowsOf(drawnOf(after, 'after the plant'), 'marks', 'after the plant'), vertical, 'the vert form'), `"${MARKS_TEXT}" after the plant`);
  }, TIMEOUT);
});
