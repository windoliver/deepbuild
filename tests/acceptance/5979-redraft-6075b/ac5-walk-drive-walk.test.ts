import { describe, expect, it } from 'vitest';
import {
  AC, BOARD_INDEX, CAR_AT, GATES, GATE_NAMES, GOAL, GOALS, LEAVE_BELOW, LEAVE_INDEX, LINE_G1_TO_G4_M, PARKED_BOARD_POINTS, PLANT, RATE, REACH, RUNS, SEED, SPAN_S, STOP, STUCK,
  WALK_M, WALK_SPEED, WALK_TOLERANCE_M, walkerWithDriveLeg,
} from './fixtures.ts';
import {
  PIECE, TIMEOUT, botPressSteps, distance, firstStepIn, gatesCountedInOrder, inBox, levelDistance, levelSpeedAt, lockedRide, logicBin, none, planted, playtest, positions, prebuild, shown,
  stage, stuckFailure, walkerRuns, word,
} from './helpers.ts';

prebuild(() => { logicBin(); });

const inputOf = (play: object) => ({ piece: PIECE, bots: [walkerWithDriveLeg()], runs: RUNS, seed: SEED, span: SPAN_S, stuck: STUCK, goals: GOALS, play });
const ON_FOOT_G1_TO_G4_STEPS = (LINE_G1_TO_G4_M / WALK_SPEED) * RATE;

describe(`${AC[5]} the walker with a drive leg walks to the car, drives the loop and walks on to the goal`, () => {
  it(`${AC[5]} a walker with a drive leg reaches the goal in 20 of 20 seeded runs, its four gates counted in order from the unit's positions`, async () => {
    const s = await stage();
    const from = s.plays.length;
    const r = await playtest(s, inputOf(await lockedRide()));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes over ${RUNS} runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    const runs = walkerRuns(s, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} walker runs`).toBe(RUNS);
    none(runs.flatMap((x) => {
      const pos = positions(x.run.reply);
      if (!pos.length) return [`run ${x.i}: the play answers no positions of its unit`];
      const walk = levelDistance(pos[0]!, CAR_AT);
      const passed = gatesCountedInOrder(pos, GATES);
      if (passed.length !== GATE_NAMES.length) return [`run ${x.i}: its unit's positions count ${passed.length} of ${GATE_NAMES.length} gates in order, the last ${passed.at(-1)?.gate ?? 'none'}`];
      const [first, last] = [passed[0]!.step, passed.at(-1)!.step];
      const boarded = botPressSteps(x.run.reply, BOARD_INDEX).find((k) => k <= first);
      const left = botPressSteps(x.run.reply, LEAVE_INDEX).find((k) => k >= last);
      const goal = left === undefined ? -1 : firstStepIn(pos, GOAL, left);
      return [
        ...(Math.abs(walk - WALK_M) <= WALK_TOLERANCE_M ? [] : [`run ${x.i}: its unit starts ${walk} m from the parked car, not ${WALK_M} m`]),
        ...(boarded !== undefined ? [] : [`run ${x.i}: the walker presses no board before its unit's first gate`]),
        ...(last - first < ON_FOOT_G1_TO_G4_STEPS ? [] : [`run ${x.i}: its unit takes ${last - first} steps from g1 to g4, no fewer than the ${ON_FOOT_G1_TO_G4_STEPS} a walk of that line takes`]),
        ...(left === undefined ? [`run ${x.i}: the walker presses no leave after its unit's last gate`]
          : [
            ...(inBox(pos[left] ?? [NaN, NaN, NaN], STOP) ? [] : [`run ${x.i}: the walker's first leave is stamped at step ${left}, its unit at ${JSON.stringify(pos[left])}, outside the stop region`]),
            ...(levelSpeedAt(pos, left) <= LEAVE_BELOW ? [] : [`run ${x.i}: the walker's first leave is stamped at step ${left}, its unit moving ${levelSpeedAt(pos, left)} m/s, above ${LEAVE_BELOW} m/s`]),
          ]),
        ...(goal >= 0 ? [] : [`run ${x.i}: its unit's position doesn't lie in the goal region after it leaves`]),
      ];
    }), 'every run walks 30 m to the car, boards, drives the four gates in order, leaves at rest in the stop region and then reaches the goal, by the unit\'s own positions');
  }, TIMEOUT);

  it(`${AC[5]} a planted walker that presses board from beyond reach ends every run stuck at the car, naming the leg`, async () => {
    const s = await planted(PLANT);
    const from = s.plays.length;
    const r = await playtest(s, inputOf(await lockedRide()));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = walkerRuns(s, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} runs`).toBe(RUNS);
    none(runs.flatMap((x) => {
      const pos = positions(x.run.reply);
      if (!pos.length) return [`run ${x.i}: the play answers no positions of its unit`];
      const end = pos.at(-1)!;
      const within = Object.entries(PARKED_BOARD_POINTS).filter(([, p]) => distance(end, p) <= REACH).map(([name]) => name);
      const message = stuckFailure(r, x.i);
      return [
        ...(botPressSteps(x.run.reply, BOARD_INDEX).length ? [] : [`run ${x.i}: the planted walker presses no board`]),
        ...(within.length === 0 ? [] : [`run ${x.i}: its unit ends within reach ${REACH} m of the car's ${within.join(' and ')}`]),
        ...(gatesCountedInOrder(pos, GATES).length === 0 ? [] : [`run ${x.i}: its unit passes a gate, so it rode the car`]),
        ...(firstStepIn(pos, GOAL) < 0 ? [] : [`run ${x.i}: its unit reaches the goal`]),
        ...(message === undefined ? [`run ${x.i} doesn't fail playtest.stuck: ${shown(r).slice(0, 600)}`]
          : word('leg').test(message) ? [] : [`run ${x.i}'s playtest.stuck doesn't name the leg: ${message}`]),
      ];
    }), 'every planted run presses board, ends stuck beyond reach of the parked car\'s seat and exits, and its failure names the leg');
  }, TIMEOUT);
});
