import { describe, expect, it } from 'vitest';
import { AC, SEED, TURNED_START, driver, gateGoal, vehicleIface } from '../923/fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, botEntries, failureOf, inBox, isSteer, keep, lockPlay, logicBin, planted, playtest, positions, prebuild, runsOf, shown, type Obj } from '../923/helpers.ts';
import { NEAR_G1, NEAR_GATES } from './fixtures.ts';

prebuild(() => { logicBin(); });

const GOAL = 'gate_1';
const firstSteer = (reply: Obj): number | null => {
  const e = botEntries(reply).find(isSteer);
  return e ? Number(e['value']['x']) : null;
};

describe(`${AC[2]} the driver steers in its unit's own frame`, () => {
  it(`${AC[2]} a planted driver that writes steer in world axes steers right, misses gate 1 and fails playtest.goal_missed, naming the goal`, async () => {
    const p = await planted(DRIVE_PLANTS.worldSteer);
    const at = keep({ start: TURNED_START, gates: NEAR_GATES });
    const from = p.plays.length;
    const input = { piece: at, bots: [driver({ grip_use: 0.8 })], runs: 2, seed: SEED, span: 6, goals: [gateGoal(GOAL, ['g1'], 1)], play: await lockPlay(vehicleIface(NEAR_GATES)) };
    const r = await playtest(p, input);
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    failureOf(r, 'playtest.goal_missed', undefined, [GOAL], 'the driver that steers in world axes');
    const runs = runsOf(p, at, from, 2);
    expect(runs.length, 'the replica played both runs').toBe(2);
    for (const x of runs) {
      const pos = positions(x.run.reply);
      expect(firstSteer(x.run.reply), `run ${x.i}: its first steer entry's stick x is negative, a right angle`).toBeLessThan(0);
      expect(pos.some((q) => inBox(q, NEAR_G1)), `run ${x.i}: its unit never enters gate 1`).toBe(false);
      expect(pos.some((q) => q[2] > NEAR_G1.max[2]), `run ${x.i}: its unit goes on past gate 1's far edge, round the gate rather than short of it`).toBe(true);
    }
  }, TIMEOUT);
});
