import { describe, expect, it } from 'vitest';
import type { StatedTable } from '../../../packages/checks-numbers/src/index.ts';
import { anyNames, judgeTable, ratioTable, reasonsAt, replaceCell, SPEEDUP, TEN_RATIOS, withoutRunRow } from './helpers.ts';

const MISSING = 'scene-07';

const withRowUnrun = (table: StatedTable, ratioPrinted: string): StatedTable =>
  [
    { row: MISSING, column: SPEEDUP.under, kind: 'measured' as const, printed: '—' },
    { row: MISSING, column: SPEEDUP.over, kind: 'measured' as const, printed: '—' },
    { row: MISSING, column: SPEEDUP.ratio, kind: 'measured' as const, printed: ratioPrinted },
  ].reduce(replaceCell, table);

describe('every planned cell is accounted for', () => {
  it('a 10-row table whose run file holds all 10 rows passes', async () => {
    const { table, run } = ratioTable(SPEEDUP, TEN_RATIOS);
    expect((await judgeTable(table, run)).verdict).toBe('PASS');
  });

  it('a table with 10 planned rows whose run file holds 9 is BLOCKED, naming the missing row', async () => {
    const { table, run } = ratioTable(SPEEDUP, TEN_RATIOS);
    const result = await judgeTable(withRowUnrun(table, '—'), withoutRunRow(run, MISSING));
    expect(result.verdict).toBe('BLOCKED');
    expect(anyNames(reasonsAt(result, 'BLOCKED'), MISSING)).toBe(true);
  });

  it('the same table printing "1.2× faster" in the missing row with no run behind it is INVALID, naming the cell', async () => {
    const { table, run } = ratioTable(SPEEDUP, TEN_RATIOS);
    const result = await judgeTable(withRowUnrun(table, '1.2× faster'), withoutRunRow(run, MISSING));
    expect(result.verdict).toBe('INVALID');
    expect(anyNames(reasonsAt(result, 'INVALID'), MISSING, SPEEDUP.ratio)).toBe(true);
  });
});
