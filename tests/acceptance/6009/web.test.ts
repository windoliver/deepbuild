import { describe, expect, it } from 'vitest';
import { KEYS } from './game.ts';
import { AC, DAY_SECONDS, TIMEOUT, keptIn, none, noonOf, replica, show, type Clock, type Row } from './helpers.ts';
import { exported, onPage, type Page, type PagePlayed } from './page.ts';

const DAY_TURNS_AT = 900;
const CLOCK: Clock = { start: noonOf(20_804), offset: 540, jumps: [{ at: DAY_TURNS_AT, by: DAY_SECONDS }] };
const SAME = ['screen', 'focus', 'hash'] as const;

async function playDaily(page: Page, hits: number): Promise<void> {
  await page.press('ArrowDown');
  await page.press('Enter');
  await page.toLevelStep(10);
  for (let n = 0; n < hits; n++) await page.press(KEYS.hit);
  await page.press(KEYS.finish);
  await page.steps(12);
}
async function twoDaysAndAPractice(page: Page): Promise<PagePlayed> {
  await playDaily(page, 1);
  await page.toStep(DAY_TURNS_AT + 20);
  await playDaily(page, 2);
  await playDaily(page, 3);
  return page.played();
}
const differences = (page: readonly Row[], theirs: readonly Row[]): string[] => page.flatMap((row, i) => SAME.filter((f) => row[f] !== theirs[i]?.[f])
  .map((f) => `step ${i}, level step ${row.level_step - 1}: ${f} is ${show(row[f])} in the web player and ${show(theirs[i]?.[f])} in the replica`));

describe('the daily journey in the web player', () => {
  it(`${AC[5]} played by keys from the title through two days and a practice run, the web player gives at every step the screen, the focus and the full-state hash of the replica's run under the same clock script`, async () => {
    const { rows, inputs, size, arrays } = await onPage(exported(CLOCK), twoDaysAndAPractice);
    expect(keptIn(arrays, 'the web player\'s shell'), 'the web player keeps both days\' first runs').toEqual({ day: 20_805, streak: 2, best: 2, results: [[20_804, 1, 1], [20_805, 2, 1]] });
    const theirs = await (await replica()).play({ inputs, steps: rows.length, clock: CLOCK, size });
    none(differences(rows, theirs.rows), 'the web player against the replica, row by row');
  }, TIMEOUT);
});
