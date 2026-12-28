import { describe, expect, it } from 'vitest';
import { AC, CLIMB_GATES, COURSE_START, GATE_NAMES, RATE, RUNS, SEED, SPAN, craftIface, gateGoal, pilot } from './fixtures.ts';
import { TIMEOUT, failureOf, keep, lapsOf, lockPlay, logicBin, none, playtest, positions, prebuild, runsOf, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOAL = 'three_laps';
const inputOf = (at: string, play: object, runs: number) => ({ piece: at, bots: [pilot()], runs, seed: SEED, span: SPAN, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play });

describe(`${AC[2]} the pilot flies the yawing craft three laps of the climbing course`, () => {
  it(`${AC[2]} the yawing craft finishes {gates, laps: 3} in 20 of 20 seeded runs within a 150 s span`, async () => {
    const s = await stage();
    const at = keep({ kind: 'yawing', course: 'climb', start: COURSE_START });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await lockPlay(craftIface('yawing', CLIMB_GATES)), RUNS));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes over ${RUNS} runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} pilot runs`).toBe(RUNS);
    none(runs.flatMap((x) => {
      const laps = lapsOf(positions(x.run.reply), CLIMB_GATES);
      return laps.ends.length >= 3 && laps.ends[2]! <= SPAN * RATE ? [] : [`run ${x.i}: its unit passes the gates in order ${laps.ends.length} times in ${SPAN} s, its next gate ${laps.next}`];
    }), 'every run completes three laps by the unit\'s own positions');
  }, TIMEOUT);

  it(`${AC[2]} a planted piece that ignores the pitch stick misses gate 3 and fails playtest.goal_missed, naming it`, async () => {
    const s = await stage();
    const at = keep({ kind: 'yawing', course: 'climb', start: COURSE_START, pitchBlind: true });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await lockPlay(craftIface('yawing', CLIMB_GATES)), 2));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(s, at, from, 2);
    expect(runs.length, 'the replica played both runs').toBe(2);
    for (const x of runs) {
      const laps = lapsOf(positions(x.run.reply), CLIMB_GATES);
      expect([laps.last, laps.next], `run ${x.i}: its unit passes gates 1 and 2 and never gate 3`).toEqual(['g2', 'g3']);
      failureOf(r, 'playtest.goal_missed', `bot 0 run ${x.i}`, [GOAL, 'g3'], `run ${x.i}`);
    }
  }, TIMEOUT);
});
