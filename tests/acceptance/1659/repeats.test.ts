import { describe, expect, it } from 'vitest';
import type { RunFile, StatedCell, StatedTable } from '../../../packages/checks-numbers/src/index.ts';
import { anyNames, BUILD, judgeTable, measuredPair, reasonsAt } from './helpers.ts';

const ROW = 'scene-01';
const COLUMN = 'ours';

const oneCellTable = (cell: StatedCell, repeats: number[]): { table: StatedTable; run: RunFile } => ({
  table: { build: BUILD, plan: { rows: [ROW], columns: [{ name: COLUMN, kind: 'measured' }] }, cells: [cell] },
  run: { cells: [{ ...measuredPair(ROW, COLUMN, [10]).run, repeats }] },
});

const FOUR_REPEATS = [9.8, 10, 10, 10.2];

describe('a stated n equals the timed repeats in the run file', () => {
  it('a cell stating n = 4 whose run file holds 4 timed repeats passes', async () => {
    const { cell } = measuredPair(ROW, COLUMN, FOUR_REPEATS);
    const { table, run } = oneCellTable(cell, FOUR_REPEATS);
    expect((await judgeTable(table, run)).verdict).toBe('PASS');
  });

  it('a cell stating n = 5 whose run file holds 4 timed repeats fails, naming the cell', async () => {
    const { cell } = measuredPair(ROW, COLUMN, FOUR_REPEATS);
    const { table, run } = oneCellTable({ ...cell, n: 5 }, FOUR_REPEATS);
    const result = await judgeTable(table, run);
    expect(result.verdict).toBe('FAIL');
    expect(anyNames(reasonsAt(result, 'FAIL'), ROW, COLUMN)).toBe(true);
  });

  it('a cell stating n = 0 is INVALID, naming the cell', async () => {
    const { table, run } = oneCellTable({ row: ROW, column: COLUMN, kind: 'measured', printed: '10.00 s', n: 0 }, []);
    const result = await judgeTable(table, run);
    expect(result.verdict).toBe('INVALID');
    expect(anyNames(reasonsAt(result, 'INVALID'), ROW, COLUMN)).toBe(true);
  });
});
