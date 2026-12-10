import { describe, expect, it } from 'vitest';
import { AC, RATE, RUNS, SEED, STUCK, TWELVE, regionGoals, walker } from './fixtures.ts';
import { TIMEOUT, botEntries, firstIn, isLook, isMove, keep, locked, logicBin, none, positions, prebuild, runsOf, shown, stage, stuckNamed, playtest } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOALS = ['first', 'second', 'third'];
const SPAN = 60 * RATE;
const inputOf = (at: string, play: object) => ({ piece: at, bots: [walker(GOALS)], runs: RUNS, seed: SEED, span: { steps: SPAN }, stuck: STUCK, goals: regionGoals(GOALS), play });

describe(`${AC[2]} the walker reaches #183's three goal regions in order through the piece's move stick and look`, () => {
  it(`${AC[2]} a walker with to naming the three goal regions reaches them in that order in every one of 20 seeded runs within a 60 s span, writing move and look entries as the bot`, async () => {
    const s = await stage();
    const { at, g } = await keep(TWELVE);
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await locked(g)));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes 20 runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, 'the replica played 20 runs of the walker').toBe(RUNS);
    none(runs.flatMap((x) => {
      const e = botEntries(x.run.reply);
      const steps = GOALS.map((name) => firstIn(positions(x.run.reply), TWELVE.regions[name]!));
      const ordered = steps.every((k, j) => k >= 0 && k < SPAN && (j === 0 || k > steps[j - 1]!));
      return [...(e.some(isMove) && e.some(isLook) ? [] : [`run ${x.i} holds no move or no look entry of the walker`]), ...(ordered ? [] : [`run ${x.i} reaches the regions at steps ${JSON.stringify(steps)}, not in order within ${SPAN}`])];
    }), 'every run reaches first, second and third in that order through move and look entries');
  }, TIMEOUT);

  it(`${AC[2]} a planted piece that ignores the move stick leaves every run stuck, failing playtest.stuck and naming the step its unit last moved`, async () => {
    const s = await stage();
    const { at, g } = await keep(TWELVE, { ignoresStick: true });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await locked(g)));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.filter((x) => botEntries(x.run.reply).some(isMove)).map((x) => x.i), 'the walker writes move entries in each of the 20 runs').toEqual(Array.from({ length: RUNS }, (_, i) => i));
    none(runs.flatMap((x) => stuckNamed(r, x.i, positions(x.run.reply), STUCK.by, STUCK.within.steps)), 'each run fails playtest.stuck naming the step its unit last moved');
  }, TIMEOUT);
});
