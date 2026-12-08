import { describe, expect, it } from 'vitest';
import { AC, OVAL_GATES, SEED, TURNED_START, driver, gateGoal, vehicleIface } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, botEntries, failureOf, inBox, isSteer, keep, lockPlay, logicBin, planted, playtest, positions, prebuild, runsOf, shown, stage, type Obj } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOAL = 'gate_1';
const inputOf = (at: string, play: object) => ({ piece: at, bots: [driver({ grip_use: 0.8 })], runs: 2, seed: SEED, span: 6, goals: [gateGoal(GOAL, ['g1'], 1)], play });
const firstSteer = (reply: Obj): number | null => {
  const e = botEntries(reply).find(isSteer);
  return e ? Number(e['value']['x']) : null;
};

describe(`${AC[2]} the driver steers in its unit's own frame`, () => {
  it(`${AC[2]} with the unit at a heading of −90° and the line ahead along +Z, the driver's first steer entry is a positive (left) angle and it reaches gate 1`, async () => {
    const s = await stage();
    const at = keep({ start: TURNED_START, gates: OVAL_GATES });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await lockPlay(vehicleIface(OVAL_GATES))));
    expect([r.outcome, r.failures.map((f) => f.message)], `the driver reaches gate 1: ${shown(r)}`).toEqual(['passed', []]);
    const runs = runsOf(s, at, from, 2);
    expect(runs.length, 'the replica played both runs').toBe(2);
    for (const x of runs) expect(firstSteer(x.run.reply), `run ${x.i}: the first steer entry's stick x is positive, a left angle by #251's sign`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[2]} a planted driver that writes steer in world axes steers right, misses gate 1 and fails playtest.goal_missed, naming the goal`, async () => {
    const p = await planted(DRIVE_PLANTS.worldSteer);
    const at = keep({ start: TURNED_START, gates: OVAL_GATES });
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await lockPlay(vehicleIface(OVAL_GATES))));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    failureOf(r, 'playtest.goal_missed', undefined, [GOAL], 'the driver that steers in world axes');
    const runs = runsOf(p, at, from, 2);
    expect(runs.length, 'the replica played both runs').toBe(2);
    for (const x of runs) {
      expect(firstSteer(x.run.reply), `run ${x.i}: its first steer entry's stick x is negative, a right angle`).toBeLessThan(0);
      expect(positions(x.run.reply).some((q) => inBox(q, OVAL_GATES['g1']!)), `run ${x.i}: its unit never enters gate 1`).toBe(false);
    }
  }, TIMEOUT);
});
