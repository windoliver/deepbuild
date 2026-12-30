import { describe, expect, it } from 'vitest';
import { TIMEOUT, canon, none } from '../184/helpers.ts';
import { prebuild, useTemp } from '../291/helpers.ts';
import { shown } from '../556/helpers.ts';
import { EAST_WORDS, INDEX, RUNS, START } from './fixtures.ts';
import { crawl, entriesOnMoves, hex, mistakesOnRoute, valueOfPressEast, wordsTheCrawlerReads } from './stage.ts';

prebuild('deep-show');
const temp = useTemp();
const PLANT = 'bot-writes-first-action';

async function crawledBesideAPress(plant?: string) {
  const pressed = valueOfPressEast(temp());
  expect(canon(pressed), 'a D press writes the east index with repeat 0').toBe(canon({ action: INDEX.east, repeat: 0 }));
  const words = await wordsTheCrawlerReads(pressed);
  expect(hex(words), 'the crawler reads a D press as an action, the east index, repeat 0 and 0').toBe(hex(EAST_WORDS));
  const { result, runs } = await crawl(plant);
  return { result, runs, mistakes: runs.flatMap((run) => mistakesOnRoute(run, pressed, words)) };
}

describe('#557.9d26d95a the descender plays a keyboard crawler through the actions its interface names', () => {
  it('#557.9d26d95a the descender walks north, east, south and west to the exit in every run, and its entry for a listed move east row is the east index with repeat 0, byte for byte a D press\'s', async () => {
    const { result, runs, mistakes } = await crawledBesideAPress();
    none(mistakes, 'the descender\'s entries along the crawler\'s one corridor');
    expect(runs.filter((run) => !run.won.some((v) => v >= 1)).map((run) => run.name), 'every run takes the stairs').toEqual([]);
    expect([result.outcome, result.testsRun], `the playtest passes and counts its runs: ${shown(result)}`).toEqual(['passed', RUNS]);
  }, TIMEOUT);

  it(`#557.9d26d95a planted ${PLANT}: a bot that writes the control's first action for every row only ever moves north and fails playtest.band, naming the descender and its share`, async () => {
    const { result, runs, mistakes } = await crawledBesideAPress(PLANT);
    for (const run of runs) {
      expect(mistakes.some((m) => m.startsWith(`${run.name}: the entry for the listed move east row`)), `${run.name}: the planted bot's entry for a listed move east row isn't a D press's: ${mistakes.slice(0, 6).join(' | ')}`).toBe(true);
      expect(entriesOnMoves(run).every((e) => e['value']['action'] === INDEX.north), `${run.name}: every entry the planted bot writes on the control is its first action`).toBe(true);
      const onlyNorth = run.cells.every(([x, y], k) => x === START[0] && y! <= (run.cells[k - 1]?.[1] ?? START[1]));
      expect([onlyNorth, run.cells.at(-1)![1]! < START[1]], `${run.name}: the planted bot's hero moves, and only north`).toEqual([true, true]);
    }
    const share = runs.filter((run) => run.won.some((v) => v >= 1)).length / RUNS;
    expect(share, 'no planted run takes the stairs').toBe(0);
    expect(result.outcome, `the planted bot's playtest fails: ${shown(result)}`).toBe('failed');
    const band = result.failures.find((f) => f.message.startsWith('playtest.band'));
    expect(band, `the planted bot fails playtest.band: ${shown(result)}`).toBeDefined();
    expect([/\bdescender\b/.test(band!.message), /\bshare 0(?![.\d])/.test(band!.message)], `the band's failure names the descender and its share: ${band!.message}`).toEqual([true, true]);
  }, TIMEOUT);
});
