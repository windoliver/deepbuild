import { describe, expect, it } from 'vitest';
import { benchmark, fiveTimedRuns, judgeTimed, runArm, skipOffMac, type Obj } from './helpers.ts';

function rawOf(arm: Obj, key: string): number {
  return ((arm['raw'] as Obj)[key] as number);
}

describe('#1477 our table at 100,000 rows of 8 columns', () => {
  it('#1477.97f5d7c9 scrolled for 8 s in the real window, our table keeps update p99 within 4 ms and at most 200 allocations a frame, net of the blank arm', async (ctx) => {
    skipOffMac(ctx);
    const allocations: number[] = [];
    const timed = await fiveTimedRuns(() => {
      const blank = runArm('blank');
      const ours = runArm('ours');
      for (const arm of [blank, ours]) if (arm['status'] !== 'measured') ctx.skip(`INCONCLUSIVE: the ${arm['arm']} arm didn't measure: ${JSON.stringify(arm['reason'] ?? arm['status'])}`);
      expect([ours['rows'], ours['columns'], ours['seconds'], ours['window']], 'the arm is 100,000 rows of 8 columns for 8 s in a 1,200 × 700 window').toEqual([100_000, 8, 8, [1200, 700]]);
      allocations.push(rawOf(ours, 'allocations_per_frame') - rawOf(blank, 'allocations_per_frame'));
      return rawOf(ours, 'p99_ms') - rawOf(blank, 'p99_ms');
    });
    const counted = benchmark.judgeCount({ limit: 200, runs: allocations });
    const told = `allocations a frame net of the blank arm in five runs: ${allocations.map((n) => n.toFixed(1)).join(', ')} against 200: ${counted.status}`;
    expect(counted.status, told).not.toBe('FAIL');
    if (counted.status !== 'PASS') ctx.skip(`INCONCLUSIVE: ${told}`);
    judgeTimed(ctx, 'update p99 in ms net of the blank arm', 4, timed);
  },
  // deadline: the bench build and ten arms of about 10 s each, run one after another
  3_000_000);
});
