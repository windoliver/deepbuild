import { describe, expect, it } from 'vitest';
import { AC, OVAL_GATES, OVAL_START, RATE, RUNS, SEED, SPAN_S, STUCK, driver, gateGoal, vehicleIface } from './fixtures.ts';
import { TIMEOUT, expectFailed, failureIn, keep, lapsOf, playtest, positions, prebuild, runsOf, shown, stage } from './helpers.ts';

prebuild();

const GOAL = 'three_laps';
const input = (piece: string): Record<string, unknown> => ({
  piece, play: vehicleIface(OVAL_GATES), bots: [driver(0.8)], runs: RUNS, seed: SEED, span: SPAN_S, stuck: STUCK, goals: [gateGoal(GOAL, 3)],
});

describe('#923 criterion 1: a driver finishes three laps of the fixture oval', () => {
  it(`AC1 ${AC[1]} a grip_use 0.8 driver completes three laps through the 8 gates in order in 20 of 20 seeded runs within 120 s`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.pool.log.length;
    const r = await playtest(s, input(at));
    expect(r.outcome, `the three-lap playtest passes: ${shown(r)}`).toBe('passed');
    expect(r.failures, shown(r)).toEqual([]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.map((x) => x.i), 'each of the 20 seeded runs was played by the driver').toEqual(Array.from({ length: RUNS }, (_, i) => i));
    for (const run of runs) {
      const laps = lapsOf(positions(run.reply), OVAL_GATES);
      expect(laps.ends.length, `run ${run.i} (seed ${run.seed}) passes all 8 gates in order three times`).toBeGreaterThanOrEqual(3);
      expect(laps.ends[2]!, `run ${run.i} ends its third lap within ${SPAN_S} s`).toBeLessThanOrEqual(SPAN_S * RATE);
    }
  }, TIMEOUT);

  it(`AC1 ${AC[1]} a planted piece that ignores steer leaves every run stuck, each failure naming the last gate passed`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES, ignoresSteer: true });
    const from = s.pool.log.length;
    const r = await playtest(s, input(at));
    expectFailed(r, 'the steer-blind piece');
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, 'every seeded run was played').toBe(RUNS);
    for (const run of runs) {
      const laps = lapsOf(positions(run.reply), OVAL_GATES);
      expect(laps.ends, `run ${run.i} finishes no lap`).toEqual([]);
      expect(laps.last, `run ${run.i} passed at least one gate before sticking`).not.toBeNull();
      expect(failureIn(r, `bot 0 run ${run.i}`, 'playtest.stuck', [laps.last!]), `run ${run.i} fails playtest.stuck naming ${laps.last}: ${shown(r)}`).toBeDefined();
    }
  }, TIMEOUT);
});
