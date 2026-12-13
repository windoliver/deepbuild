import { describe, expect, it } from 'vitest';
import { AC, BLOCK_FACE_X, BLOCK_LEVEL, JUMP_INDEX, RATE, RUNS, SEED, STUCK, WALL_INDEX, WALL_LEVEL, regionGoals, walker } from './fixtures.ts';
import { TIMEOUT, botEntries, goalMissed, isPressOf, keep, locked, logicBin, none, playtest, positions, prebuild, runsOf, shown, stage, stuckNamed } from './helpers.ts';

prebuild(() => { logicBin(); });

const SPAN = 30 * RATE;
const inputOf = (at: string, play: object, goal: string, runs: number) => ({ piece: at, bots: [walker([goal])], runs, seed: SEED, span: { steps: SPAN }, stuck: STUCK, goals: regionGoals([goal]), play });
const all = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

describe(`${AC[4]} the walker presses the interface's jump action at a jump link and its wall action only along an open wall link`, () => {
  it(`${AC[4]} on #271's three-block level the walker reaches a goal on the 1.0 m block in 20 of 20 runs, pressing the interface's jump action`, async () => {
    const s = await stage();
    const { at, g } = await keep(BLOCK_LEVEL);
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await locked(g), 'block', RUNS));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes 20 runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.filter((x) => botEntries(x.run.reply).some(isPressOf(JUMP_INDEX))).map((x) => x.i), 'the walker presses jump in each of the 20 runs').toEqual(all(RUNS));
  }, TIMEOUT);

  it(`${AC[4]} a planted piece whose jump action does nothing leaves every run stuck at the 1.0 m block's foot, naming the step`, async () => {
    const s = await stage();
    const { at, g } = await keep(BLOCK_LEVEL, { jumps: false });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await locked(g), 'block', RUNS));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.filter((x) => botEntries(x.run.reply).some(isPressOf(JUMP_INDEX))).map((x) => x.i), 'the walker presses jump in each of the 20 runs').toEqual(all(RUNS));
    none(runs.flatMap((x) => {
      const last = positions(x.run.reply).at(-1);
      return last && last[0] < BLOCK_FACE_X && last[0] > BLOCK_FACE_X - 1 && Math.abs(last[1]) < 1e-9 ? [] : [`run ${x.i} ends at ${JSON.stringify(last)}, not on the floor within 1 m of the block's face`];
    }), 'each run ends on the floor at the block\'s foot');
    none(runs.flatMap((x) => stuckNamed(r, x.i, positions(x.run.reply), STUCK.by, STUCK.within.steps)), 'each run fails playtest.stuck naming the step its unit last moved');
  }, TIMEOUT);

  it(`${AC[4]} a goal on the 3 m wall box is reached where the piece's link overlay opens the wall link, and where it stays closed the walker never presses the wall action and misses that goal`, async () => {
    const s = await stage();
    const open = await keep(WALL_LEVEL, { wallOpen: true });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(open.at, await locked(open.g), 'wall_top', 2));
    expect([r.outcome, r.failures.map((f) => f.message)], `with the wall link open the walker reaches the box's top: ${shown(r)}`).toEqual(['passed', []]);
    expect(runsOf(s, open.at, from, 2).map((x) => botEntries(x.run.reply).some(isPressOf(WALL_INDEX))), 'it presses the wall action in both runs').toEqual([true, true]);
    const closed = await keep(WALL_LEVEL, { wallOpen: false });
    const from2 = s.plays.length;
    const shut = await playtest(s, inputOf(closed.at, await locked(closed.g), 'wall_top', 1));
    goalMissed(shut, 'wall_top', 'the run whose overlay keeps the wall link closed');
    const [x] = runsOf(s, closed.at, from2, 1);
    expect(x && botEntries(x.run.reply).some(isPressOf(WALL_INDEX)), `the walker plays that run and never presses the wall action: ${shown(shut)}`).toBe(false);
  }, TIMEOUT);
});
