import { describe, expect, it } from 'vitest';
import { anyNames, judgeTable, ratioTable, reasonsAt, sceneName, SPEEDUP, TEN_RATIOS } from './helpers.ts';

const summarised = (printed: string) => {
  const { table, run } = ratioTable(SPEEDUP, TEN_RATIOS);
  return { table: { ...table, summaries: [{ column: SPEEDUP.ratio, printed }] }, run };
};

describe('a prose summary equals what the measured cells give', () => {
  it('a summary "1.14–2.32×" over measured ratios from 1.14 to 2.32 passes', async () => {
    const { table, run } = summarised('1.14–2.32×');
    expect((await judgeTable(table, run)).verdict).toBe('PASS');
  });

  it('a planted summary "1.4–2.3×" over the same rows fails, naming the 1.14 row', async () => {
    const { table, run } = summarised('1.4–2.3×');
    const result = await judgeTable(table, run);
    expect(result.verdict).toBe('FAIL');
    expect(anyNames(reasonsAt(result, 'FAIL'), sceneName(TEN_RATIOS.indexOf(114)))).toBe(true);
  });
});
