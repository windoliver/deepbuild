import { describe, expect, it } from 'vitest';
import { AC, RUNS, SEED, fighter, rangeArena } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, errorsDiffering, fighterRuns, fireStamps, keep, locked, logicBin, none, planted, playtest, prebuild, shotsOf, shown, stage, stateOf, word, type Shot, type Stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const RATE = 60;
const SHOTS = 50;
const SPAN = 8 * RATE;
const ERROR = 2;

interface Shots { firsts: number[]; shots: Shot[][] }
const read = new WeakMap<Stage, Map<number, Promise<Shots>>>();
function shotsAt(s: Stage, appear: number): Promise<Shots> {
  const mine = read.get(s) ?? new Map<number, Promise<Shots>>();
  read.set(s, mine);
  if (!mine.has(appear)) {
    mine.set(appear, (async () => {
      const { at, b } = await keep(rangeArena({ appear }));
      const from = s.plays.length;
      const r = await playtest(s, { piece: at, bots: [fighter({ error: ERROR, fire_cone: 0.1 })], runs: RUNS, seed: SEED, span: { steps: SPAN }, play: await locked(b) });
      const runs = fighterRuns(s, at, from, RUNS);
      expect(runs.length, `the replica played the fighter's ${RUNS} runs: ${shown(r)}`).toBe(RUNS);
      return { firsts: runs.map((x) => fireStamps(x.run.reply, RATE)[0] ?? -1), shots: await Promise.all(runs.map(async (x) => shotsOf(await stateOf(s, at, x)))) };
    })());
  }
  return mine.get(appear)!;
}
const sd = (xs: number[]): number => {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
};

describe(`${AC[3]} the fighter's aim error is drawn by the run's seed and the shot's number`, () => {
  it(`${AC[3]} with error 2° the yaw errors of 1,000 seeded shots have a standard deviation between 1.8° and 2.2°, and a piece whose first entry is shifted one step later gives the same error for each shot number`, async () => {
    const s = await stage();
    const [onTime, late] = [await shotsAt(s, 0), await shotsAt(s, 1)];
    expect(onTime.shots.map((x) => x.length >= SHOTS), `each of the ${RUNS} runs fires at least ${SHOTS} shots`).toEqual(onTime.shots.map(() => true));
    const errors = onTime.shots.flatMap((x) => x.slice(0, SHOTS).map((y) => y.error));
    expect(errors.length, '1,000 shots').toBe(RUNS * SHOTS);
    const spread = sd(errors);
    expect(spread >= 1.8 && spread <= 2.2, `the standard deviation of their yaw errors, ${spread.toFixed(3)}°, lies between 1.8° and 2.2°`).toBe(true);
    expect(late.firsts, 'on the twin each run\'s first fire entry is one step later').toEqual(onTime.firsts.map((k) => k + 1));
    none(errorsDiffering(onTime.shots, late.shots, SHOTS), 'each shot number has the same yaw error when the first entry shifts one step later');
  }, TIMEOUT);

  it(`${AC[3]} a planted fighter that draws by hash(the run's seed, the step) changes the errors when the first entry shifts and fails, naming the first shot that differs`, async () => {
    const p = await planted(DRIVE_PLANTS.errorByStep);
    const [onTime, late] = [await shotsAt(p, 0), await shotsAt(p, 1)];
    expect(late.firsts, 'under the planted fighter too each run\'s first fire entry on the twin is one step later').toEqual(onTime.firsts.map((k) => k + 1));
    const i = onTime.shots.findIndex((x, k) => x.slice(0, SHOTS).some((y, n) => Math.abs(y.error - (late.shots[k]![n]?.error ?? NaN)) > 1e-9 || !late.shots[k]![n]));
    expect(i, 'the planted fighter\'s errors change when the first entry shifts').toBeGreaterThanOrEqual(0);
    const n = onTime.shots[i]!.findIndex((y, m) => !late.shots[i]![m] || Math.abs(y.error - late.shots[i]![m]!.error) > 1e-9);
    const said = errorsDiffering(onTime.shots, late.shots, SHOTS);
    expect([said.length, word(`shot ${n} of run ${i}`).test(said.join(''))], `the judge fails it, naming shot ${n} of run ${i}: ${said.join(' | ')}`).toEqual([1, true]);
  }, TIMEOUT);
});
