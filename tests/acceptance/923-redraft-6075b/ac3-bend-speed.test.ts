import { describe, expect, it } from 'vitest';
import { AC, FIRST_BEND_OVER, OVAL_GATES, OVAL_START, SEED, SPAN_S, STUCK, TOP, WIDTH, bendCap, driver, gateGoal, vehicleIface } from './fixtures.ts';
import {
  PLANTS, TIMEOUT, bendThird, expectFailed, keep, lapsOf, lineDistance, namingFailure, playtest, positions, prebuild, runsOf, shown, speedsOf, stage,
} from './helpers.ts';

prebuild();

const RUNS_HERE = 4;
const input = (piece: string, grip: number): Record<string, unknown> => ({
  piece, play: vehicleIface(OVAL_GATES), bots: [driver(grip)], runs: RUNS_HERE, seed: SEED, span: SPAN_S, stuck: STUCK, goals: [gateGoal('three_laps', 3)],
});

describe('#923 criterion 3: the driver brakes for the bends', () => {
  for (const grip of [0.8, 0.5]) {
    it(`AC3 ${AC[3]} a grip_use ${grip} driver keeps the unit at or under ${bendCap(grip).toFixed(2)} m/s through the middle third of each bend`, async () => {
      const s = await stage();
      const at = keep({ start: OVAL_START, gates: OVAL_GATES });
      const from = s.pool.log.length;
      const r = await playtest(s, input(at, grip));
      expect(r.outcome, `the grip_use ${grip} playtest passes: ${shown(r)}`).toBe('passed');
      const runs = runsOf(s, at, from, RUNS_HERE, grip);
      expect(runs.length, `each of the ${RUNS_HERE} runs was played by the grip_use ${grip} driver`).toBe(RUNS_HERE);
      for (const run of runs) {
        const pos = positions(run.reply);
        const speeds = speedsOf(pos);
        const inThird = pos.flatMap((p, k) => (k > 0 && bendThird(p) ? [{ k, bend: bendThird(p)!, v: speeds[k]! }] : []));
        expect(new Set(inThird.map((x) => x.bend)), `run ${run.i} drives through the middle third of both bends`).toEqual(new Set(['top', 'bottom']));
        const over = inThird.filter((x) => x.v > bendCap(grip));
        expect(over.slice(0, 5), `run ${run.i} stays at or under ${bendCap(grip).toFixed(2)} m/s in every middle-third step`).toEqual([]);
      }
    }, TIMEOUT);
  }

  it(`AC3 ${AC[3]} a planted driver that ignores the curvature enters the first bend above 15 m/s, leaves the track and fails naming the gate it missed`, async () => {
    const s = await stage(PLANTS.ignoresCurvature);
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.pool.log.length;
    const r = await playtest(s, input(at, 0.8));
    expectFailed(r, 'the curvature-blind driver');
    const runs = runsOf(s, at, from, RUNS_HERE, 0.8);
    expect(runs.length, 'the planted driver played its runs').toBe(RUNS_HERE);
    const run = runs[0]!;
    const pos = positions(run.reply);
    const speeds = speedsOf(pos);
    const entry = pos.findIndex((p) => p[2] > TOP[1]);
    expect(entry, 'the planted run reaches the first bend').toBeGreaterThan(0);
    expect(speeds[entry]!, 'it enters the first bend above 15 m/s').toBeGreaterThan(FIRST_BEND_OVER);
    expect(pos.slice(entry).some((p) => lineDistance(p) > WIDTH / 2), 'it leaves the 8 m track after entering the bend').toBe(true);
    const missed = lapsOf(pos, OVAL_GATES).next;
    expect(namingFailure(r, `bot 0 run ${run.i}`, [missed]), `run ${run.i} fails naming the gate it missed, ${missed}: ${shown(r)}`).toBeDefined();
  }, TIMEOUT);
});
