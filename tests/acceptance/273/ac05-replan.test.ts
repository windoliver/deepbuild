import { describe, expect, it } from 'vitest';
import { AC, LANES, PUSH, RATE, SEED, STUCK, regionGoals, walker } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, keep, locked, logicBin, none, planted, playtest, positions, prebuild, runsOf, shown, stage, stuckNamed } from './helpers.ts';

prebuild(() => { logicBin(); });

const inputOf = (at: string, play: object) => ({ piece: at, bots: [walker(['east'])], runs: 2, seed: SEED, span: { steps: 60 * RATE }, stuck: STUCK, goals: regionGoals(['east']), play });
const DIVIDER = { x0: 5.8, x1: 6.2 };

describe(`${AC[5]} the walker plans again when its unit strays from its route`, () => {
  it(`${AC[5]} a piece whose rules push its unit 3 m off its route at step 300, across the lanes' divider, still reaches the region`, async () => {
    const s = await stage();
    const { at, g } = await keep(LANES, { push: PUSH });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await locked(g)));
    expect([r.outcome, r.failures.map((f) => f.message)], `the walker reaches the region after the push: ${shown(r)}`).toEqual(['passed', []]);
    const runs = runsOf(s, at, from, 2);
    expect(runs.length, 'the replica played both runs of the walker').toBe(2);
    none(runs.flatMap((x) => {
      const xs = positions(x.run.reply);
      const [before, after] = [xs[PUSH.step - 1], xs[PUSH.step]];
      return before && after && before[0] < DIVIDER.x0 && after[0] > DIVIDER.x1 && Math.abs(after[0] - before[0] - PUSH.by[0]) < 0.2 ? [] : [`run ${x.i}: at step ${PUSH.step} the unit goes from ${JSON.stringify(before)} to ${JSON.stringify(after)}, not 3 m across the divider`];
    }), 'in each run the push carries the unit 3 m from the west lane, where its route runs, across the divider');
  }, TIMEOUT);

  it(`${AC[5]} a planted walker that never plans again ends stuck, naming the step`, async () => {
    const p = await planted(DRIVE_PLANTS.neverReplans);
    const { at, g } = await keep(LANES, { push: PUSH });
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await locked(g)));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(p, at, from, 2);
    expect(runs.length, 'the planted walker plays both runs').toBe(2);
    none(runs.flatMap((x) => stuckNamed(r, x.i, positions(x.run.reply), STUCK.by, STUCK.within.steps)), 'each run fails playtest.stuck naming the step its unit last moved');
  }, TIMEOUT);
});
