import { describe, expect, it } from 'vitest';
import { AC, BAND, JUMP_INDEX, PIT_LEVEL, RATE, RUNS, SEED, STUCK, regionGoals, walker } from './fixtures.ts';
import {
  DRIVE_PLANTS, TIMEOUT, botEntries, crossingDiffering, firstIn, isPressOf, keep, locked, logicBin, none, planted, playtest, positions, prebuild, runsOf, shown, stage, stepOfEntry, stuckNamed, word,
  type Result, type RunPlay, type Stage,
} from './helpers.ts';

prebuild(() => { logicBin(); });

const SPAN = 15 * RATE;
const FAR = PIT_LEVEL.regions['far']!;
const jumpPresses = (x: RunPlay): number => botEntries(x.run.reply).filter(isPressOf(JUMP_INDEX)).length;
const crossed = (x: RunPlay): boolean => firstIn(positions(x.run.reply), FAR) >= 0;
const inputOf = (at: string, play: object, jitter: number, runs: number, more: object = {}) => ({
  piece: at, bots: [{ ...walker(['far'], { skill: { jitter } }), ...more }], runs, seed: SEED, span: { steps: SPAN }, stuck: STUCK, goals: regionGoals(['far']), play,
});

interface Crossings { r: Result; runs: RunPlay[]; crossed: boolean[]; firsts: number[] }
const read = new WeakMap<Stage, Map<number, Promise<Crossings>>>();
function jittered(s: Stage, listFrom: number): Promise<Crossings> {
  const mine = read.get(s) ?? new Map<number, Promise<Crossings>>();
  read.set(s, mine);
  if (!mine.has(listFrom)) {
    mine.set(listFrom, (async () => {
      const { at, g } = await keep(PIT_LEVEL, { listFrom });
      const from = s.plays.length;
      const r = await playtest(s, inputOf(at, await locked(g), 8, RUNS, { share: { far: [...BAND] } }));
      const runs = runsOf(s, at, from, RUNS);
      return { r, runs, crossed: runs.map(crossed), firsts: runs.map((x) => Math.min(...botEntries(x.run.reply).map(stepOfEntry))) };
    })());
  }
  return mine.get(listFrom)!;
}

describe(`${AC[9]} on #271's gap course the walker presses jump at take-off and again at the peak, with its jitter drawn by the link`, () => {
  it(`${AC[9]} walkers with jitter 0 cross the 3.5 m pit in 20 of 20 runs, pressing jump twice`, async () => {
    const s = await stage();
    const { at, g } = await keep(PIT_LEVEL);
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await locked(g), 0, RUNS));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes 20 runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.map(jumpPresses), 'each of the 20 runs presses jump twice').toEqual(Array.from({ length: RUNS }, () => 2));
  }, TIMEOUT);

  it(`${AC[9]} a planted walker that presses once falls into the pit and ends stuck, naming the step`, async () => {
    const p = await planted(DRIVE_PLANTS.pressesOnce);
    const { at, g } = await keep(PIT_LEVEL);
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await locked(g), 0, 2));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const runs = runsOf(p, at, from, 2);
    expect(runs.map((x) => [jumpPresses(x), crossed(x), Math.min(...positions(x.run.reply).map((v) => v[1])) < -1]), 'each run presses jump once, never reaches the far floor and falls into the pit').toEqual([[1, false, true], [1, false, true]]);
    none(runs.flatMap((x) => stuckNamed(r, x.i, positions(x.run.reply), STUCK.by, STUCK.within.steps)), 'each run fails playtest.stuck naming the step its unit last moved');
  }, TIMEOUT);

  it(`${AC[9]} walkers with jitter 8 in a 60 Hz piece cross in a share inside the brief's band, the same runs cross when the piece's first entry shifts one step later, and a planted walker that draws by hash(the run's seed, the step) changes which cross and fails, naming the first run that differs`, async () => {
    const s = await stage();
    const [onTime, late] = [await jittered(s, 0), await jittered(s, 1)];
    expect([onTime.runs.length, late.runs.length], 'each piece plays 20 runs of the walker').toEqual([RUNS, RUNS]);
    const share = onTime.crossed.filter(Boolean).length / RUNS;
    expect(share >= BAND[0] && share <= BAND[1], `the share of runs that cross, ${share}, lies inside the band [${BAND.join(', ')}]: ${JSON.stringify(onTime.crossed)}`).toBe(true);
    expect(onTime.r.failures.filter((f) => f.message.startsWith('playtest.band')).map((f) => f.message), `the playtest holds the band: ${shown(onTime.r)}`).toEqual([]);
    expect(late.firsts, 'on the twin each run\'s first entry is 1 step later').toEqual(onTime.firsts.map((k) => k + 1));
    none(crossingDiffering(onTime.crossed, late.crossed), 'the same runs cross when the first entry shifts 1 step later');
    const p = await planted(DRIVE_PLANTS.byStep);
    const [pOnTime, pLate] = [await jittered(p, 0), await jittered(p, 1)];
    expect(pLate.firsts, 'under the planted walker too each run\'s first entry on the twin is 1 step later').toEqual(pOnTime.firsts.map((k) => k + 1));
    const i = pOnTime.crossed.findIndex((v, k) => v !== pLate.crossed[k]);
    expect(i, `the planted walker changes which runs cross: ${JSON.stringify([pOnTime.crossed, pLate.crossed])}`).toBeGreaterThanOrEqual(0);
    const said = crossingDiffering(pOnTime.crossed, pLate.crossed);
    expect([said.length, word(`run ${i}`).test(said.join(''))], `the judge fails it, naming run ${i}: ${said.join(' | ')}`).toEqual([1, true]);
  }, TIMEOUT);
});
