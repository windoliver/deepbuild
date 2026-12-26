import { describe, expect, it } from 'vitest';
import { AC, BANKING_START, BANK_HELD, GATE_NAMES, LEVEL_GATES, RATE, RUNS, SEED, SPAN, craftIface, gateGoal, pilot } from './fixtures.ts';
import { PILOT_PLANTS, TIMEOUT, bendThird, banks, failureOf, inBox, keep, lapsOf, lockPlay, logicBin, none, planted, playtest, positions, prebuild, runsOf, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOAL = 'three_laps';
const PIECE = { kind: 'banking', course: 'level', start: BANKING_START } as const;
const inputOf = (at: string, play: object, runs: number, span: number) => ({ piece: at, bots: [pilot()], runs, seed: SEED, span, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play });

describe(`${AC[5]} the pilot turns a craft with roll and no yaw by banking`, () => {
  it(`${AC[5]} the banking craft laps the level oval in 20 of 20 runs and holds a bank of 44.4° within 3° through the middle third of each bend`, async () => {
    const s = await stage();
    const at = keep(PIECE);
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await lockPlay(craftIface('banking', LEVEL_GATES)), RUNS, SPAN));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes over ${RUNS} runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} pilot runs`).toBe(RUNS);
    for (const x of runs) {
      const pos = positions(x.run.reply);
      const bank = banks(x.run.reply);
      const laps = lapsOf(pos, LEVEL_GATES);
      expect(laps.ends.length >= 3 && laps.ends[2]! <= SPAN * RATE, `run ${x.i}: its unit passes the gates in order three times, ${laps.ends.length} laps, next ${laps.next}`).toBe(true);
      const inThird = pos.flatMap((p, k) => (k > 0 && bendThird(p) ? [k] : []));
      expect(new Set(inThird.map((k) => bendThird(pos[k]!))), `run ${x.i}: its unit passes through both bends' middle thirds`).toEqual(new Set(['first', 'second']));
      none(inThird.filter((k) => !(Math.abs(bank[k]! - BANK_HELD.deg) <= BANK_HELD.within)).slice(0, 5).map((k) => `step ${k}: a bank of ${bank[k]?.toFixed(2)}° in the ${bendThird(pos[k]!)} bend's middle third`), `run ${x.i}: a bank of ${BANK_HELD.deg.toFixed(1)}° within ${BANK_HELD.within}° through each middle third`);
    }
  }, TIMEOUT);

  it(`${AC[5]} a planted pilot that keeps its wings level never turns, misses the first bend's gate and fails, naming it`, async () => {
    const p = await planted(PILOT_PLANTS.wingsLevel);
    const at = keep(PIECE);
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await lockPlay(craftIface('banking', LEVEL_GATES)), 2, 20));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(p, at, from, 2);
    expect(runs.length, 'the replica played both runs').toBe(2);
    for (const x of runs) {
      const pos = positions(x.run.reply);
      expect(Math.max(...banks(x.run.reply).map(Math.abs)), `run ${x.i}: its wings stay level`).toBeLessThan(0.5);
      expect(Math.max(...pos.map((q) => Math.abs(q[0]))), `run ${x.i}: its unit never turns off the first straight's line x = 0`).toBeLessThan(0.5);
      expect(pos.some((q) => inBox(q, LEVEL_GATES['g3']!)), `run ${x.i}: its unit never enters the first bend's gate g3`).toBe(false);
      failureOf(r, 'playtest.goal_missed', `bot 0 run ${x.i}`, [GOAL, 'g3'], `run ${x.i}`);
    }
  }, TIMEOUT);
});
