import { describe, expect, it } from 'vitest';
import { checkTable, type RunCell, type RunFile, type StatedCell, type StatedTable } from '../src/index.js';

const BUILD = 'sha256:aaaa';
const ran = (row: string, column: string, repeats: number[], more: Partial<RunCell> = {}): RunCell => ({ row, column, build: BUILD, settings: 'settings-1', repeats, ...more });
const RUN: RunCell[] = [ran('scene-1', 'ours', [1, 1, 1]), ran('scene-1', 'base', [2, 2.2, 2.4]), ran('scene-2', 'ours', [1, 1, 1]), ran('scene-2', 'base', [3, 3, 3])];
const timed = (r: RunCell): StatedCell => ({
  row: r.row, column: r.column, kind: 'measured', printed: `${r.repeats[1]!.toFixed(2)} s`, n: r.repeats.length,
  spread: { min: `${Math.min(...r.repeats).toFixed(2)} s`, max: `${Math.max(...r.repeats).toFixed(2)} s` },
});
const ratio = (row: string, printed: string): StatedCell => ({ row, column: 'speedup', kind: 'measured', printed });

function table(more: Partial<StatedTable> = {}): StatedTable {
  return {
    build: BUILD,
    plan: { rows: ['scene-1', 'scene-2'], columns: [{ name: 'ours', kind: 'measured' }, { name: 'base', kind: 'measured' }, { name: 'speedup', kind: 'ratio', ratio: { over: 'base', under: 'ours' } }] },
    cells: [...RUN.map(timed), ratio('scene-1', '2.20×'), ratio('scene-2', '3.00×')],
    ...more,
  };
}
const run = (cells: RunCell[] = RUN): RunFile => ({ cells });
const swap = (cells: StatedCell[], row: string, column: string, change: Partial<StatedCell>): StatedCell[] => cells.map((c) => (c.row === row && c.column === column ? { ...c, ...change } : c));
const swapRun = (row: string, column: string, change: Partial<RunCell>): RunFile => run(RUN.map((c) => (c.row === row && c.column === column ? { ...c, ...change } : c)));
const named = (r: ReturnType<typeof checkTable>, verdict: string, ...names: string[]): boolean => r.findings.some((f) => f.verdict === verdict && names.every((n) => f.reason.includes(n)));

describe('a stated table judged as one set against its plan', () => {
  it('passes a table whose every planned cell ran, with spreads printed in seconds, and whose summaries match its measured ratios', () => {
    const r = checkTable(table({ summaries: [{ column: 'speedup', printed: '2.2–3.0×' }, { column: 'speedup', printed: '2 of 2' }] }), run());
    expect([r.verdict, r.findings]).toEqual(['PASS', []]);
  });

  it('is BLOCKED naming a planned cell the table states no kind for', () => {
    const r = checkTable(table({ cells: table().cells.filter((c) => !(c.row === 'scene-2' && c.column === 'base')) }), run());
    expect(r.verdict).toBe('BLOCKED');
    expect(named(r, 'BLOCKED', 'scene-2', 'base')).toBe(true);
  });

  it('is INVALID naming a measured cell that states no n', () => {
    const cells = structuredClone(table().cells);
    delete cells.find((c) => c.row === 'scene-1' && c.column === 'ours')!.n;
    const r = checkTable(table({ cells }), run());
    expect(r.verdict).toBe('INVALID');
    expect(named(r, 'INVALID', 'scene-1', 'ours')).toBe(true);
  });

  it('is INVALID naming a measured cell that states n = 0 beside its spread', () => {
    const r = checkTable(table({ cells: swap(table().cells, 'scene-1', 'ours', { n: 0 }) }), run());
    expect(named(r, 'INVALID', 'scene-1', 'ours', 'n = 0')).toBe(true);
  });

  it('fails a printed ratio its measured sides don\'t give, naming the cell', () => {
    const r = checkTable(table({ cells: swap(table().cells, 'scene-2', 'speedup', { printed: '5.00×' }) }), run());
    expect(r.verdict).toBe('FAIL');
    expect(named(r, 'FAIL', 'scene-2', 'speedup', '3.00')).toBe(true);
  });

  it('fails a cell stated measured whose run failed, naming it', () => {
    const r = checkTable(table(), swapRun('scene-2', 'ours', { failed: true }));
    expect(named(r, 'FAIL', 'scene-2', 'ours')).toBe(true);
  });

  it('reads a ratio with a side under other settings as INCONCLUSIVE naming both settings records', () => {
    const r = checkTable(table(), swapRun('scene-1', 'base', { settings: 'settings-2' }));
    expect(r.verdict).toBe('INCONCLUSIVE');
    expect(named(r, 'INCONCLUSIVE', 'scene-1', 'settings-1', 'settings-2')).toBe(true);
  });

  it('reads a ratio fed by a projected side as INVALID, never as measured', () => {
    const r = checkTable(table(), swapRun('scene-1', 'ours', { projected: { sampled: 8, scale: 240 } }));
    expect(named(r, 'INVALID', 'scene-1', 'speedup')).toBe(true);
  });

  it('reads a carried cell that names no build as INVALID naming it', () => {
    const cells = swap(swap(table().cells, 'scene-2', 'base', { kind: 'carried' }), 'scene-2', 'speedup', { printed: '—' });
    const r = checkTable(table({ cells }), run());
    expect(r.verdict).toBe('INVALID');
    expect(named(r, 'INVALID', 'scene-2', 'base')).toBe(true);
  });

  it('fails a stated spread that is not the repeats\' observed minimum and maximum', () => {
    const r = checkTable(table({ cells: swap(table().cells, 'scene-1', 'base', { spread: { min: '1.90 s', max: '2.40 s' } }) }), run());
    expect(r.verdict).toBe('FAIL');
    expect(named(r, 'FAIL', 'scene-1', 'base', '1.90')).toBe(true);
  });

  it('fails a "k of N" summary that counts more measured rows than ran', () => {
    const r = checkTable(table({ summaries: [{ column: 'speedup', printed: '2 of 2' }] }), swapRun('scene-2', 'base', { build: 'sha256:bbbb' }));
    expect(named(r, 'FAIL', '2 of 2', '1 of 2')).toBe(true);
  });
});
