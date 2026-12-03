import { describe, expect, it } from 'vitest';
import { checkTable, type RunCell, type RunFile, type StatedCell, type StatedTable } from '../src/index.js';

const BUILD = 'sha256:aaaa';
const ROWS = ['scene-1', 'scene-2'];
const ran = (row: string, column: string, repeats: number[], more: Partial<RunCell> = {}): RunCell => ({ row, column, build: BUILD, settings: 'settings-1', repeats, ...more });
const cell = (row: string, column: string, printed: string, more: Partial<StatedCell> = {}): StatedCell => ({ row, column, kind: 'measured', printed, ...more });

function table(more: Partial<StatedTable> = {}): StatedTable {
  return {
    build: BUILD,
    plan: { rows: ROWS, columns: [{ name: 'ours', kind: 'measured' }, { name: 'base', kind: 'measured' }, { name: 'speedup', kind: 'ratio', ratio: { over: 'base', under: 'ours' } }] },
    cells: [cell('scene-1', 'ours', '1.0 s'), cell('scene-1', 'base', '2.0 s'), cell('scene-1', 'speedup', '2.00×'), cell('scene-2', 'ours', '1.0 s'), cell('scene-2', 'base', '3.0 s'), cell('scene-2', 'speedup', '3.00×')],
    ...more,
  };
}
const run = (cells: RunCell[] = [ran('scene-1', 'ours', [1, 1, 1]), ran('scene-1', 'base', [2, 2, 2]), ran('scene-2', 'ours', [1, 1, 1]), ran('scene-2', 'base', [3, 3, 3])]): RunFile => ({ cells });
const named = (r: ReturnType<typeof checkTable>, ...names: string[]): boolean => r.findings.some((f) => names.every((n) => f.reason.includes(n)));

describe('a stated table judged as one set against its plan', () => {
  it('passes a table whose every planned cell ran and whose summaries match its measured ratios', () => {
    const r = checkTable(table({ summaries: [{ column: 'speedup', printed: '2–3×' }, { column: 'speedup', printed: '2 of 2' }] }), run());
    expect([r.verdict, r.findings]).toEqual(['PASS', []]);
  });

  it('is BLOCKED naming a planned cell the table states no kind for', () => {
    const r = checkTable(table({ cells: table().cells.filter((c) => !(c.row === 'scene-2' && c.column === 'base')) }), run());
    expect(r.verdict).toBe('BLOCKED');
    expect(named(r, 'scene-2', 'base')).toBe(true);
  });

  it('reads a ratio with a side under other settings as INCONCLUSIVE naming both settings records', () => {
    const r = checkTable(table(), run([ran('scene-1', 'ours', [1]), ran('scene-1', 'base', [2], { settings: 'settings-2' }), ran('scene-2', 'ours', [1]), ran('scene-2', 'base', [3])]));
    expect(r.verdict).toBe('INCONCLUSIVE');
    expect(named(r, 'scene-1', 'settings-1', 'settings-2')).toBe(true);
  });

  it('reads a ratio fed by a projected side as INVALID, never as measured', () => {
    const r = checkTable(table(), run([ran('scene-1', 'ours', [1], { projected: { sampled: 8, scale: 240 } }), ran('scene-1', 'base', [2]), ran('scene-2', 'ours', [1]), ran('scene-2', 'base', [3])]));
    expect(r.verdict).toBe('FAIL');
    expect(r.findings.some((f) => f.verdict === 'INVALID' && f.reason.includes('scene-1') && f.reason.includes('speedup'))).toBe(true);
  });

  it('reads a carried cell that names no build as INVALID naming it', () => {
    const cells = table().cells.map((c) => (c.row === 'scene-2' && c.column === 'base' ? { ...c, kind: 'carried' as const } : c));
    const r = checkTable(table({ cells: cells.map((c) => (c.row === 'scene-2' && c.column === 'speedup' ? { ...c, printed: '—' } : c)) }), run());
    expect(r.verdict).toBe('INVALID');
    expect(named(r, 'scene-2', 'base')).toBe(true);
  });

  it('fails a stated spread that is not the repeats\' observed minimum and maximum', () => {
    const cells = table().cells.map((c) => (c.row === 'scene-1' && c.column === 'base' ? { ...c, n: 3, spread: { min: '1.9', max: '2.0' } } : c));
    const r = checkTable(table({ cells }), run([ran('scene-1', 'ours', [1]), ran('scene-1', 'base', [2, 2.2, 2.4]), ran('scene-2', 'ours', [1]), ran('scene-2', 'base', [3])]));
    expect(r.verdict).toBe('FAIL');
    expect(named(r, 'scene-1', 'base', '1.9')).toBe(true);
  });

  it('fails a "k of N" summary that counts more measured rows than ran', () => {
    const r = checkTable(table({ summaries: [{ column: 'speedup', printed: '2 of 2' }] }), run([ran('scene-1', 'ours', [1]), ran('scene-1', 'base', [2]), ran('scene-2', 'ours', [1]), ran('scene-2', 'base', [3], { build: 'sha256:bbbb' })]));
    expect(named(r, '2 of 2', '1 of 2')).toBe(true);
  });
});
