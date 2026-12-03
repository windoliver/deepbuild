import { describe, expect, it } from 'vitest';
import { AGAINST_OTHER_TOOL, anyNames, judgeTable, ratioTable, reasonsAt, sceneName } from './helpers.ts';

const TWICE = Array.from({ length: 10 }, () => 200);
const UNMET = [sceneName(1), sceneName(4), sceneName(8)];

describe('a ratio against another tool carries its quality condition or reads timing only', () => {
  it('a cross-tool ratio with no quality record reads "timing only"', async () => {
    const { table, run } = ratioTable(AGAINST_OTHER_TOOL, TWICE);
    const result = await judgeTable(table, run);
    expect(result.lines.some((l) => l.includes('timing only'))).toBe(true);
  });

  it('a planted claim "2× faster at equal quality" whose quality condition failed on 3 of 10 scenes fails, naming the three scenes', async () => {
    const { table, run } = ratioTable(AGAINST_OTHER_TOOL, TWICE);
    const quality = table.plan.rows.map((row) => ({ row, column: AGAINST_OTHER_TOOL.ratio, reference: 'perceptual-oracle', met: !UNMET.includes(row) }));
    const result = await judgeTable(
      { ...table, summaries: [{ column: AGAINST_OTHER_TOOL.ratio, printed: '2× faster at equal quality', equalQuality: true }] },
      { ...run, quality },
    );
    expect(result.verdict).toBe('FAIL');
    const reasons = reasonsAt(result, 'FAIL');
    for (const scene of UNMET) expect(anyNames(reasons, scene)).toBe(true);
  });
});
