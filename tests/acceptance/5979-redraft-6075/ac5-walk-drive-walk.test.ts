import { describe, expect, it } from 'vitest';
import { AC, CAR_AT, EXIT_LEFT_WORLD, GATES, GATE_NAMES, REACH, REGIONS, RUNS, SEED, SPAN, STUCK, goals, rideIface, walkerWithDrive } from './fixtures.ts';
import {
  CAR, DRIVE_PLANTS, TIMEOUT, distanceTo, failureOf, firstStepIn, gatesInOrder, lockPlay, logicBin, navGraph, none, piece, planted, playtest,
  positions, prebuild, seatedOf, shown, stage, walkerRuns, type Stage,
} from './helpers.ts';

prebuild(() => { logicBin(); });

const inputOf = async (): Promise<object> => ({
  piece: piece(), bots: [walkerWithDrive()], runs: RUNS, seed: SEED, span: SPAN, stuck: STUCK, goals: goals(),
  play: await lockPlay(rideIface((await navGraph()).sha)),
});

async function played(s: Stage): Promise<{ r: Awaited<ReturnType<typeof playtest>>; from: number }> {
  const from = s.plays.length;
  const r = await playtest(s, await inputOf());
  return { r, from };
}

describe(`${AC[5]} the walker walks to the car, drives the loop's gates, leaves at the stop and walks to the goal`, () => {
  it(`${AC[5]} the walker with a drive leg reaches the goal in 20 of 20 seeded runs, its gates counted in order from the unit's positions`, async () => {
    const s = await stage();
    const { r, from } = await played(s);
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes over ${RUNS} runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    const runs = walkerRuns(s, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} walker runs`).toBe(RUNS);
    none(runs.flatMap((x) => {
      const pos = positions(x.run.reply);
      const seated = seatedOf(x.run.reply);
      const gates = gatesInOrder(pos, GATES);
      const boarded = seated.findIndex((v) => v !== 0);
      const left = boarded < 0 ? -1 : seated.findIndex((v, k) => k > boarded && v === 0);
      const stop = firstStepIn(pos, REGIONS['stop']!, boarded < 0 ? 0 : boarded);
      const goal = firstStepIn(pos, REGIONS['goal']!, left < 0 ? 0 : left);
      const wrong: string[] = [];
      if (gates.length !== GATE_NAMES.length) wrong.push(`run ${x.i}: its unit passes ${gates.join(', ') || 'no gate'} in order, not ${GATE_NAMES.join(', ')}`);
      if (boarded < 0) wrong.push(`run ${x.i}: its unit is never seated`);
      if (left < 0) wrong.push(`run ${x.i}: its unit never leaves the car`);
      if (stop < 0 || (left >= 0 && stop > left)) wrong.push(`run ${x.i}: its unit leaves the car at step ${left} before it lies in the stop region (step ${stop})`);
      if (goal < 0) wrong.push(`run ${x.i}: its unit never reaches the goal after leaving the car`);
      return wrong;
    }), 'every run boards, drives the four gates in order, leaves after the stop and walks to the goal, by the unit\'s own positions');
  }, TIMEOUT);

  it(`${AC[5]} a planted walker that presses board from beyond reach ends every run stuck at the car, naming the leg`, async () => {
    const s = await planted(DRIVE_PLANTS.boardsFromAfar);
    const { r, from } = await played(s);
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = walkerRuns(s, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} runs`).toBe(RUNS);
    for (const x of runs) {
      const pos = positions(x.run.reply);
      expect(seatedOf(x.run.reply).every((v) => v === 0), `run ${x.i}: its unit is never seated`).toBe(true);
      const last = pos[pos.length - 1]!;
      expect(distanceTo(last, EXIT_LEFT_WORLD) > REACH && distanceTo(last, CAR_AT) > REACH, `run ${x.i}: its unit ends beyond reach of the car's exit and seat`).toBe(true);
      expect(distanceTo(last, CAR_AT), `run ${x.i}: its unit ends at the car, not on the loop`).toBeLessThan(10);
      expect(gatesInOrder(pos, GATES), `run ${x.i}: its unit passes no gate`).toEqual([]);
      const message = failureOf(r, 'playtest.stuck', `bot 0 run ${x.i}`, [CAR], `run ${x.i}`);
      expect(message, `run ${x.i}: its stuck failure names the drive leg, to[0]`).toMatch(/\bleg 0\b/);
    }
  }, TIMEOUT);
});
