import { describe, expect, it } from 'vitest';
import { AC, GATE_NAMES, OVAL_GATES, OVAL_START, RATE, RUNS, SEED, STUCK, driver, gateGoal, vehicleIface } from './fixtures.ts';
import { TIMEOUT, failureOf, keep, lapsOf, lockPlay, logicBin, none, playtest, positions, prebuild, runsOf, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const SPAN = 120;
const GOAL = 'three_laps';
const inputOf = (at: string, play: object) => ({ piece: at, bots: [driver({ grip_use: 0.8 })], runs: RUNS, seed: SEED, span: SPAN, stuck: STUCK, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play });

describe(`${AC[1]} the driver finishes three laps of the oval in every seeded run`, () => {
  it(`${AC[1]} a driver at grip_use 0.8 completes the gates three times in 20 of 20 seeded runs within 120 s`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await lockPlay(vehicleIface(OVAL_GATES))));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes over ${RUNS} runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} driver runs`).toBe(RUNS);
    none(runs.flatMap((x) => {
      const laps = lapsOf(positions(x.run.reply), OVAL_GATES);
      return laps.ends.length >= 3 && laps.ends[2]! <= SPAN * RATE ? [] : [`run ${x.i}: its unit passes the gates in order ${laps.ends.length} times in ${SPAN} s, its next gate ${laps.next}`];
    }), 'every run completes three laps by the unit\'s own positions');
  }, TIMEOUT);

  it(`${AC[1]} a planted piece that ignores steer leaves every run stuck, naming the last gate passed`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES, ignoresSteer: true });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await lockPlay(vehicleIface(OVAL_GATES))));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} runs`).toBe(RUNS);
    for (const x of runs) {
      const last = lapsOf(positions(x.run.reply), OVAL_GATES).last;
      expect(last, `run ${x.i}: its unit passes at least one gate before it sticks`).not.toBeNull();
      failureOf(r, 'playtest.stuck', `bot 0 run ${x.i}`, [last!], `run ${x.i}`);
    }
  }, TIMEOUT);
});
