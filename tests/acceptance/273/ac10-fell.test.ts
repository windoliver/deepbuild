import { describe, expect, it } from 'vitest';
import { pieceOf } from '../556/helpers.ts';
import { AC, BOUNDS_TWELVE, HOLED, KILL_Y, POS, PUBLISHED, RATE, RUNS, SEED, STUCK, regionGoals, roamer, walker } from './fixtures.ts';
import { TIMEOUT, findingsOf, firstIn, freshReplica, keep, locked, logicBin, none, playtest, positions, prebuild, runSeed, runsOf, shown, stage, word } from './helpers.ts';

prebuild(() => { logicBin(); });

const BUDGET = 2000;
const GOALS = ['first', 'second', 'third'];

describe(`${AC[10]} the roamer finds the fall a walker on the graph never meets`, () => {
  it(`${AC[10]} on #183's level with the floor tile at (9, 0, 9) missing and kill_y −2, the roamer finds fell within 2,000 steps in 20 of 20 seeds, each with a track that replayed in a fresh replica without the bot puts the unit below −2 at the same step`, async () => {
    const s = await stage();
    const { at, g } = await keep(HOLED);
    const r = await playtest(s, { piece: at, bots: [roamer({ kill_y: KILL_Y, bounds: BOUNDS_TWELVE })], runs: RUNS, seed: SEED, span: { steps: BUDGET }, always: PUBLISHED, play: await locked(g) });
    expect([r.outcome, r.testsRun], `the playtest that names the roamer fails on its falls, counting 20 runs: ${shown(r)}`).toEqual(['failed', RUNS]);
    const findings = findingsOf(r);
    const fresh = await freshReplica();
    for (let i = 0; i < RUNS; i++) {
      const test = `bot 0 run ${i}`;
      const fell = findings.find((f) => f.run === test && f.kind === 'fell');
      expect(fell, `run ${i} reports fell: ${JSON.stringify(findings.map((f) => [f.run, f.kind, f.step]))}`).toBeDefined();
      expect(fell!.step! <= BUDGET && fell!.track.length > 0, `run ${i}'s fall comes within ${BUDGET} steps with the track that reproduces it: step ${fell!.step}, ${fell!.track.length} entries`).toBe(true);
      expect(r.failures.some((f) => f.test === test && f.message.startsWith('playtest.fell') && word(`step ${fell!.step}`).test(f.message)), `run ${i} fails playtest.fell naming step ${fell!.step}: ${shown(r)}`).toBe(true);
      const replay = await fresh.play({ piece: pieceOf(at), seed: fell!.seed ?? runSeed(SEED, i), span: { steps: fell!.step! + 1 }, track: fell!.track, values: [POS], frames: [] }, at);
      expect(replay['ok'], `the fresh replica replays run ${i}'s track: ${JSON.stringify(replay['error'] ?? '').slice(0, 400)}`).toBe(true);
      expect(positions(replay).findIndex((p) => p[1] < KILL_Y), `replayed without the bot, run ${i}'s track first puts the unit below ${KILL_Y} at step ${fell!.step}`).toBe(fell!.step);
    }
  }, TIMEOUT);

  it(`${AC[10]} a walker on the same level reaches every goal and finds nothing`, async () => {
    const s = await stage();
    const { at, g } = await keep(HOLED);
    const from = s.plays.length;
    const r = await playtest(s, { piece: at, bots: [walker(GOALS)], runs: 2, seed: SEED, span: { steps: 60 * RATE }, stuck: STUCK, goals: regionGoals(GOALS), play: await locked(g) });
    expect([r.outcome, r.failures.map((f) => f.message)], `the walker reaches every goal and nothing fails: ${shown(r)}`).toEqual(['passed', []]);
    none(runsOf(s, at, from, 2).flatMap((x) => (Math.min(...positions(x.run.reply).map((p) => p[1])) < 0 ? [`run ${x.i}'s unit goes below the floor`] : [])), 'no walker run falls');
    expect(GOALS.map((name) => firstIn(positions(runsOf(s, at, from, 1)[0]!.run.reply), HOLED.regions[name]!) >= 0), 'its first run enters each region').toEqual([true, true, true]);
  }, TIMEOUT);
});
