import { createHash } from 'node:crypto';
import type { RunCell, RunFile, StatedCell, StatedTable, TableResult } from '../../../packages/checks-numbers/src/index.ts';

type Numbers = typeof import('../../../packages/checks-numbers/src/index.ts');
const numbers = (): Promise<Numbers> => import('../../../packages/checks-numbers/src/index.ts');

export async function judgeTable(table: StatedTable, run: RunFile): Promise<TableResult> {
  return (await numbers()).checkTable(table, run);
}

export const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex');
export const BUILD = hashOf('the release build the header names');
export const OTHER_BUILD = hashOf('an older build');
export const SETTINGS = 'settings-record-1';
export const TEN_RATIOS = [114, 130, 145, 160, 175, 190, 200, 210, 220, 232];

export const sceneName = (index: number): string => `scene-${String(index + 1).padStart(2, '0')}`;
export const seconds = (value: number): string => `${value.toFixed(2)} s`;
export const timesFaster = (hundredths: number): string => `${(hundredths / 100).toFixed(2)}× faster`;
export const repeatsAround = (median: number): number[] => [median - 0.2, median, median + 0.2];

function medianOf(repeats: number[]): number {
  const sorted = [...repeats].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function measuredPair(row: string, column: string, repeats: number[], build = BUILD): { cell: StatedCell; run: RunCell } {
  return {
    cell: {
      row, column, kind: 'measured', printed: seconds(medianOf(repeats)), n: repeats.length,
      spread: { min: seconds(Math.min(...repeats)), max: seconds(Math.max(...repeats)) },
    },
    run: { row, column, build, settings: SETTINGS, repeats },
  };
}

export interface RatioSides { under: string; over: string; ratio: string; tool?: string }
export const SPEEDUP: RatioSides = { under: 'ours', over: 'baseline', ratio: 'speedup' };
export const AGAINST_OTHER_TOOL: RatioSides = { under: 'ours', over: 'other tool', ratio: 'vs other tool', tool: 'othertool' };

export function ratioTable(sides: RatioSides, hundredths: number[]): { table: StatedTable; run: RunFile } {
  const rows = hundredths.map((_, i) => sceneName(i));
  const cells: StatedCell[] = [];
  const runCells: RunCell[] = [];
  hundredths.forEach((h, i) => {
    const under = measuredPair(rows[i]!, sides.under, repeatsAround(10));
    const over = measuredPair(rows[i]!, sides.over, repeatsAround(h / 10));
    cells.push(under.cell, over.cell, { row: rows[i]!, column: sides.ratio, kind: 'measured', printed: timesFaster(h) });
    runCells.push(under.run, over.run);
  });
  const ratio = sides.tool ? { over: sides.over, under: sides.under, tool: sides.tool } : { over: sides.over, under: sides.under };
  return {
    table: {
      build: BUILD,
      plan: {
        rows,
        columns: [
          { name: sides.under, kind: 'measured' },
          { name: sides.over, kind: 'measured' },
          { name: sides.ratio, kind: 'ratio', ratio },
        ],
      },
      cells,
    },
    run: { cells: runCells },
  };
}

export const replaceCell = (table: StatedTable, cell: StatedCell): StatedTable => ({
  ...table,
  cells: table.cells.map((c) => (c.row === cell.row && c.column === cell.column ? cell : c)),
});

export const withoutRunRow = (run: RunFile, row: string): RunFile => ({ ...run, cells: run.cells.filter((c) => c.row !== row) });

export const replaceRunCell = (run: RunFile, cell: RunCell): RunFile => ({
  ...run,
  cells: run.cells.map((c) => (c.row === cell.row && c.column === cell.column ? cell : c)),
});

export const reasonsAt = (result: TableResult, verdict: TableResult['findings'][number]['verdict']): string[] =>
  result.findings.filter((f) => f.verdict === verdict).map((f) => f.reason);

export const anyNames = (texts: string[], ...names: string[]): boolean => texts.some((t) => names.every((n) => t.includes(n)));
