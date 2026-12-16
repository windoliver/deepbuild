import { describe, expect, it } from 'vitest';
import { AC, PLENTY_MB, TIMEOUT, logicBin, machineFor, mostAtOnce, platformerAt, prebuild, runsDiffering, runsOf, shown } from './stage.ts';

prebuild(() => { logicBin(); });

const FOUR_PERFORMANCE_CORES = { performanceCores: 4, freeMb: PLENTY_MB };

describe(`${AC[1]} the count of replicas at once changes no track, outcome or replay`, () => {
  it(`${AC[1]} twenty runs of the fixture platformer one, four and twenty at once give the same twenty tracks, outcomes and replay hashes`, async () => {
    const twenty = await platformerAt(machineFor(20));
    for (const n of [1, 4, 20]) {
      const { r, s } = await platformerAt(machineFor(n));
      expect(r.at_once, `the result names ${n} at once granted: ${shown(r)}`).toBe(n);
      expect(mostAtOnce(s.calls), `${n} replicas play at once, never more`).toBe(n);
      expect(runsDiffering(runsOf(r, `${n} at once`), runsOf(twenty.r, 'twenty at once')), `${n} at once against twenty at once`).toEqual([]);
    }
  }, TIMEOUT);

  it(`${AC[1]} a planted run that seeds from its replica's index gives another track at twenty and fails, naming the run`, async () => {
    const one = await platformerAt(machineFor(1));
    const planted = await platformerAt(machineFor(20), 'play-seeds-from-replica-index');
    const differing = runsDiffering(runsOf(planted.r, 'the planted twenty at once'), runsOf(one.r, 'one at once'));
    expect(differing.length, 'the planted run gives another track at twenty').toBeGreaterThan(0);
    expect(differing.some((d) => /^bot \d+ run \d+ .*differs in its track/.test(d)), `the failure names the run and its track: ${differing.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});

describe(`${AC[5]} four performance cores grant two`, () => {
  it(`${AC[5]} on a machine with four performance cores the lease grants two, and every result equals the twenty-at-once results by hash`, async () => {
    const twenty = await platformerAt(machineFor(20));
    const { r, s } = await platformerAt(FOUR_PERFORMANCE_CORES);
    expect(r.at_once, `the result names two at once granted: ${shown(r)}`).toBe(2);
    expect(mostAtOnce(s.calls), 'two replicas play at once, never more').toBe(2);
    expect(runsDiffering(runsOf(r, 'four performance cores'), runsOf(twenty.r, 'twenty at once')), 'four performance cores against twenty at once').toEqual([]);
  }, TIMEOUT);
});
