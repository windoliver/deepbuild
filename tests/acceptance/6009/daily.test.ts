import { describe, expect, it } from 'vitest';
import { ARRAYS, LEVEL_READS, ROLL, type Obj } from './game.ts';
import {
  AC, DAY_SECONDS, NOTHING_KEPT, PLANT, Replica, TIMEOUT, act, checkedDay, dayEntries, enterDaily, failsOnlyPlanted, keptIn, levelRow, naming, none, once, replica, resultOf, rowAfter, scheduled, show,
  type Answer, type DayPlay, type Kept, type Track,
} from './helpers.ts';

const HALF_PAST_ELEVEN = 1_797_550_200;
const HALF_PAST_MIDNIGHT = 1_797_553_800;
const [LOS_ANGELES, TOKYO] = [-480, 540];
const STEPS = 120;
const INPUTS = [...enterDaily(4), act(20, 'hit'), act(33, 'hit'), act(70, 'hit')];
const startedAt = (on: Replica, start: number, offset = 0): Promise<Answer> => on.play({ inputs: INPUTS, steps: STEPS, clock: { start, offset } });
const levelHashAtStep0 = ({ rows }: Answer): string => {
  const hash = levelRow(rows, 0)?.level_hash;
  expect(hash, 'the daily level runs its step 0').toMatch(/^[0-9a-f]{16,64}$/);
  return hash!;
};
const DAY_20804 = [[0, { day: 20_804 }]];
const DAY_20805 = [[0, { day: 20_805 }]];

function replayFailures({ rows, tracks: [track] }: Answer, replayed: Obj, steps: number): string[] {
  const at = (path: string, k: number): number => Number([replayed['values'][path]?.[k]].flat()[0]);
  const last = levelRow(rows, steps - 1);
  return [
    ...Array.from({ length: steps }, (_, k) => k).flatMap((k) => ARRAYS.filter((path) => Number(levelRow(rows, k)?.values?.[path]?.[0]) !== at(path, k))
      .map((path) => `step ${k}: ${path} is ${show(levelRow(rows, k)?.values?.[path])} in the run and ${at(path, k)} in its replay`)),
    ...(replayed['final'] === last?.level_hash ? [] : [`the replay ends on ${replayed['final']}, the run on ${last?.level_hash}`]),
    ...(JSON.stringify(dayEntries({ ...track!, entries: replayed['entries'] as Obj[] })) === JSON.stringify(dayEntries(track)) ? [] : ['the replay\'s track holds another day']),
  ];
}
async function replayedThreeDaysOn(on: Replica): Promise<string[]> {
  const run = await startedAt(on, HALF_PAST_ELEVEN);
  const track: Track = run.tracks[0]!;
  expect([dayEntries(track), track.steps > 90], 'the run\'s own track holds day 20,804 at step 0 and over 90 level steps').toEqual([DAY_20804, true]);
  return replayFailures(run, await on.replayAlone(track, track.steps, { start: HALF_PAST_ELEVEN + 3 * DAY_SECONDS }), track.steps);
}

const PLAYS: DayPlay[] = [
  { day: 20_804, hits: 1, ends: 'finish' }, { day: 20_805, hits: 3, ends: 'fall' }, { day: 20_806, hits: 2, ends: 'finish' },
  { day: 20_806, hits: 4, ends: 'finish' }, { day: 20_808, hits: 1, ends: 'finish' }, { day: 20_807, hits: 4, ends: 'finish' },
];
const FIRST_FINISHES = [PLAYS[0]!, PLAYS[1]!, PLAYS[2]!, PLAYS[4]!].map(resultOf);
const kept = (day: number, streak: number, best: number, days: number): Kept => ({ day, streak, best, results: FIRST_FINISHES.slice(0, days) });

describe('the seed of the day', () => {
  const evening = once(async () => startedAt(await replica(), HALF_PAST_ELEVEN));

  it(`${AC[1]} at 23:30 UTC viewers 480 minutes behind and 540 minutes ahead both start day 20,804 on one full-state hash at the level's step 0, and an hour later both start day 20,805`, async () => {
    const on = await replica();
    for (const [instant, day] of [[HALF_PAST_ELEVEN, DAY_20804], [HALF_PAST_MIDNIGHT, DAY_20805]] as const) {
      const [west, east] = [await startedAt(on, instant, LOS_ANGELES), await startedAt(on, instant, TOKYO)];
      expect([west, east].map((a) => a.tracks.map(dayEntries)), `the day each copy's level track holds at Unix ${instant}`).toEqual([[day], [day]]);
      expect(levelHashAtStep0(east), `the level's hash at its step 0 at Unix ${instant}`).toBe(levelHashAtStep0(west));
      expect(levelRow(east.rows, 0)!.hash, `the shell's hash at the level's step 0 at Unix ${instant}`).toBe(levelRow(west.rows, 0)!.hash);
    }
  }, TIMEOUT);

  it(`${AC[1]} a planted shell that adds the viewer's offset starts the copy 540 minutes ahead on day 20,805 at 23:30 UTC and fails, naming the day and the offset`, async () => {
    const planted = await startedAt(await Replica.start(PLANT.adds_offset), HALF_PAST_ELEVEN, TOKYO);
    expect(planted.tracks.map(dayEntries), 'the day the planted copy starts').toEqual([DAY_20805]);
    const { actions } = checkedDay(20_804);
    await failsOnlyPlanted(PLANT.adds_offset, [LOS_ANGELES, TOKYO].map((offset) => ({ clock: { start: HALF_PAST_ELEVEN, offset }, actions })), [naming.day(20_805), naming.minutes(TOKYO)]);
  }, TIMEOUT);

  it(`${AC[2]} two runs of day 20,804 at different hours with the same inputs have the same full-state hash at every step, and a run of day 20,805 differs at step 0`, async () => {
    const [run, again, next] = [await evening(), await startedAt(await replica(), 20_804 * DAY_SECONDS + 3_600), await startedAt(await replica(), HALF_PAST_MIDNIGHT)];
    none(run.rows.filter((r, i) => r.hash !== again.rows[i]!.hash || r.level_hash !== again.rows[i]!.level_hash).map((r) => `step ${r.step} differs, level step ${r.level_step - 1}`), 'two runs of one day');
    expect(levelHashAtStep0(next), 'the next day\'s level differs at its step 0').not.toBe(levelHashAtStep0(run));
    expect(levelRow(next.rows, 0)!.values![ROLL], 'the seed the next day\'s level starts from').not.toEqual(levelRow(run.rows, 0)!.values![ROLL]);
  }, TIMEOUT);

  it(`${AC[2]} the level's run, replayed with the clock script 3 days on, reads day 20,804 from its track to the same final hash, and the level's logic declares no reading`, async () => {
    expect(LEVEL_READS.filter((name) => name.startsWith('reading:')), 'the readings the level declares').toEqual([]);
    none(await replayedThreeDaysOn(await replica()), 'the replay three days on against the run');
  }, TIMEOUT);

  it(`${AC[2]} a planted logic module that reads the day again at replay fails, naming step 0`, async () => {
    const failures = await replayedThreeDaysOn(await Replica.start(PLANT.rereads_day));
    expect(failures[0], 'the planted replay first differs at step 0').toMatch(/^step 0: /);
    await failsOnlyPlanted(PLANT.rereads_day, [checkedDay(20_804)], [naming.step(0)]);
  }, TIMEOUT);

  it(`${AC[3]} days 20,804, 20,805, 20,806 and 20,808 read streaks 1, 2, 3 and 1 and a best of 3, and neither a better second finish on day 20,806 nor a run on day 20,807 after 20,808 changes a result or the streak`, async () => {
    const { rows, tracks } = await (await replica()).play(scheduled(PLAYS));
    expect(tracks.map(dayEntries), 'each run, practice too, plays its own day').toEqual(PLAYS.map(({ day }) => [[0, { day }]]));
    expect(keptIn(rows[0]!, 'the first row'), 'nothing is kept before the first run').toEqual(NOTHING_KEPT);
    expect(PLAYS.map((_, i) => keptIn(rowAfter(rows, i), `the row after run ${i}`)), 'what is kept after each run').toEqual([
      kept(20_804, 1, 1, 1), kept(20_805, 2, 2, 2), kept(20_806, 3, 3, 3), kept(20_806, 3, 3, 3), kept(20_808, 1, 3, 4), kept(20_808, 1, 3, 4),
    ]);
  }, TIMEOUT);

  it(`${AC[3]} a planted shell that keeps the day's better run fails, naming day 20,806`, async () => {
    await failsOnlyPlanted(PLANT.keeps_better, [checkedDay(20_806, 2), checkedDay(20_806, 4)], [naming.day(20_806)]);
  }, TIMEOUT);

  it(`${AC[3]} a planted shell that resets the streak when the clock moves back to day 20,807 after 20,808 fails, naming day 20,807`, async () => {
    await failsOnlyPlanted(PLANT.back_resets_streak, [checkedDay(20_807), checkedDay(20_808), checkedDay(20_807)], [naming.day(20_807)]);
  }, TIMEOUT);
});
