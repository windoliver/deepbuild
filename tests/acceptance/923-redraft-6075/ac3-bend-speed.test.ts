import { describe, expect, test } from 'vitest';
import { AC, BEND_CAP, OVAL_GATES, OVAL_START, SEED, SPAN_S, STRAIGHT, STUCK, driver, gateGoal, vehicleIface } from './fixtures.ts';
import {
  PLANTS, TIMEOUT, bendThird, buildAll, failureOf, isDriver, keep, lapsOf, offTrack, playtest, positions, prebuild, runsOf, shown, speeds, stage,
} from './helpers.ts';

prebuild(buildAll);

const GOAL = 'two_laps';
const RUNS_HERE = 3;
const input = (at: string, grips: number[]) => ({
  piece: at, seed: SEED, runs: RUNS_HERE, span: SPAN_S, stuck: STUCK, play: vehicleIface(OVAL_GATES),
  goals: [gateGoal(GOAL, 2)], bots: grips.map((g) => driver({ grip_use: g })),
});

describe('#923 speed through the bends', () => {
  test(`AC3 ${AC[3]} through the middle third of each bend a driver keeps under 12.53 + 0.3 m/s at grip_use 0.8 and 9.90 + 0.3 m/s at 0.5`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.plays.length;
    const r = await playtest(s, input(at, [0.8, 0.5]));
    expect(r.outcome, shown(r)).toBe('passed');
    expect(BEND_CAP[0.8]).toBeCloseTo(12.53 + 0.3, 2);
    expect(BEND_CAP[0.5]).toBeCloseTo(9.90 + 0.3, 2);
    for (const grip of [0.8, 0.5] as const) {
      const runs = runsOf(s, at, from, RUNS_HERE, isDriver(grip));
      expect(runs.length, `every run of the driver at grip_use ${grip} played in a replica`).toBe(RUNS_HERE);
      for (const run of runs) {
        const pos = positions(run.reply);
        const v = speeds(run.reply);
        expect(v.length, `run ${run.i} at ${grip} has a speed for every position`).toBe(pos.length);
        for (const bend of ['top', 'bottom'] as const) {
          const inThird = pos.flatMap((p, k) => (bendThird(p) === bend ? [v[k]!] : []));
          expect(inThird.length, `run ${run.i} at grip_use ${grip} drives through the middle third of the ${bend} bend`).toBeGreaterThan(0);
          expect(Math.max(...inThird), `run ${run.i} at grip_use ${grip}: its fastest in the middle third of the ${bend} bend`).toBeLessThanOrEqual(BEND_CAP[grip]);
        }
      }
    }
  }, TIMEOUT);

  test(`AC3 ${AC[3]} a planted driver that ignores the curvature enters the first bend above 15 m/s, leaves the track and fails naming the gate it missed`, async () => {
    const s = await stage(PLANTS.ignoresCurvature);
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.plays.length;
    const r = await playtest(s, input(at, [0.8]));
    expect(r.outcome, shown(r)).toBe('failed');
    const runs = runsOf(s, at, from, RUNS_HERE, isDriver(0.8));
    expect(runs.length, 'every planted run played in a replica').toBe(RUNS_HERE);
    for (const run of runs) {
      const pos = positions(run.reply);
      const v = speeds(run.reply);
      const entry = pos.findIndex((p) => p[2] >= STRAIGHT);
      expect(entry, `run ${run.i} reaches the first bend`).toBeGreaterThan(0);
      expect(v[entry]!, `run ${run.i} enters the first bend above 15 m/s`).toBeGreaterThan(15);
      expect(pos.slice(entry).some(offTrack), `run ${run.i} leaves the 8 m track after the bend's start`).toBe(true);
    }
    const missed = lapsOf(positions(runs[0]!.reply), OVAL_GATES).next;
    failureOf(r, 'playtest.goal_missed', [GOAL, missed], 'the planted driver');
  }, TIMEOUT);
});
