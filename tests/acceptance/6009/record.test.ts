import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DAILY, RULES, SCORE, type Obj } from './game.ts';
import {
  AC, NOTHING_KEPT, PLANT, TIMEOUT, checkDaily, checkedDay, failsOnlyPlanted, gameWith, keptIn, naming, noonOf, replica, resultOf, scheduled, show, type DayPlay, type Kept,
} from './helpers.ts';

const PLAYS: DayPlay[] = Array.from({ length: 70 }, (_, i) => ({ day: 20_804 + i, hits: i % 5, ends: i % 7 === 3 ? 'fall' : 'finish' }));
const LAST_64: Kept = { day: 20_873, streak: 70, best: 70, results: PLAYS.slice(6).map(resultOf) };
const STORE = 'seventy days';

async function openedAgain(launch: 'relaunch' | 'fresh'): Promise<Kept[]> {
  const { rows, track } = await (await replica()).play({ inputs: [], steps: 3, clock: { start: noonOf(20_873) }, store: STORE, launch });
  expect(track, `the ${launch} opens nothing by hand`).toEqual([]);
  return rows.map((row) => keptIn(row, `the ${launch}'s step ${row.step}`));
}
const throughout = (kept: Kept): Kept[] => [kept, kept, kept];
function deleteRecords(folder: string): void {
  const records = readdirSync(folder).filter((name) => name.endsWith('.profile'));
  expect(records.length, 'the profile records there are to delete').toBeGreaterThan(0);
  for (const name of records) rmSync(join(folder, name));
}

describe('the daily results in the shell\'s profile record', () => {
  it(`${AC[4]} after 70 days the profile record holds the last 64 in order with each score and win, a relaunch has them and the streak, start fresh runs with none and keeps them, and delete clears them`, async () => {
    const { profiles } = await (await replica()).play({ ...scheduled(PLAYS), store: STORE, launch: 'first' });
    const file = profiles.at(-1)?.['file'];
    expect(typeof file, `the shell writes its profile record to a file: ${show(profiles.at(-1))}`).toBe('string');
    const record = JSON.parse(readFileSync(String(file), 'utf8')) as Obj;
    expect(keptIn(record['arrays'], 'the profile record'), 'the last 64 days in the profile record').toEqual(LAST_64);
    expect(await openedAgain('relaunch'), 'a relaunch has them back').toEqual(throughout(LAST_64));
    expect(await openedAgain('fresh'), 'start fresh runs with none').toEqual(throughout(NOTHING_KEPT));
    expect(await openedAgain('relaunch'), 'start fresh kept them').toEqual(throughout(LAST_64));
    deleteRecords(dirname(String(file)));
    expect(await openedAgain('relaunch'), 'delete clears them').toEqual(throughout(NOTHING_KEPT));
  }, TIMEOUT);

  it(`${AC[4]} a planted shell that keeps the results outside the profile record loses them on a relaunch and fails, naming the array`, async () => {
    await failsOnlyPlanted(PLANT.outside_profile, [checkedDay(20_804), checkedDay(20_805)], [naming.dailyArray]);
  }, TIMEOUT);
});

describe('a daily the shell can\'t play', () => {
  const REFUSED: [field: string, daily: Obj][] = [
    ['level', { level: 1, score: SCORE }],
    ['score', { ...DAILY, score: `${RULES}.no_such_array` }],
    ['score', { ...DAILY, score: 'nobody.score' }],
  ];
  it(`${AC[6]} a daily.level past the shell's levels and a daily.score its level doesn't hold are each refused at check with shell.daily, naming the field`, async () => {
    const on = await replica();
    const admitted = await on.play({ inputs: [], steps: 1, clock: { start: noonOf(20_804) } });
    expect(admitted.refused, 'the shell whose daily is right is admitted').toBeNull();
    for (const [field, daily] of REFUSED) {
      const shell = gameWith(daily);
      const { refused, rows } = await on.launch({ inputs: [], steps: 1, clock: { start: noonOf(20_804) } }, shell);
      expect([refused?.['code'], rows.length], `daily ${show(daily)} is refused before any step: ${show(refused)}`).toEqual(['shell.daily', 0]);
      const named = new RegExp(`\\bdaily[./]${field}\\b`);
      expect(String(refused?.['message']), 'the refusal names the field').toMatch(named);
      const { outcome, failures } = await checkDaily(on, [checkedDay(20_804)], shell);
      expect([outcome, failures.some((f) => f.includes('shell.daily') && named.test(f))], `the check fails with the refusal: ${show(failures)}`).toEqual(['failed', true]);
    }
  }, TIMEOUT);
});
