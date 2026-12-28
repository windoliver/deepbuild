import { describe, expect, it } from 'vitest';
import { MACHINE, TIMEOUT, atOnceOf, differingRuns, openStage, platformerInput, playtest, shown, twentyRunsJudged, type Result } from './helpers.ts';

interface Twenty { r: Result; most: number; bound: number }
const played = new Map<string, Promise<Twenty>>();
function twentyRunsOn(machine: keyof typeof MACHINE, plant?: string): Promise<Twenty> {
  const key = `${machine}:${plant ?? ''}`;
  if (!played.has(key)) {
    played.set(key, (async () => {
      const s = await openStage(MACHINE[machine], plant);
      const r = await playtest(s, await platformerInput());
      return { r, most: s.most, bound: s.bound };
    })());
  }
  return played.get(key)!;
}

describe('twenty runs of the fixture platformer give the same results at one, four and twenty at once', () => {
  it('one, four and twenty at once each play at the count granted and give the same twenty tracks, outcomes and replay hashes', async () => {
    const one = await twentyRunsOn('one');
    const four = await twentyRunsOn('four');
    const twenty = await twentyRunsOn('twenty');
    for (const [{ r, most, bound }, count] of [[one, 1], [four, 4], [twenty, 20]] as const) {
      expect(bound, 'the lease grants the count its machine allows').toBe(count);
      expect(atOnceOf(r), `the result names the count granted: ${shown(r)}`).toBe(count);
      expect(most, 'as many plays ran at once as were granted').toBe(count);
      twentyRunsJudged(r);
    }
    expect(differingRuns(one.r, four.r)).toEqual([]);
    expect(differingRuns(one.r, twenty.r)).toEqual([]);
  }, TIMEOUT);

  it('a planted run that seeds from its replica index gives another track at twenty and fails, naming the run', async () => {
    const one = await twentyRunsOn('one');
    const planted = await twentyRunsOn('twenty', 'run-seeds-from-replica-index');
    const differing = differingRuns(one.r, planted.r);
    expect(differing.length, 'the planted run gives another track at twenty').toBeGreaterThan(0);
    expect(differing.join('\n')).toMatch(/bot 0 run \d+: track/);
  }, TIMEOUT);
});
