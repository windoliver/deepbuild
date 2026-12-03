import type { RunFile, StatedTable, TableResult } from '../../../packages/checks-numbers/src/index.ts';

type Numbers = typeof import('../../../packages/checks-numbers/src/index.ts');
const numbers = (): Promise<Numbers> => import('../../../packages/checks-numbers/src/index.ts');

export const BUILD = 'b7c1e04f9a2d36e85c0b4f71a9d2e3c6f8a05b1d47e92c3a6f0d8b5e1c4a7f29';
export const ROW = 'classroom';
export const COLUMN = 'render';

export const FIVE_REPEATS = [9.8, 9.85, 9.9, 9.95, 10.0];
export const FOUR_REPEATS = [9.8, 9.9, 9.9, 10.0];

export function tableStating(n: number): StatedTable {
  return {
    build: BUILD,
    plan: { rows: [ROW], columns: [{ name: COLUMN, kind: 'measured' }] },
    cells: [{ row: ROW, column: COLUMN, kind: 'measured', printed: '9.90 s', n, spread: { min: '9.80 s', max: '10.00 s' } }],
  };
}

export function runHolding(repeats: number[]): RunFile {
  return { cells: [{ row: ROW, column: COLUMN, build: BUILD, settings: 'settings-1', repeats }] };
}

export async function judgeTable(table: StatedTable, run: RunFile): Promise<TableResult> {
  return (await numbers()).checkTable(table, run);
}

export function namesTheCell(result: TableResult, verdict: TableResult['verdict']): boolean {
  return result.findings.some((f) => f.verdict === verdict && f.reason.includes(ROW) && f.reason.includes(COLUMN));
}
