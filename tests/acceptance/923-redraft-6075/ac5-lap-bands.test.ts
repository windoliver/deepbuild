import { describe, expect, test } from 'vitest';
import { AC, BANDS, OVAL_GATES, OVAL_START, RATE, RUNS, SEED, SPAN_S, STUCK, driver, gateGoal, vehicleIface } from './fixtures.ts';
import {
  PLANTS, TIMEOUT, bestLap, buildAll, failureOf, isDriver, keep, lapsOf, median, playtest, positions, prebuild, runsOf, shown, stage, type Stage,
} from './helpers.ts';

prebuild(buildAll);

const GOAL = 'three_laps';
const WANDER = 0.5;
const LEVELS = [BANDS.fast, BANDS.slow];
const input = (at: string) => ({
  piece: at, seed: SEED, runs: RUNS, span: SPAN_S, stuck: STUCK, play: vehicleIface(OVAL_GATES),
  goals: [gateGoal(GOAL, 3)],
  bots: LEVELS.map((l) => driver({ grip_use: l.grip_use, wander: WANDER }, { laps: { [GOAL]: { best: l.best, share: BANDS.share } } })),
});
function bests(s: Stage, at: string, from: number, grip: number): number[] {
  const runs = runsOf(s, at, from, RUNS, isDriver(grip));
  expect(runs.length, `every run of the driver at grip_use ${grip} played in a replica`).toBe(RUNS);
  return runs.map((run) => {
    const laps = lapsOf(positions(run.reply), OVAL_GATES);
    expect(laps.ends.length, `run ${run.i} at grip_use ${grip} finishes a lap`).toBeGreaterThan(0);
    return bestLap(laps.ends);
  });
}

describe('#923 lap bands at two skill levels', () => {
  test(`AC5 ${AC[5]} with wander 0.5 m, 20 runs each at grip_use 0.8 and 0.5 put their best laps in [16.5, 20] s and [20, 25] s at a share in [0.8, 1.0], and 0.8's median is lower`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.plays.length;
    const r = await playtest(s, input(at));
    expect(r.outcome, shown(r)).toBe('passed');
    const medians = LEVELS.map((l) => {
      const b = bests(s, at, from, l.grip_use);
      const share = b.filter((x) => x >= l.best[0] && x <= l.best[1]).length / b.length;
      expect(share, `the share of grip_use ${l.grip_use}'s best laps in [${l.best[0]}, ${l.best[1]}] s: ${b.map((x) => x.toFixed(2)).join(', ')}`).toBeGreaterThanOrEqual(BANDS.share[0]);
      return median(b);
    });
    expect(medians[0]!, `grip_use 0.8's median best lap is lower than 0.5's (${medians.join(' vs ')})`).toBeLessThan(medians[1]!);
  }, TIMEOUT);

  test(`AC5 ${AC[5]} a planted driver that ignores grip_use gives both levels one median and fails a band, naming it`, async () => {
    const s = await stage(PLANTS.ignoresGripUse);
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.plays.length;
    const r = await playtest(s, input(at));
    expect(r.outcome, shown(r)).toBe('failed');
    const [fast, slow] = LEVELS.map((l) => median(bests(s, at, from, l.grip_use)));
    expect(Math.abs(fast! - slow!), `both levels give one median best lap (${fast} and ${slow})`).toBeLessThanOrEqual(1 / RATE);
    const f = failureOf(r, 'playtest.band', [GOAL], 'the planted driver');
    expect(LEVELS.some((l) => f.message.includes(`[${l.best[0]}, ${l.best[1]}]`)), `the band failure names the band it fails: ${f.message}`).toBe(true);
  }, TIMEOUT);
});
