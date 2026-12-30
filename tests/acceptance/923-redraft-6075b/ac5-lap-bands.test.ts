import { describe, expect, it } from 'vitest';
import { AC, BANDS, OVAL_GATES, OVAL_START, RATE, RUNS, SEED, SPAN_S, STUCK, WANDER, driver, gateGoal, vehicleIface } from './fixtures.ts';
import { PLANTS, TIMEOUT, bestLap, expectFailed, failureIn, keep, lapsOf, median, playtest, positions, prebuild, runsOf, shown, stage, type Stage } from './helpers.ts';

prebuild();

const GOAL = 'three_laps';
const LEVELS = [BANDS.fast, BANDS.slow];
const input = (piece: string): Record<string, unknown> => ({
  piece, play: vehicleIface(OVAL_GATES), runs: RUNS, seed: SEED, span: SPAN_S, stuck: STUCK, goals: [gateGoal(GOAL, 3)],
  bots: LEVELS.map((l) => ({ ...driver(l.grip_use, WANDER), laps: { [GOAL]: { best: l.best, share: BANDS.share } } })),
});
const bestLaps = (s: Stage, at: string, from: number, grip: number): number[] => {
  const runs = runsOf(s, at, from, RUNS, grip);
  expect(runs.length, `each of the ${RUNS} runs of the grip_use ${grip} driver was played`).toBe(RUNS);
  return runs.map((run) => {
    const ends = lapsOf(positions(run.reply), OVAL_GATES).ends;
    expect(ends.length, `grip_use ${grip} run ${run.i} finishes at least one lap`).toBeGreaterThan(0);
    return bestLap(ends);
  });
};
const shareIn = (laps: readonly number[], [lo, hi]: [number, number]): number => laps.filter((t) => t >= lo && t <= hi).length / laps.length;

describe('#923 criterion 5: lap-time bands at two skill levels', () => {
  it(`AC5 ${AC[5]} with wander 0.5 m, 20 runs each at grip_use 0.8 and 0.5 put their best laps in [16.5, 20] s and [20, 25] s, and the 0.8 median is lower`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.pool.log.length;
    const r = await playtest(s, input(at));
    expect(r.outcome, `the two-level band playtest passes: ${shown(r)}`).toBe('passed');
    expect(r.failures, shown(r)).toEqual([]);
    const [fast, slow] = LEVELS.map((l) => bestLaps(s, at, from, l.grip_use)) as [number[], number[]];
    expect(shareIn(fast, BANDS.fast.best), `grip_use 0.8 best laps in [16.5, 20] s: ${fast.map((t) => t.toFixed(2)).join(', ')}`).toBeGreaterThanOrEqual(BANDS.share[0]);
    expect(shareIn(slow, BANDS.slow.best), `grip_use 0.5 best laps in [20, 25] s: ${slow.map((t) => t.toFixed(2)).join(', ')}`).toBeGreaterThanOrEqual(BANDS.share[0]);
    expect(median(fast), 'the 0.8 driver\'s median best lap is lower than the 0.5 driver\'s').toBeLessThan(median(slow));
  }, TIMEOUT);

  it(`AC5 ${AC[5]} a planted driver that ignores grip_use gives both levels one median and fails a band, naming it`, async () => {
    const s = await stage(PLANTS.ignoresGripUse);
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.pool.log.length;
    const r = await playtest(s, input(at));
    expectFailed(r, 'the grip-blind driver');
    const [fast, slow] = LEVELS.map((l) => bestLaps(s, at, from, l.grip_use)) as [number[], number[]];
    expect(Math.abs(median(fast) - median(slow)), `both levels share one median best lap: ${median(fast)} and ${median(slow)}`).toBeLessThanOrEqual(1 / RATE);
    const band = [0, 1].map((b) => failureIn(r, `bot ${b}`, 'playtest.band', [GOAL])).find((m) => m !== undefined);
    expect(band, `a level fails playtest.band in its bot's test, naming the band's goal ${GOAL}: ${shown(r)}`).toBeDefined();
  }, TIMEOUT);
});
