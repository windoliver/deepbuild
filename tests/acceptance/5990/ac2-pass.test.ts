import { describe, expect, it } from 'vitest';
import { AC, GAP, LAP, PAIR, PLANTS, QUERY, shapeGap } from './fixtures.ts';
import { TIMEOUT, claimRefusal, column, fromStart, logicBin, none, planted, playtest, prebuild, raceInput, racedOf, runsOf, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

describe(`${AC[2]} a faster car passes a slower one cleanly, and a library that never passes fails its fixture`, () => {
  it(`${AC[2]} a car at skill 0.8 starting 20 m behind one at 0.3 is ahead of it by along before the end of lap 2, its shape at least 0.5 m from the other's at every step`, async () => {
    const s = await stage();
    const at = s.keep(PAIR, QUERY);
    const from = s.plays.length;
    const r = await playtest(s, raceInput(at, { runs: 1, span: 45 }));
    expect([r.outcome, r.failures.map((f) => f.message)], `the run passes race.on_course and race.ram: ${shown(r)}`).toEqual(['passed', []]);
    const [run] = runsOf(s, at, from, 1);
    expect(run, 'the replica played the run').toBeDefined();
    const c = racedOf(run!.reply, 2);
    const lap2 = c.progress.findIndex((_, k) => fromStart(c, 0, k) >= 2 * LAP);
    expect(lap2, 'the 0.8 car ends lap 2 inside the run').toBeGreaterThan(0);
    const ahead = column(c.along, 0).findIndex((a, k) => k < lap2 && a > c.along[k]![1]!);
    expect(ahead, `by along, c0 is ahead of c1 at a step before lap 2 ends at step ${lap2}`).toBeGreaterThanOrEqual(0);
    none(c.x.map((_, k) => k).filter((k) => shapeGap({ x: c.x[k]![0]!, z: c.z[k]![0]!, yaw: c.yaw[k]![0]! }, { x: c.x[k]![1]!, z: c.z[k]![1]!, yaw: c.yaw[k]![1]! }) < 0.5).slice(0, 5).map((k) => `step ${k}`), 'the two shapes stay at least 0.5 m apart at every step');
  }, TIMEOUT);

  it(`${AC[2]} a planted library that never passes follows at gap for five laps and fails the fixture, naming the car`, async () => {
    const s = await planted(PLANTS.neverPasses);
    const at = s.keep(PAIR, QUERY);
    const from = s.plays.length;
    await playtest(s, raceInput(at, { runs: 1, span: 150 }));
    const [run] = runsOf(s, at, from, 1);
    expect(run, 'the replica played the run').toBeDefined();
    const c = racedOf(run!.reply, 2);
    const five = c.progress.findIndex((_, k) => fromStart(c, 1, k) >= 5 * LAP);
    expect(five, 'the 0.3 car ends five laps inside the run').toBeGreaterThan(0);
    const behind = c.progress.slice(0, five).map((p) => p[1]! - p[0]!);
    expect(Math.min(...behind), 'the 0.8 car never gets ahead over five laps').toBeGreaterThan(0);
    expect(Math.min(...behind), `the 0.8 car closes to follow within twice gap (${2 * GAP} m)`).toBeLessThanOrEqual(2 * GAP);
    const named = claimRefusal(PLANTS.neverPasses);
    expect(Number.isInteger(named['car']), `the fixture's failure names the car: ${JSON.stringify(named)}`).toBe(true);
  }, TIMEOUT);
});
