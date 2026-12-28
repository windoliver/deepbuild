import { describe, expect, it } from 'vitest';
import {
  Driver, MS, SEC, at, cellReading, corpus, expectedCells, feedOf, firstCellMismatch, gridOf, openCall, terminalWorld, useOut, useShow,
  type Fixture, type JsonObject,
} from './helpers.ts';

const show = useShow();
const out = useOut();
const T0 = 3 * SEC;
const STREAMS = corpus();
const REQUIRED = ['claude-code', 'codex', 'pi', 'editor-split', 'progress', 'mixed-text'];

function playedGrid(bin: string, f: Fixture): { grid: ReturnType<typeof gridOf>; cells: JsonObject[] } {
  const d = new Driver(bin, terminalWorld(out(), { screen: 'T1' }));
  const end = T0 + f.chunks.length * 10 * MS + SEC;
  const cellCalls: JsonObject[] = [];
  for (let y = 0; y < f.rows; y++) for (let x = 0; x < f.cols; x++) cellCalls.push(at('cell', end, { terminal: 'T1', x, y }));
  const r = d.step([openCall(SEC, 'T1', { panel: 'screen', cols: f.cols, rows: f.rows, feed: feedOf(f.chunks, T0, 10 * MS) }), at('cells', end, { terminal: 'T1' }), ...cellCalls], `stream ${f.stream}`);
  return { grid: gridOf(r[1], `stream ${f.stream}: the grid`), cells: r.slice(2) };
}

describe('AC1 a conformance corpus of byte streams ends with the expected grid for each, cell by cell with widths', () => {
  it('AC1 the corpus holds a stream for each of Claude Code, Codex and pi, an editor scrolling a split, a progress display and mixed Chinese, emoji and combining text, each with its expected grid', () => {
    expect(STREAMS.map((f) => f.stream).sort(), 'the corpus\'s streams').toEqual([...REQUIRED].sort());
    for (const f of STREAMS) {
      expect(f.expect.rows.length, `stream ${f.stream}: one expected row per screen row`).toBe(f.rows);
      f.expect.rows.forEach((row, y) => expectedCells(row, f.cols, `stream ${f.stream}: row ${y}`));
    }
  });

  for (const f of STREAMS) {
    it(`AC1 stream ${f.stream} ends with its expected grid, every cell's grapheme and width, its cursor and its screen; the first cell that differs is named with the stream`, () => {
      const played = playedGrid(show(), f);
      const want = f.expect.rows.map((row, y) => expectedCells(row, f.cols, `stream ${f.stream}: row ${y}`));
      const mismatch = firstCellMismatch(`stream ${f.stream}`, want, (x, y) => cellReading(played.cells[y * f.cols + x], `stream ${f.stream}: cell (${x}, ${y})`));
      if (mismatch !== null) expect.fail(mismatch);
      expect(played.grid.text, `stream ${f.stream}: the rows' text`).toEqual(f.expect.rows.map((r) => r.text));
      expect([played.grid.cursor.x, played.grid.cursor.y], `stream ${f.stream}: the cursor`).toEqual([f.expect.cursor.x, f.expect.cursor.y]);
      expect(played.grid.modes['alt_screen'], `stream ${f.stream}: the alternate screen`).toBe(f.expect.alt_screen);
      if (f.expect.history !== null) expect(played.grid.history, `stream ${f.stream}: rows in the scrollback`).toBe(f.expect.history);
      const missing = played.cells.findIndex((c) => typeof c['w'] !== 'number' || typeof c['continuation'] !== 'boolean');
      expect(missing === -1 ? null : `stream ${f.stream}: cell (${missing % f.cols}, ${Math.floor(missing / f.cols)}) carries no width (w, continuation)`, 'every cell carries its width').toBeNull();
    }, 900_000);
  }
});
