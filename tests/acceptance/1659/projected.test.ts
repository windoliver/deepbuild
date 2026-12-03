import { describe, expect, it } from 'vitest';
import type { RunFile, StatedTable, TableColumn } from '../../../packages/checks-numbers/src/index.ts';
import { anyNames, BUILD, judgeTable, reasonsAt, seconds, SETTINGS } from './helpers.ts';

const ROW = 'trailer';
const SAMPLED_REPEATS = [0.4, 0.41, 0.42];

const movieTable = (column: TableColumn): { table: StatedTable; run: RunFile } => ({
  table: {
    build: BUILD,
    plan: { rows: [ROW], columns: [column] },
    cells: [{ row: ROW, column: column.name, kind: 'projected', printed: seconds(0.41 * 240), leavesOut: ['startup', 'encoding', 'loading'] }],
  },
  run: {
    cells: [{ row: ROW, column: column.name, build: BUILD, settings: SETTINGS, repeats: SAMPLED_REPEATS, projected: { sampled: 8, scale: 240 } }],
  },
});

describe('a projected number sits in a projected column and says what it leaves out', () => {
  it('a movie time projected from 8 sampled frames × 240 and printed in a measured column fails, naming the cell', async () => {
    const { table, run } = movieTable({ name: 'movie time', kind: 'measured' });
    const result = await judgeTable(table, run);
    expect(result.verdict).toBe('FAIL');
    expect(anyNames(reasonsAt(result, 'FAIL'), ROW, 'movie time')).toBe(true);
  });

  it('the same movie time printed in a projected column with what it leaves out passes as a reading', async () => {
    const { table, run } = movieTable({ name: 'movie time (projected)', kind: 'projected' });
    const result = await judgeTable(table, run);
    expect(result.verdict).toBe('PASS');
    expect(result.lines.some((l) => l.includes('reading'))).toBe(true);
  });
});
