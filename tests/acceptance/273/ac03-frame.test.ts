import { describe, expect, it } from 'vitest';
import { AC, CORRIDOR, CORRIDOR_ROUTE_X, FULL, RATE, SEED, STUCK, regionGoals, walker, type V3 } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, botEntries, distanceToRoute, goalMissed, isMove, keep, locked, logicBin, none, planted, playtest, positions, prebuild, runsOf, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const ROUTE: V3[] = [CORRIDOR.start, [CORRIDOR_ROUTE_X, 0, 4.95], [9.05, 0, 4.95]];
const inputOf = (at: string, play: object) => ({ piece: at, bots: [walker(['end'])], runs: 2, seed: SEED, span: { steps: 20 * RATE }, stuck: STUCK, goals: regionGoals(['end']), play });
const firstMove = (reply: object): unknown => {
  const e = botEntries(reply as never).find(isMove);
  return e ? [e['value']['x'], e['value']['y']] : null;
};
function firstMetre(xs: readonly V3[]): V3[] {
  const k = xs.findIndex((p) => Math.hypot(p[0] - CORRIDOR.start[0], p[2] - CORRIDOR.start[2]) >= 1);
  return xs.slice(0, k < 0 ? xs.length : k + 1);
}

describe(`${AC[3]} the walker writes its move stick in its unit's own frame`, () => {
  it(`${AC[3]} with the unit at a heading of −90° and its first route node straight along +Z, the walker's first move entry is (−64, 0) and the unit's first metre stays within 0.3 m of its route`, async () => {
    const s = await stage();
    const { at, g } = await keep(CORRIDOR);
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await locked(g)));
    expect([r.outcome, r.failures.map((f) => f.message)], `the walker reaches the corridor's end: ${shown(r)}`).toEqual(['passed', []]);
    const runs = runsOf(s, at, from, 2);
    expect(runs.length, 'the replica played both runs of the walker').toBe(2);
    for (const x of runs) {
      expect(firstMove(x.run.reply), `run ${x.i}: the walker's first move entry is the left stick at (−64, 0)`).toEqual([-FULL, 0]);
      const metre = firstMetre(positions(x.run.reply));
      expect(Math.hypot(metre.at(-1)![0] - CORRIDOR.start[0], metre.at(-1)![2] - CORRIDOR.start[2]), `run ${x.i}: its unit travels a metre`).toBeGreaterThanOrEqual(1);
      none(metre.flatMap((p, k) => (distanceToRoute(p, ROUTE) <= 0.3 ? [] : [`step ${k}: (${p.join(', ')}) lies ${distanceToRoute(p, ROUTE).toFixed(3)} m from the route`])), `run ${x.i}: the unit's first metre stays within 0.3 m of its route`);
    }
  }, TIMEOUT);

  it(`${AC[3]} a planted walker that writes the stick in world axes sends (0, 64), misses every region and fails playtest.goal_missed, naming the goal`, async () => {
    const p = await planted(DRIVE_PLANTS.worldStick);
    const { at, g } = await keep(CORRIDOR);
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await locked(g)));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    goalMissed(r, 'end', 'the walker that writes its stick in world axes');
    const runs = runsOf(p, at, from, 2);
    expect(runs.map((x) => firstMove(x.run.reply)), 'its first move entry in each run is (0, 64)').toEqual([[0, FULL], [0, FULL]]);
  }, TIMEOUT);
});
