import { describe, expect, test } from 'vitest';
import { AC, OVAL_GATES, OVAL_START, RATE, RUNS, SEED, SPAN_S, STUCK, driver, gateGoal, vehicleIface } from './fixtures.ts';
import { TIMEOUT, buildAll, isDriver, keep, lapsOf, playtest, positions, prebuild, runsOf, shown, stage, word } from './helpers.ts';

prebuild(buildAll);

const GOAL = 'three_laps';
const input = (at: string) => ({
  piece: at, seed: SEED, runs: RUNS, span: SPAN_S, stuck: STUCK, play: vehicleIface(OVAL_GATES),
  goals: [gateGoal(GOAL, 3)], bots: [driver({ grip_use: 0.8 })],
});

describe('#923 three laps of the oval', () => {
  test(`AC1 ${AC[1]} a driver at grip_use 0.8 completes three laps of the oval in 20 of 20 seeded runs within the 120 s span`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.plays.length;
    const r = await playtest(s, input(at));
    expect(r.outcome, shown(r)).toBe('passed');
    expect(r.testsRun, shown(r)).toBe(RUNS);
    const runs = runsOf(s, at, from, RUNS, isDriver(0.8));
    expect(runs.map((x) => x.i), 'every one of the 20 seeded runs played in a replica').toEqual(Array.from({ length: RUNS }, (_, i) => i));
    for (const run of runs) {
      const laps = lapsOf(positions(run.reply), OVAL_GATES);
      expect(laps.ends.length, `run ${run.i} (seed ${run.seed}) passes the 8 gates in order three times`).toBeGreaterThanOrEqual(3);
      expect(laps.ends[2]! / RATE, `run ${run.i} ends its third lap within ${SPAN_S} s`).toBeLessThanOrEqual(SPAN_S);
    }
  }, TIMEOUT);

  test(`AC1 ${AC[1]} a planted piece that ignores steer leaves every run stuck, naming the last gate passed`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES, ignoresSteer: true });
    const from = s.plays.length;
    const r = await playtest(s, input(at));
    expect(r.outcome, shown(r)).toBe('failed');
    const stuck = r.failures.filter((f) => f.message.startsWith('playtest.stuck'));
    expect(stuck.length, `every run is stuck: ${shown(r)}`).toBe(RUNS);
    const runs = runsOf(s, at, from, RUNS, isDriver(0.8));
    expect(runs.length, 'every seeded run played in a replica').toBe(RUNS);
    for (const run of runs) {
      const laps = lapsOf(positions(run.reply), OVAL_GATES);
      expect(laps.ends, `run ${run.i} finishes no lap`).toEqual([]);
      expect(laps.last, `run ${run.i} passed at least one gate before it stuck`).not.toBeNull();
      expect(stuck.some((f) => word(laps.last!).test(f.message)), `a stuck failure names ${laps.last}, the last gate run ${run.i} passed: ${shown(r)}`).toBe(true);
    }
  }, TIMEOUT);
});
