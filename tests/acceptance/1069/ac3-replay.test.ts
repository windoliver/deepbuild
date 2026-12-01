import { describe, expect, it } from 'vitest';
import { canon } from '../184/helpers.ts';
import { none } from '../939/helpers.ts';
import { AC, GAP_COURSE, HERO, JITTER, RUNS, SPAN, goalsOf, jumper } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, logicBin, prebuild } from './helpers.ts';
import { crossingDiffering, fuelDiffering, fuelTotals } from './judges.ts';
import {
  botEntries, courseInput, keep, lockedSide, ownPlay, planted, playtest, policyOf, runsOf, shown, stage, stepOfEntry, valuesAt, word,
  type Obj, type Result, type RunPlay, type Stage,
} from './stage.ts';

prebuild(() => { logicBin(); });

interface Crossed { r: Result; runs: RunPlay[]; crossed: boolean[]; firsts: number[] }
const read = new WeakMap<Stage, Map<number, Promise<Crossed>>>();
function crossings(s: Stage, listFrom: number): Promise<Crossed> {
  const mine = read.get(s) ?? new Map<number, Promise<Crossed>>();
  read.set(s, mine);
  if (!mine.has(listFrom)) {
    mine.set(listFrom, (async () => {
      const at = keep({ course: GAP_COURSE, listFrom });
      const from = s.plays.length;
      const r = await playtest(s, courseInput(at, await lockedSide(GAP_COURSE), { bots: [jumper(JITTER, Object.keys(GAP_COURSE.regions))], goals: goalsOf(['gap'], false), stuck: undefined }));
      const runs = runsOf(s, at, from, RUNS);
      return {
        r, runs,
        crossed: runs.map((x) => valuesAt(x.run.reply, `${HERO}.gap`).some((v) => v >= 1)),
        firsts: runs.map((x) => Math.min(...botEntries(x.run.reply).map(stepOfEntry))),
      };
    })());
  }
  return mine.get(listFrom)!;
}
const sameEntries = (a: Obj[], b: Obj[]): string[] => {
  const shown = (e: Obj): string => canon({ t: e['t'], control: e['control'], value: e['value'], writer: e['writer'] });
  const [x, y] = [a.map(shown), b.map(shown)];
  const k = x.findIndex((v, i) => v !== y[i]);
  return x.length === y.length && k < 0 ? [] : [`entry ${k < 0 ? Math.min(x.length, y.length) : k}: ${x[k] ?? 'none'}, where the policy bot's play holds ${y[k] ?? 'none'}`];
};
const policyPlay = (s: Stage, at: string, x: RunPlay): Promise<Obj> =>
  ownPlay(s, at, { seed: x.seed, span: { steps: SPAN }, bot: policyOf(botEntries(x.run.reply)), values: [], frames: [], play: x.run.call['play'] });

describe(`${AC[3]} every jumper run replays from its track alone and costs the piece no fuel, and its jitter is drawn by the link, not the step`, () => {
  it(`${AC[3]} every jumper run replays without the bot to the same full-state hashes at every checkpoint, and the logic fuel at each step equals that of a policy bot sending the same entries`, async () => {
    const s = await stage();
    const { r, runs } = await crossings(s, 0);
    const at = keep({ course: GAP_COURSE });
    expect(runs.filter((x) => botEntries(x.run.reply).length > 0).map((x) => x.i), `each of the ${RUNS} runs holds the jumper's entries: ${shown(r)}`).toEqual(Array.from({ length: RUNS }, (_, i) => i));
    expect([r.testsRun, r.failures.filter((f) => f.message.startsWith('playtest.replay')).map((f) => f.message)], `the playtest counts ${RUNS} runs and no replay differs: ${shown(r)}`).toEqual([RUNS, []]);
    for (const x of runs) {
      const replay = x.replay;
      expect(replay && replay.call['bot'], `run ${x.i} is played again from its track with no bot`).toBeUndefined();
      const [ours, theirs] = [x.run.reply['checkpoints'] as Obj[], replay!.reply['checkpoints'] as Obj[]];
      expect(ours.length, `run ${x.i} records checkpoints`).toBeGreaterThan(0);
      expect([canon(theirs), replay!.reply['final']], `run ${x.i}'s replay reaches the same full-state hash at every checkpoint and at the end`).toEqual([canon(ours), x.run.reply['final']]);
      const policy = await policyPlay(s, at, x);
      none(sameEntries(botEntries(x.run.reply), botEntries(policy)), `run ${x.i}: the policy bot sends the jumper's entries`);
      none(fuelDiffering(x.run.reply['fuel'], policy['fuel']), `run ${x.i}: the logic fuel at each step equals the policy bot's`);
    }
  }, TIMEOUT);

  it(`${AC[3]} a planted jumper hosted in the piece's logic charges its search to the piece and fails, naming the first step whose fuel differs`, async () => {
    const s = await stage();
    const p = await planted(DRIVE_PLANTS.inPiece);
    const at = keep({ course: GAP_COURSE });
    const from = p.plays.length;
    const r = await playtest(p, courseInput(at, await lockedSide(GAP_COURSE), { runs: 1, goals: goalsOf(['gap'], false) }));
    const [x] = runsOf(p, at, from, 1);
    expect(x && botEntries(x.run.reply).length, `the planted jumper plays its run: ${shown(r)}`).toBeGreaterThan(0);
    const policy = await policyPlay(s, at, x!);
    none(sameEntries(botEntries(x!.run.reply), botEntries(policy)), 'the policy bot sends the planted jumper\'s entries');
    const [ran, sent] = [fuelTotals(x!.run.reply['fuel']), fuelTotals(policy['fuel'])];
    const k = ran.findIndex((v, i) => v !== sent[i]);
    expect(k, 'the planted jumper\'s run takes other logic fuel than the policy bot\'s at some step').toBeGreaterThanOrEqual(0);
    expect(ran[k]!, `at step ${k} the piece is charged the search: more fuel than the policy bot's`).toBeGreaterThan(sent[k]!);
    const said = fuelDiffering(x!.run.reply['fuel'], policy['fuel']);
    expect([said.length, word(`step ${k}`).test(said.join(''))], `the judge fails it, naming step ${k}: ${said.join(' | ')}`).toEqual([1, true]);
  }, TIMEOUT);

  it(`${AC[3]} at jitter ${JITTER} the same of 20 runs cross the gap when the piece's first entry shifts 1 step later, and a planted jumper that draws its jitter by hash(the run's seed, the step) changes which cross and fails, naming the first run that differs`, async () => {
    const s = await stage();
    const [onTime, late] = [await crossings(s, 0), await crossings(s, 1)];
    expect([onTime.runs.length, late.runs.length], `each piece plays ${RUNS} runs of the jumper`).toEqual([RUNS, RUNS]);
    expect(onTime.firsts.filter((k) => !Number.isFinite(k)).length, 'each run holds the jumper\'s entries').toBe(0);
    expect(late.firsts, 'on the twin each run\'s first entry is 1 step later').toEqual(onTime.firsts.map((k) => k + 1));
    expect([onTime.crossed.includes(true), onTime.crossed.includes(false)], `at jitter ${JITTER} some runs cross the gap and some don't: ${JSON.stringify(onTime.crossed)}`).toEqual([true, true]);
    none(crossingDiffering(onTime.crossed, late.crossed), 'the same runs cross the gap when the first entry shifts 1 step later');
    const p = await planted(DRIVE_PLANTS.byStep);
    const [pOnTime, pLate] = [await crossings(p, 0), await crossings(p, 1)];
    expect(pLate.firsts, 'under the planted jumper too each run\'s first entry on the twin is 1 step later').toEqual(pOnTime.firsts.map((k) => k + 1));
    const i = pOnTime.crossed.findIndex((v, k) => v !== pLate.crossed[k]);
    expect(i, `the planted jumper changes which runs cross: ${JSON.stringify([pOnTime.crossed, pLate.crossed])}`).toBeGreaterThanOrEqual(0);
    const said = crossingDiffering(pOnTime.crossed, pLate.crossed);
    expect([said.length, word(`run ${i}`).test(said.join(''))], `the judge fails it, naming run ${i}: ${said.join(' | ')}`).toEqual([1, true]);
  }, TIMEOUT);
});
