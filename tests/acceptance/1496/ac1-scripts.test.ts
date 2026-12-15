import { describe, expect, it } from 'vitest';
import {
  BASE_FALLBACK, FIXTURES, FONT_DIR, LOOK, TIMEOUT, clone, drawLine, expectedFace, faceOrder, fixtureFigure, glyphsOf, graphemes, holdsGrapheme,
  inkedPixels, issuesOf, lookOf, needsGlyph, pictureOf, readFace, run, scratch, shippedIds, shown, useBin, type Fixture, type Glyph, type JsonObject,
  type Look,
} from './helpers.ts';

const bin = useBin('deep-canvas-render');
const dir = scratch('ac1');

const scriptGraphemes = (f: Fixture): string[] => [...new Set(graphemes(f.text).filter((g) => f.letters.test(g)))];

function faceProblems(f: Fixture, glyphs: Glyph[], order: { file: string }[]): string[] {
  const out: string[] = [];
  graphemes(f.text).forEach((g, i) => {
    const own = glyphs.filter((x) => x.grapheme === i);
    if (needsGlyph(g) && own.length === 0) out.push(`${f.script} grapheme ${i} ${JSON.stringify(g)} draws no glyph`);
    if (!f.letters.test(g)) return;
    const want = expectedFace(order, g);
    if (want === null) { out.push(`${f.script} grapheme ${i} ${JSON.stringify(g)}: no face in the look's order holds it`); return; }
    for (const x of own) {
      if (x.id === 0) out.push(`${f.script} grapheme ${i} ${JSON.stringify(g)} draws .notdef from ${x.font}`);
      if (x.font !== want) out.push(`${f.script} grapheme ${i} ${JSON.stringify(g)} is set in ${x.font || 'no bundled face'}, not ${want}, the first face of the look's order that holds it`);
    }
    if (own.length > 0 && !own.some((x) => x.outline.length > 0)) out.push(`${f.script} grapheme ${i} ${JSON.stringify(g)} draws no ink`);
  });
  return out;
}

function withoutFace(look: Look, file: string, id: string): JsonObject {
  const def = clone(look.def);
  def['id'] = id;
  def['fallback'] = look.fallback.filter((name) => (look.fonts[name] as JsonObject)['file'] !== file);
  return def;
}

describe('#1496 AC1 one fixture text per script passes check and draws ink at 13 u, each grapheme in the expected face; a planted look without that face fails text.glyph_missing, naming the grapheme', () => {
  it('AC1 each of the seven fixtures passes check in the clean look and draws ink at 13 u, every grapheme of its script set in the first face of the look\'s order whose character map holds it', () => {
    const look = lookOf(bin(), LOOK);
    const order = faceOrder(look);
    const checked = run(bin(), ['check'], FIXTURES.map((f) => ({ doc: fixtureFigure(f), look: LOOK })));
    const problems: string[] = [];
    checked.forEach((c, k) => {
      const errors = issuesOf(c).filter((i) => i.severity === 'error');
      if (c['ok'] !== true || errors.length > 0) problems.push(`${FIXTURES[k]!.script}: check refuses ${JSON.stringify(FIXTURES[k]!.text)}: ${shown(c)}`);
    });
    const lines = FIXTURES.map((f) => drawLine(dir, fixtureFigure(f)));
    const drawn = run(bin(), ['raster'], lines);
    drawn.forEach((d, k) => {
      const f = FIXTURES[k]!;
      if (d['ok'] !== true) { problems.push(`${f.script}: raster refuses ${JSON.stringify(f.text)}: ${shown(d)}`); return; }
      problems.push(...faceProblems(f, glyphsOf(d, 'text', `raster ${f.script}`), order));
      const ink = inkedPixels(pictureOf(lines[k]!, d, `raster ${f.script}`));
      if (ink < 20) problems.push(`${f.script}: the frame of ${JSON.stringify(f.text)} at 13 u holds ${ink} inked pixels`);
    });
    expect(problems).toEqual([]);
  }, TIMEOUT);

  it('AC1 every shipped look lists the faces already listed first, all in one fixed fallback order, and passes check on the seven fixtures', () => {
    const ids = shippedIds(bin());
    expect(ids).toContain(LOOK);
    const lists = ids.map((id) => ({ id, fallback: lookOf(bin(), id).fallback }));
    const problems: string[] = [];
    for (const { id, fallback } of lists) {
      if (JSON.stringify(fallback.slice(0, BASE_FALLBACK.length)) !== JSON.stringify(BASE_FALLBACK)) problems.push(`${id}: its fallback list ${shown(fallback)} doesn't start with the faces already listed, ${shown(BASE_FALLBACK)}`);
      if (JSON.stringify(fallback) !== JSON.stringify(lists[0]!.fallback)) problems.push(`${id}: its fallback list ${shown(fallback)} isn't ${lists[0]!.id}'s ${shown(lists[0]!.fallback)}`);
    }
    const checked = run(bin(), ['check'], ids.flatMap((id) => FIXTURES.map((f) => ({ doc: fixtureFigure(f), look: id }))));
    ids.forEach((id, a) => FIXTURES.forEach((f, b) => {
      const c = checked[a * FIXTURES.length + b]!;
      if (c['ok'] !== true) problems.push(`${id}: check refuses the ${f.script} fixture: ${shown(issuesOf(c).filter((i) => i.severity === 'error'))}`);
    }));
    expect(problems).toEqual([]);
  }, TIMEOUT);

  it('AC1 the clean look with the face that draws a script taken off its fallback list is refused by check and raster with text.glyph_missing, naming the item and each grapheme no other face holds', () => {
    const look = lookOf(bin(), LOOK);
    const order = faceOrder(look);
    const problems: string[] = [];
    for (const f of FIXTURES) {
      const letters = scriptGraphemes(f);
      const face = expectedFace(order, letters[0]!);
      if (face === null) { problems.push(`${f.script}: no face in the clean look holds ${JSON.stringify(letters[0])}, so there is none to take off`); continue; }
      const planted = withoutFace(look, face, `clean-without-${f.script.toLowerCase()}`);
      const left = faceOrder({ ...look, fallback: (planted['fallback'] as string[]) });
      const orphaned = letters.filter((g) => !left.some((o) => holdsGrapheme(readFace(`${FONT_DIR}/${o.file}`), g)));
      if (orphaned.length === 0) { problems.push(`${f.script}: another face still holds every grapheme without ${face}`); continue; }
      const [c] = run(bin(), ['check'], [{ doc: fixtureFigure(f), look: planted }]);
      const missing = issuesOf(c!).filter((i) => i.code === 'text.glyph_missing' && i.severity === 'error');
      if (c!['ok'] !== false) problems.push(`${f.script}: check accepts the fixture without ${face}: ${shown(c)}`);
      const named = missing.filter((i) => i.ids.includes('text') && i.actual['item'] === 'text').map((i) => String(i.actual['grapheme']));
      for (const g of orphaned) if (!named.includes(g)) problems.push(`${f.script}: without ${face}, text.glyph_missing doesn't name the item and ${JSON.stringify(g)}; it names ${shown(named)}`);
      for (const g of named) if (!graphemes(f.text).includes(g)) problems.push(`${f.script}: text.glyph_missing names ${JSON.stringify(g)}, not a grapheme of ${JSON.stringify(f.text)}`);
      const [r] = run(bin(), ['raster'], [drawLine(dir, fixtureFigure(f), planted)]);
      if (r!['ok'] !== false || r!['code'] !== 'text.glyph_missing') problems.push(`${f.script}: raster without ${face} answers ${shown(r)}, not a text.glyph_missing refusal`);
    }
    expect(problems).toEqual([]);
  }, TIMEOUT);
});
