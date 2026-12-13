import { describe, expect, it } from 'vitest';
import { AC, BEND_CAP, GATE_NAMES, OVAL_GATES, OVAL_START, SEED, WIDTH, driver, gateGoal, vehicleIface } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, bendThird, failureOf, keep, lapsOf, lineDistance, lockPlay, logicBin, none, planted, playtest, positions, prebuild, runsOf, shown, speedsOf, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOAL = 'three_laps';
const inputOf = (at: string, play: object, grip: number) => ({ piece: at, bots: [driver({ grip_use: grip })], runs: 2, seed: SEED, span: 120, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play });

describe(`${AC[3]} the driver's bend speed follows the line's curvature and its grip_use`, () => {
  for (const grip of [0.8, 0.5] as const) {
    it(`${AC[3]} a driver at grip_use ${grip} keeps the unit at or under ${BEND_CAP[grip].toFixed(2)} m/s through the middle third of each bend`, async () => {
      const s = await stage();
      const at = keep({ start: OVAL_START, gates: OVAL_GATES });
      const from = s.plays.length;
      const r = await playtest(s, inputOf(at, await lockPlay(vehicleIface(OVAL_GATES)), grip));
      expect([r.outcome, r.failures.map((f) => f.message)], `the driver completes three laps: ${shown(r)}`).toEqual(['passed', []]);
      const runs = runsOf(s, at, from, 2);
      expect(runs.length, 'the replica played both runs').toBe(2);
      for (const x of runs) {
        const pos = positions(x.run.reply);
        const v = speedsOf(pos);
        const inThird = pos.map((p, k) => (k > 0 && bendThird(p) ? k : -1)).filter((k) => k > 0);
        expect(inThird.length, `run ${x.i}: its unit passes through the middle thirds`).toBeGreaterThan(0);
        none(inThird.filter((k) => v[k]! > BEND_CAP[grip]).slice(0, 5).map((k) => `step ${k}: ${v[k]!.toFixed(2)} m/s in the ${bendThird(pos[k]!)} bend's middle third`), `run ${x.i}: at or under ${BEND_CAP[grip].toFixed(2)} m/s through each bend's middle third`);
      }
    }, TIMEOUT);
  }

  it(`${AC[3]} a planted driver that ignores the curvature enters the first bend above 15 m/s, leaves the track and fails, naming the gate it missed`, async () => {
    const p = await planted(DRIVE_PLANTS.ignoresCurvature);
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await lockPlay(vehicleIface(OVAL_GATES)), 0.8));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(p, at, from, 2);
    expect(runs.length, 'the replica played both runs').toBe(2);
    for (const x of runs) {
      const pos = positions(x.run.reply);
      const v = speedsOf(pos);
      const entry = pos.findIndex((q, k) => k > 0 && q[2] > 50);
      expect(v[entry] ?? 0, `run ${x.i}: the unit enters the first bend above 15 m/s`).toBeGreaterThan(15);
      expect(Math.max(...pos.map(lineDistance)), `run ${x.i}: the unit leaves the ${WIDTH} m track`).toBeGreaterThan(WIDTH / 2);
      failureOf(r, 'playtest.goal_missed', `bot 0 run ${x.i}`, [GOAL, lapsOf(pos, OVAL_GATES).next], `run ${x.i}`);
    }
  }, TIMEOUT);
});
