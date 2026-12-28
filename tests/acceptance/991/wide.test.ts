import { describe, expect, it } from 'vitest';
import {
  Driver, SEC, arr, at, cellReading, describeCell, glyphRows, graphemesOf, gridOf, num, obj, openCall, str, terminalWorld, useOut, useShow,
  type CellReading, type JsonObject,
} from './helpers.ts';

const show = useShow();
const out = useOut();
const T0 = 3 * SEC;
const LINE = '终端里的十个中文字符';
const CHARS = graphemesOf(LINE);
const TAIL = '|ok';
const PLANTED = 'cells_one_cell_wide';
const FEED = [{ at: T0, text: LINE }, { at: T0 + SEC, text: TAIL }];
const END = T0 + 2 * SEC;

const driver = (planted?: string): Driver => new Driver(show(), terminalWorld(out(), { screen: 'T1' }, planted));
const open = (): JsonObject => openCall(SEC, 'T1', { panel: 'screen', cols: 40, rows: 4, feed: FEED });

function columnProblems(cells: CellReading[], cursorAfterLine: number): string[] {
  const f: string[] = [];
  if (cursorAfterLine !== 20) f.push(`column ${cursorAfterLine}: the cursor stands here after the 10 characters, not at column 20`);
  for (let x = 0; x < 20; x++) {
    const c = cells[x]!;
    const ch = CHARS[x >> 1]!;
    if (x % 2 === 0) {
      if (c.g !== ch || c.w !== 2 || c.continuation !== false) f.push(`column ${x}: holds ${describeCell(c)}, where ${JSON.stringify(ch)} (w 2) belongs`);
    } else if (c.continuation !== true || c.g !== '') f.push(`column ${x}: holds ${describeCell(c)}, where the continuation of ${JSON.stringify(ch)} belongs`);
  }
  [...TAIL].forEach((ch, i) => {
    const c = cells[20 + i]!;
    if (c.g !== ch || c.w !== 1 || c.continuation !== false) f.push(`column ${20 + i}: holds ${describeCell(c)}, where ${JSON.stringify(ch)} (w 1) belongs`);
  });
  return f;
}

function readColumns(planted?: string): string[] {
  const calls = Array.from({ length: 24 }, (_, x) => at('cell', END, { terminal: 'T1', x, y: 0 }));
  const r = driver(planted).step([open(), at('cells', T0 + SEC / 2, { terminal: 'T1' }), ...calls], `the line's cells${planted ? ` (planted ${planted})` : ''}`);
  return columnProblems(r.slice(2).map((c, x) => cellReading(c, `cell (${x}, 0)`)), gridOf(r[1], 'the grid after the line').cursor.x);
}

function glyphProblems(planted?: string): string[] {
  const r = driver(planted).step([open(), at('cells', END, { terminal: 'T1' })], `the painter's glyphs${planted ? ` (planted ${planted})` : ''}`);
  const { cell, rows } = glyphRows(r[1], 'the grid');
  const row = rows[0] ?? [];
  const f: string[] = [];
  if (row.length !== CHARS.length + TAIL.length) f.push(`column 0: row 0 draws ${row.length} glyphs, not the ${CHARS.length + TAIL.length} of the line`);
  [...CHARS, ...TAIL].forEach((ch, i) => {
    const want = i < CHARS.length ? 2 * i : 20 + (i - CHARS.length);
    const g = row[i];
    if (!g) return;
    if (g.g !== ch || g.col !== want) f.push(`column ${g.col}: the glyph ${JSON.stringify(g.g)} sits here, where ${JSON.stringify(ch)} belongs on column ${want}`);
    else if (Math.abs(g.x - want * cell[0]) > 0.01) f.push(`column ${want}: the glyph ${JSON.stringify(ch)} is drawn at x ${g.x} px, not on its column's edge at ${want * cell[0]} px`);
  });
  return f;
}

function copyOf(from: [number, number], to: [number, number], planted?: string): string {
  const r = driver(planted).step([open(), { call: 'select', at: END, terminal: 'T1', from, to }], `a selection from ${String(from)} to ${String(to)}${planted ? ` (planted ${planted})` : ''}`);
  return str(obj(r[1], 'the selection')['copy'], 'the selection: copy');
}

function found(text: string, planted?: string): { x: number; y: number; cols: number }[] {
  const r = driver(planted).step([open(), { call: 'find', at: END, terminal: 'T1', text }], `a search for ${text}${planted ? ` (planted ${planted})` : ''}`);
  return arr(obj(r[1], 'the search')['found'], 'the search: found').map((v, i) => {
    const o = obj(v, `found[${i}]`);
    return { x: num(o['x'], 'found.x'), y: num(o['y'], 'found.y'), cols: num(o['cols'], 'found.cols') };
  });
}

describe('AC2 a line of 10 Chinese characters fills 20 columns, on even columns, copied once and found by search', () => {
  it('AC2 the 10 characters fill columns 0 to 19, each on an even column with width 2 and a continuation after it, and the text after them starts at column 20; a planted emulator that gives each one cell fails, naming the column', () => {
    expect(readColumns(), 'every column of the line').toEqual([]);
    const twin = readColumns(PLANTED);
    expect(twin.some((m) => /^column \d+: /.test(m)), `the planted ${PLANTED} fails, naming a column: ${JSON.stringify(twin.slice(0, 3))}`).toBe(true);
  });

  it('AC2 the painter places each of the 10 glyphs on its even grid column, at that column\'s left edge; the planted emulator fails, naming the column', () => {
    expect(glyphProblems(), 'every glyph of the line').toEqual([]);
    const twin = glyphProblems(PLANTED);
    expect(twin.some((m) => /^column \d+: /.test(m)), `the planted ${PLANTED} fails, naming a column: ${JSON.stringify(twin.slice(0, 3))}`).toBe(true);
  });

  it('AC2 a selection over columns 0 to 19 copies the 10 characters once and nothing else; under the planted emulator the same selection copies other text', () => {
    expect(copyOf([0, 0], [19, 0]), 'the selection over the 20 columns').toBe(LINE);
    expect(copyOf([0, 0], [39, 0]), 'the selection over the whole row').toBe(`${LINE}${TAIL}`);
    expect(copyOf([19, 0], [0, 0]), 'the same selection dragged backwards').toBe(LINE);
    expect(copyOf([0, 0], [19, 0], PLANTED), `the planted ${PLANTED} copies more than the 10 characters`).not.toBe(LINE);
  });

  it('AC2 search finds a word in the line at its columns; under the planted emulator the word is at another column, which the check names', () => {
    expect(found('中文'), 'the word 中文, the 7th and 8th characters').toEqual([{ x: 12, y: 0, cols: 4 }]);
    expect(found('十个'), 'the word 十个, the 5th and 6th characters').toEqual([{ x: 8, y: 0, cols: 4 }]);
    expect(found('ok'), 'the text after the line').toEqual([{ x: 21, y: 0, cols: 2 }]);
    const twin = found('中文', PLANTED);
    const named = twin.map((m) => `column ${m.x}: 中文 is found here, not at column 12`);
    expect(twin.length > 0 && twin.every((m) => m.x !== 12), `the planted ${PLANTED} fails, naming the column: ${JSON.stringify(named)}`).toBe(true);
  });
});
