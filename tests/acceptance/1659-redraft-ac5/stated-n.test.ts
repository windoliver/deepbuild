import { describe, expect, it } from 'vitest';
import { COLUMN, FIVE_REPEATS, FOUR_REPEATS, ROW, judgeTable, namesTheCell, runHolding, tableStating } from './helpers.ts';

describe('a cell states n and its spread, and n equals the timed repeats in the run file', () => {
  it('a cell stating n = 5 over a run file holding 5 timed repeats, its spread their minimum and maximum, passes', async () => {
    const result = await judgeTable(tableStating(5), runHolding(FIVE_REPEATS));
    expect(result.verdict).toBe('PASS');
    expect(result.findings).toEqual([]);
  });

  it('a cell stating n = 5 whose run file holds 4 timed repeats fails, naming the cell', async () => {
    const result = await judgeTable(tableStating(5), runHolding(FOUR_REPEATS));
    expect(result.verdict).toBe('FAIL');
    expect(namesTheCell(result, 'FAIL'), `a FAIL finding naming ${ROW} and ${COLUMN}`).toBe(true);
  });

  it('a cell stating n = 0, otherwise a complete measured cell over 5 timed repeats, is INVALID, naming the cell', async () => {
    const result = await judgeTable(tableStating(0), runHolding(FIVE_REPEATS));
    expect(result.verdict).toBe('INVALID');
    expect(namesTheCell(result, 'INVALID'), `an INVALID finding naming ${ROW} and ${COLUMN}`).toBe(true);
  });
});
