import { describe, expect, it } from 'vitest';
import { AC, CAP, CLIMB_GATES, COURSE_START, FIRST_TURN_SPEED, GATE_NAMES, SEED, SPAN, STRAIGHT, craftIface, gateGoal, pilot } from './fixtures.ts';
import { PILOT_PLANTS, TIMEOUT, bendThird, failureOf, inBox, keep, lapsOf, lockPlay, logicBin, none, planted, playtest, positions, prebuild, runsOf, shown, speedsOf, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOAL = 'three_laps';
const inputOf = (at: string, play: object, turnUse: number, span: number) => ({ piece: at, bots: [pilot({ turn_use: turnUse })], runs: 2, seed: SEED, span, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play });

describe(`${AC[4]} the pilot's speed follows the line's curvature in 3D and its turn_use`, () => {
  for (const kind of ['yawing', 'rider'] as const) {
    for (const use of [0.8, 0.5] as const) {
      it(`${AC[4]} a pilot at turn_use ${use} keeps the ${kind === 'yawing' ? 'yawing craft' : 'line rider'} at or under ${CAP[use].toFixed(2)} m/s through the middle third of each half turn`, async () => {
        const s = await stage();
        const at = keep({ kind, course: 'climb', start: COURSE_START });
        const from = s.plays.length;
        const r = await playtest(s, inputOf(at, await lockPlay(craftIface(kind, CLIMB_GATES)), use, SPAN));
        expect([r.outcome, r.failures.map((f) => f.message)], `the pilot completes three laps: ${shown(r)}`).toEqual(['passed', []]);
        const runs = runsOf(s, at, from, 2);
        expect(runs.length, 'the replica played both runs').toBe(2);
        for (const x of runs) {
          const pos = positions(x.run.reply);
          const v = speedsOf(pos);
          const inThird = pos.flatMap((p, k) => (k > 0 && bendThird(p) ? [k] : []));
          expect(new Set(inThird.map((k) => bendThird(pos[k]!))), `run ${x.i}: its unit passes through both half turns' middle thirds`).toEqual(new Set(['first', 'second']));
          none(inThird.filter((k) => v[k]! > CAP[use]).slice(0, 5).map((k) => `step ${k}: ${v[k]!.toFixed(2)} m/s in the ${bendThird(pos[k]!)} half turn's middle third`), `run ${x.i}: at or under ${CAP[use].toFixed(2)} m/s through each middle third`);
        }
      }, TIMEOUT);
    }
  }

  it(`${AC[4]} a planted pilot that ignores curvature reaches the first turn from a standing start at 21.9 m/s, misses its gate and fails, naming it`, async () => {
    const p = await planted(PILOT_PLANTS.ignoresCurvature);
    const at = keep({ kind: 'yawing', course: 'climb', start: COURSE_START });
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await lockPlay(craftIface('yawing', CLIMB_GATES)), 0.8, 20));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(p, at, from, 2);
    expect(runs.length, 'the replica played both runs').toBe(2);
    for (const x of runs) {
      const pos = positions(x.run.reply);
      const entry = pos.findIndex((q, k) => k > 0 && q[2] > STRAIGHT);
      expect(speedsOf(pos)[entry] ?? 0, `run ${x.i}: the unit reaches the first turn at about ${FIRST_TURN_SPEED.toFixed(1)} m/s`).toBeGreaterThan(FIRST_TURN_SPEED - 0.5);
      expect(pos.some((q) => inBox(q, CLIMB_GATES['g3']!)), `run ${x.i}: its unit never enters the first turn's gate g3`).toBe(false);
      expect(lapsOf(pos, CLIMB_GATES).next, `run ${x.i}: g3 is the gate it expected next`).toBe('g3');
      failureOf(r, 'playtest.goal_missed', `bot 0 run ${x.i}`, [GOAL, 'g3'], `run ${x.i}`);
    }
  }, TIMEOUT);
});
