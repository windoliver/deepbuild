import { describe, expect, it } from 'vitest';
import type { StatedTable } from '../../../packages/checks-numbers/src/index.ts';
import { anyNames, BUILD, judgeTable, OTHER_BUILD, ratioTable, reasonsAt, replaceCell, replaceRunCell, SPEEDUP, TEN_RATIOS } from './helpers.ts';

const ROW = 'scene-03';

describe('a ratio needs both sides on the build the header names', () => {
  it('a ratio whose two sides carry different build hashes is INCONCLUSIVE, naming both hashes', async () => {
    const { table, run } = ratioTable(SPEEDUP, TEN_RATIOS);
    const over = run.cells.find((c) => c.row === ROW && c.column === SPEEDUP.over)!;
    const result = await judgeTable(table, replaceRunCell(run, { ...over, build: OTHER_BUILD }));
    expect(result.verdict).toBe('INCONCLUSIVE');
    expect(anyNames(reasonsAt(result, 'INCONCLUSIVE'), BUILD, OTHER_BUILD)).toBe(true);
  });

  it('the same cell marked carried from the other build, with no ratio, passes', async () => {
    const { table, run } = ratioTable(SPEEDUP, TEN_RATIOS);
    const over = table.cells.find((c) => c.row === ROW && c.column === SPEEDUP.over)!;
    const noRatio: StatedTable = {
      ...table,
      plan: { ...table.plan, columns: table.plan.columns.filter((c) => c.kind !== 'ratio') },
      cells: table.cells.filter((c) => c.column !== SPEEDUP.ratio),
    };
    const carried = replaceCell(noRatio, { row: ROW, column: SPEEDUP.over, kind: 'carried', printed: over.printed, build: OTHER_BUILD });
    const result = await judgeTable(carried, { ...run, cells: run.cells.filter((c) => !(c.row === ROW && c.column === SPEEDUP.over)) });
    expect(result.verdict).toBe('PASS');
  });
});
