import { describe, expect, it } from 'vitest';
import { AC, RUNS, SEED, WALL_SOLIDS, fighter, wallArena } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, blockedAt, fighterRuns, fireStamps, firesThroughWall, keep, locked, logicBin, none, planted, playtest, prebuild, shown, stage, stateOf, word, type Stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const RATE = 60;
const SPAN = 10 * RATE;

async function played(s: Stage, runs: number) {
  const { at, b } = await keep(wallArena(RATE));
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [fighter()], runs, seed: SEED, span: { steps: SPAN }, play: await locked(b) });
  const plays = fighterRuns(s, at, from, runs);
  expect(plays.length, `the replica played the fighter's ${runs} runs: ${shown(r)}`).toBe(runs);
  return Promise.all(plays.map(async (x) => ({ x, st: await stateOf(s, at, x) })));
}

describe(`${AC[1]} the fighter fires only along a clear line through the level's static shapes`, () => {
  it(`${AC[1]} over 20 seeded runs with the enemy walking out from behind a wall 3 m tall and 6 m wide, the fighter writes no fire entry chosen where its eye-to-centre segment meets the wall, and fires in every run once the enemy is clear`, async () => {
    const runs = await played(await stage(), RUNS);
    for (const { x, st } of runs) {
      none(firesThroughWall(x.i, x.run.reply, st, RATE, WALL_SOLIDS), `run ${x.i}: no fire entry chosen through the wall`);
      expect(fireStamps(x.run.reply, RATE).filter((s) => !blockedAt(st, s - 1, WALL_SOLIDS)).length, `run ${x.i}: the fighter fires once the enemy is clear`).toBeGreaterThan(0);
    }
  }, TIMEOUT);

  it(`${AC[1]} a planted fighter that skips the sight test fires through the wall and fails, naming the run and the step`, async () => {
    const runs = await played(await planted(DRIVE_PLANTS.skipsSight), 2);
    const said = runs.flatMap(({ x, st }) => firesThroughWall(x.i, x.run.reply, st, RATE, WALL_SOLIDS));
    expect(said.length, 'the planted fighter writes a fire entry chosen through the wall').toBeGreaterThan(0);
    const { x, st } = runs.find((y) => firesThroughWall(y.x.i, y.x.run.reply, y.st, RATE, WALL_SOLIDS).length > 0)!;
    const chosen = fireStamps(x.run.reply, RATE).find((s) => blockedAt(st, s - 1, WALL_SOLIDS))! - 1;
    expect([word(`run ${x.i}`).test(said[0]!), word(`step ${chosen}`).test(said[0]!)], `the judge names run ${x.i} and step ${chosen}: ${said[0]}`).toEqual([true, true]);
  }, TIMEOUT);
});
