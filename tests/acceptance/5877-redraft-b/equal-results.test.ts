import { describe, expect, it } from 'vitest';
import { PLANTED_RUN, RUNS, differingRuns, machine, platformerInput, playtest, runHashes, shown, side, type Obj, type Reading, type Result } from './stage.ts';

const TIMEOUT = 5_400_000;
const PLENTY_MB = 64_000;

const played = new Map<string, Promise<{ bound: number; result: Result & Obj }>>();
function playedOn(name: string, reading: Reading): Promise<{ bound: number; result: Result & Obj }> {
  if (!played.has(name)) {
    played.set(name, (async () => {
      const m = await machine(reading);
      const result = await playtest(await side(m, `s-${name}`), await platformerInput());
      return { bound: m.bound, result };
    })());
  }
  return played.get(name)!;
}
const oneAtOnce = () => playedOn('one', { cores: 3, freeMb: PLENTY_MB });
const fourAtOnce = () => playedOn('four', { cores: 6, freeMb: PLENTY_MB });
const twentyAtOnce = () => playedOn('twenty', { cores: 22, freeMb: PLENTY_MB });

describe('twenty runs of the fixture platformer give the same tracks, outcomes and replays at any count at once', () => {
  it('one, four and twenty at once grant those counts and give the same twenty tracks, outcomes and replay hashes', async () => {
    const one = await oneAtOnce();
    const four = await fourAtOnce();
    const twenty = await twentyAtOnce();
    expect([one.bound, four.bound, twenty.bound]).toEqual([1, 4, 20]);
    expect([one.result['at_once'], four.result['at_once'], twenty.result['at_once']], `${shown(one.result)} || ${shown(four.result)} || ${shown(twenty.result)}`).toEqual([1, 4, 20]);
    const base = runHashes(one.result);
    expect(base.size, shown(one.result)).toBe(RUNS);
    expect(differingRuns(base, runHashes(four.result))).toEqual([]);
    expect(differingRuns(base, runHashes(twenty.result))).toEqual([]);
  }, TIMEOUT);

  it('a planted run that seeds from its replica index gives another track at twenty at once and fails, naming the run', async () => {
    const one = await oneAtOnce();
    const m = await machine({ cores: 22, freeMb: PLENTY_MB, plant: PLANTED_RUN });
    const planted = await playtest(await side(m, 's-planted'), await platformerInput());
    expect(planted['at_once'], shown(planted)).toBe(20);
    const differing = differingRuns(runHashes(one.result), runHashes(planted));
    expect(differing.length, shown(planted)).toBeGreaterThan(0);
    expect(differing[0]).toMatch(/^bot 0 run \d+$/);
  }, TIMEOUT);
});

describe('on a machine with four performance cores the lease grants two', () => {
  it('four performance cores grant two at once, and every result equals the twenty-at-once results by hash', async () => {
    const two = await playedOn('two', { cores: 4, freeMb: PLENTY_MB });
    expect(two.bound).toBe(2);
    expect(two.result['at_once'], shown(two.result)).toBe(2);
    const twenty = await twentyAtOnce();
    expect(runHashes(two.result).size, shown(two.result)).toBe(RUNS);
    expect(differingRuns(runHashes(twenty.result), runHashes(two.result))).toEqual([]);
  }, TIMEOUT);
});
