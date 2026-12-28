import { describe, expect, it } from 'vitest';
import { canon } from '../184/helpers.ts';
import { AC, CLIMB_GATES, COURSE_START, GATE_NAMES, RUNS, SEED, SPAN, craftIface, gateGoal, pilot } from './fixtures.ts';
import { REPLAY_PLANT, TIMEOUT, botEntries, keep, lockPlay, logicBin, planted, playtest, prebuild, runsOf, shown, stage, type Obj } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOAL = 'three_laps';
const PIECE = { kind: 'yawing', course: 'climb', start: COURSE_START } as const;
const inputOf = (at: string, play: object, runs: number) => ({ piece: at, bots: [pilot({ wander: 0.5 })], runs, seed: SEED, span: SPAN, goals: [gateGoal(GOAL, GATE_NAMES, 3)], play });

describe(`${AC[7]} pilot runs replay from their tracks alone`, () => {
  it(`${AC[7]} every pilot run replays without the bot to the same full-state hashes at every checkpoint`, async () => {
    const s = await stage();
    const at = keep(PIECE);
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await lockPlay(craftIface('yawing', CLIMB_GATES)), RUNS));
    expect([r.testsRun, r.failures.filter((f) => f.message.startsWith('playtest.replay')).map((f) => f.message)], `the playtest counts ${RUNS} runs and no replay differs: ${shown(r)}`).toEqual([RUNS, []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} pilot runs`).toBe(RUNS);
    for (const x of runs) {
      expect(botEntries(x.run.reply).length, `run ${x.i} holds the pilot's entries`).toBeGreaterThan(0);
      expect(x.replay, `run ${x.i} is played again from its track with no bot`).toBeDefined();
      const [ours, theirs] = [x.run.reply['checkpoints'] as Obj[], x.replay!.reply['checkpoints'] as Obj[]];
      expect(ours.length, `run ${x.i} records checkpoints`).toBeGreaterThan(0);
      expect([canon(theirs), x.replay!.reply['final']], `run ${x.i}'s replay reaches the same full-state hash at every checkpoint and at the end`).toEqual([canon(ours), x.run.reply['final']]);
    }
  }, TIMEOUT);

  it(`${AC[7]} a planted replica whose track drops the run's first bot entry fails playtest.replay on a pilot run`, async () => {
    const p = await planted(REPLAY_PLANT);
    const at = keep(PIECE);
    const r = await playtest(p, inputOf(at, await lockPlay(craftIface('yawing', CLIMB_GATES)), 2));
    expect(r.failures.some((f) => f.message.startsWith('playtest.replay')), `a pilot run's replay differs and fails playtest.replay: ${shown(r)}`).toBe(true);
  }, TIMEOUT);
});
