import { describe, expect, it } from 'vitest';
import { AC, RAMP_G1, RAMP_GATES, SEED, TURNED_START, craftIface, gateGoal, pilot } from './fixtures.ts';
import { PILOT_PLANTS, TIMEOUT, failureOf, firstStick, inBox, keep, lockPlay, logicBin, planted, playtest, positions, prebuild, runsOf, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOAL = 'gate_1';
const PIECE = { kind: 'yawing', course: 'ramp', start: TURNED_START } as const;
const inputOf = (at: string, play: object) => ({ piece: at, bots: [pilot()], runs: 2, seed: SEED, span: 6, goals: [gateGoal(GOAL, ['g1'], 1)], play });

describe(`${AC[3]} the pilot steers in its unit's own frame`, () => {
  it(`${AC[3]} from a heading of −90° with the line ahead along +Z and rising, the first yaw entry turns the unit left, the first pitch entry raises its nose, and it reaches gate 1`, async () => {
    const s = await stage();
    const at = keep(PIECE);
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await lockPlay(craftIface('yawing', RAMP_GATES))));
    expect([r.outcome, r.failures.map((f) => f.message)], `the pilot reaches gate 1: ${shown(r)}`).toEqual(['passed', []]);
    const runs = runsOf(s, at, from, 2);
    expect(runs.length, 'the replica played both runs').toBe(2);
    for (const x of runs) {
      expect(firstStick(x.run.reply, 'left'), `run ${x.i}: the first yaw entry's stick x is positive, a left turn by the vehicle body's sign`).toBeGreaterThan(0);
      expect(firstStick(x.run.reply, 'right'), `run ${x.i}: the first pitch entry's stick x is positive, nose up`).toBeGreaterThan(0);
    }
  }, TIMEOUT);

  it(`${AC[3]} a planted pilot that writes its sticks in world axes misses gate 1 and fails, naming the goal`, async () => {
    const p = await planted(PILOT_PLANTS.worldAxes);
    const at = keep(PIECE);
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await lockPlay(craftIface('yawing', RAMP_GATES))));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    failureOf(r, 'playtest.goal_missed', undefined, [GOAL], 'the pilot that writes its sticks in world axes');
    const runs = runsOf(p, at, from, 2);
    expect(runs.length, 'the replica played both runs').toBe(2);
    for (const x of runs) {
      expect(firstStick(x.run.reply, 'left'), `run ${x.i}: its first yaw entry's stick x is negative, a right turn`).toBeLessThan(0);
      expect(positions(x.run.reply).some((q) => inBox(q, RAMP_G1)), `run ${x.i}: its unit never enters gate 1`).toBe(false);
    }
  }, TIMEOUT);
});
