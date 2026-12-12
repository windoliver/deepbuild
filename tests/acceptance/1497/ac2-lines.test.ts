import { describe, expect, it } from 'vitest';
import { SIZE, TIMEOUT, draw, line, needsMac, page, scratch, shapedGlyphs, useBin, type Glyph, type Image, type JsonObject } from './helpers.ts';

const AC2 = '#1497.baa07d90 (AC2)';
const bin = useBin('deep-canvas-render');
const dir = scratch('ac2');

const TEXTS: { name: string; doc: JsonObject }[] = [
  { name: 'EEEE on two lines', doc: page('two-lines-1497', [80, 50], [{ id: 'label', text: 'EEEE\nEEEE', pos: [8.37, 6.1] }]) },
  {
    name: 'a list of two EEEE items with a 0.3 u gap',
    doc: page('two-items-1497', [80, 50], [{ id: 'label', text: 'EEEE\nEEEE', pos: [8.37, 6.1], params: { list: { marker: 'none', indent: 0, gap: 0.3 } } }]),
  },
];

function linesOf(glyphs: Glyph[]): Glyph[][] {
  const by = new Map<number, Glyph[]>();
  for (const g of glyphs) {
    const key = Math.round(g.pen[1] * 1000);
    by.set(key, [...(by.get(key) ?? []), g]);
  }
  return [...by.keys()].sort((a, b) => a - b).map((k) => by.get(k)!);
}

function crop(image: Image, x0: number, x1: number, y0: number, y1: number): number[] {
  const out: number[] = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) out.push(image.rgba[(y * image.width + x) * 4 + c]!);
  return out;
}

function lineProblems(image: Image, glyphs: Glyph[], zoom: number, what: string): string[] {
  const lines = linesOf(glyphs);
  if (lines.length !== 2) return [`${what}: the text shapes to ${lines.length} lines, not 2`];
  const [a, b] = lines as [Glyph[], Glyph[]];
  if (a.length !== b.length || a.some((g, k) => g.id !== b[k]!.id || Math.abs(g.pen[0] - b[k]!.pen[0]) > 1e-4)) return [`${what}: the two lines don't hold the same glyphs at the same horizontal pens`];
  const x0 = Math.floor(Math.min(...a.map((g) => g.pen[0])) * zoom) - 2;
  const x1 = Math.ceil(Math.max(...a.map((g) => g.pen[0] + g.advance)) * zoom) + 2;
  const rows = (l: Glyph[]): [number, number] => {
    const baseline = Math.round(l[0]!.pen[1] * zoom);
    return [baseline - Math.ceil(SIZE * zoom), baseline + Math.ceil(0.25 * SIZE * zoom)];
  };
  const [ay0, ay1] = rows(a);
  const [by0, by1] = rows(b);
  const first = crop(image, x0, x1, ay0, ay1);
  const second = crop(image, x0, x1, by0, by1);
  const differ = first.reduce((n, v, i) => n + (v !== second[i] ? 1 : 0), 0);
  if (first.every((v) => v === 0)) return [`${what}: the first line draws no ink`];
  if (differ === 0) return [];
  const k = first.findIndex((v, i) => v !== second[i]);
  const p = Math.floor(k / 3);
  const w = x1 - x0;
  return [`${what}: the second line's glyph bitmaps differ from the first's in ${differ} channel values; first at column ${x0 + (p % w)}, ${Math.floor(p / w)} rows into each line's band: ${first[k]} on line 1 (row ${ay0 + Math.floor(p / w)}), ${second[k]} on line 2 (row ${by0 + Math.floor(p / w)})`];
}

describe(`${AC2} every line of a text draws one glyph bitmap per horizontal phase`, () => {
  it(`${AC2} each line of EEEE on two lines, and of a two-item list with a 0.3 u gap, draws byte-identical glyph bitmaps for the same horizontal phase in the live frame, at scale 1 and at scale 2`, () => {
    needsMac();
    const problems: string[] = [];
    for (const zoom of [1, 2]) {
      for (const t of TEXTS) {
        const glyphs = shapedGlyphs(bin(), dir, t.doc, 'label', zoom);
        const [frame] = draw(bin(), 'render', [line(dir, t.doc, zoom)], t.name);
        problems.push(...lineProblems(frame!.image, glyphs, zoom, `${t.name} at scale ${zoom}`));
      }
    }
    expect(problems).toEqual([]);
  }, TIMEOUT);
});
