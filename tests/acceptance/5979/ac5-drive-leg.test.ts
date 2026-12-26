import { describe, expect, it } from 'vitest';
import { AC, CAR, DRIVE_PLANTS, GATE_NAMES, GOALS, PAD_INDEX, PARK, RUNS, SEED, SPAN, STUCK, rideIface, walkerBot } from './fixtures.ts';
import {
  TIMEOUT, botEntries, courseOf, failureNaming, flatApart, isPressOf, keep, legNamed, lockPlay, logicBin, none, planted, playtest, positions,
  prebuildLogic, runSeed, runsOf, seatedSeries, shown, stage, type Obj,
} from './helpers.ts';

prebuildLogic(() => { logicBin(); });

const SEEDS = Array.from({ length: RUNS }, (_, i) => runSeed(SEED, i));
const inputOf = (at: string, play: Obj): Obj => ({ piece: at, bots: [walkerBot()], runs: RUNS, seed: SEED, span: SPAN, stuck: STUCK, goals: GOALS, play });

describe(`${AC[5]} the walker with a drive leg walks to the car, drives the loop and walks on to the goal`, () => {
  it(`${AC[5]} the walker reaches the goal in 20 of 20 seeded runs, its four gates passed in order by the unit's own positions`, async () => {
    const s = await stage();
    const k = await keep();
    const from = s.plays.length;
    const r = await playtest(s, inputOf(k.at, await lockPlay(rideIface({ graphSha: k.graphSha }))));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes over ${RUNS} runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    const runs = runsOf(s, k.at, from, SEEDS);
    expect(runs.length, `the replica played all ${RUNS} walker runs`).toBe(RUNS);
    none(runs.flatMap((x) => {
      const c = courseOf(positions(x.run.reply), seatedSeries(x.run.reply), GATE_NAMES);
      const out: string[] = [];
      if (c.boarded < 0 || c.left < 0) out.push(`run ${x.i}: the unit is never seated and then on foot again (boarded at ${c.boarded}, left at ${c.left})`);
      if (c.gates.length < GATE_NAMES.length) out.push(`run ${x.i}: its unit passes ${c.gates.length} of the gates in order, its next ${GATE_NAMES[c.gates.length]}`);
      else if (c.gates[0]! < c.boarded || c.gates[GATE_NAMES.length - 1]! > c.left) out.push(`run ${x.i}: its gates are not passed while seated`);
      if (c.goal < 0 || c.goal < c.left) out.push(`run ${x.i}: its unit doesn't reach the goal on foot after the gates`);
      return out;
    }), 'every run by the unit\'s own positions');
  }, TIMEOUT);

  it(`${AC[5]} a planted walker that presses board from beyond reach (DEEP_DRIVE_PLANT=${DRIVE_PLANTS.boardsFromAfar}) ends every run stuck at the car, naming the leg`, async () => {
    const s = await planted(DRIVE_PLANTS.boardsFromAfar);
    const k = await keep();
    const from = s.plays.length;
    const r = await playtest(s, inputOf(k.at, await lockPlay(rideIface({ graphSha: k.graphSha }))));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(s, k.at, from, SEEDS);
    expect(runs.length, `the replica played all ${RUNS} runs`).toBe(RUNS);
    for (const x of runs) {
      expect(botEntries(x.run.reply).some(isPressOf(PAD_INDEX.board)), `run ${x.i}: the bot presses board`).toBe(true);
      expect(seatedSeries(x.run.reply).every((v) => v === 0), `run ${x.i}: the unit is never seated`).toBe(true);
      const last = positions(x.run.reply).at(-1);
      expect(last && flatApart(last, PARK), `run ${x.i}: the unit stays at the car`).toBeLessThan(6);
      failureNaming(r, 'playtest.stuck', `bot 0 run ${x.i}`, legNamed(CAR), `run ${x.i}`);
    }
  }, TIMEOUT);
});
