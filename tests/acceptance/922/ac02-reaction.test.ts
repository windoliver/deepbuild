import { describe, expect, it } from 'vitest';
import { AC, SEED, WALL_SOLIDS, fighter, wallArena } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, fighterRuns, keep, locked, logicBin, none, planted, playtest, prebuild, reactionEarly, shown, stage, stateOf, word, type Stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const REACTION = 0.3;

async function judged(s: Stage, rate: number): Promise<string[]> {
  const { at, b } = await keep(wallArena(rate));
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [fighter({ reaction: REACTION })], runs: 2, seed: SEED, span: { steps: 10 * rate }, play: await locked(b) });
  const runs = fighterRuns(s, at, from, 2);
  expect(runs.length, `the replica played both runs at ${rate} Hz: ${shown(r)}`).toBe(2);
  return (await Promise.all(runs.map(async (x) => reactionEarly(x.i, x.run.reply, await stateOf(s, at, x), rate, WALL_SOLIDS, REACTION)))).flat();
}

describe(`${AC[2]} the fighter's reaction is counted in seconds, as steps at the piece's own rate`, () => {
  it(`${AC[2]} with reaction 0.3 s the first fire entry is chosen no sooner than 18 steps after the enemy is first visible at 60 Hz, and no sooner than 36 steps after at 120 Hz`, async () => {
    const s = await stage();
    none(await judged(s, 60), 'at 60 Hz the first fire waits 18 steps');
    none(await judged(s, 120), 'at 120 Hz the first fire waits 36 steps');
  }, TIMEOUT);

  it(`${AC[2]} a planted fighter that counts 18 steps at every rate fires early in the 120 Hz piece and fails, naming the run and the step`, async () => {
    const said = await judged(await planted(DRIVE_PLANTS.reactionInSteps), 120);
    expect(said.length, 'the planted fighter fires early in the 120 Hz piece').toBeGreaterThan(0);
    const named = /^run (\d+): the first fire entry was chosen at step (\d+), (-?\d+) steps after/.exec(said[0]!);
    expect(named && Number(named[3]), `it fires sooner than 36 steps after the enemy is first visible: ${said[0]}`).toBeLessThan(36);
    expect([word(`run ${named![1]}`).test(said[0]!), word(`step ${named![2]}`).test(said[0]!)], `the judge names the run and the step: ${said[0]}`).toEqual([true, true]);
  }, TIMEOUT);
});
