import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DOC, TIMEOUT, binOf, cpuFailures, failsNaming, frameCost, inconclusiveFailures, measuredRead, none, onReferenceMac, readAfterShows,
  sortingGame, useBuilds, useTemp,
} from './helpers.ts';

const ID = CRITERIA[2];
useBuilds(['show']);
const temp = useTemp();

describe(`${ID} the logic item that sorts 10,000 rows every step reads first among CPU rows`, () => {
  it(`${ID} the first CPU row is the sorting item with its fuel, and the rows' CPU times sum to the frame's within 5%`, () => {
    const ev = temp();
    const [reply] = readAfterShows(binOf('show'), ev, DOC(10), [sortingGame(ev)], [frameCost(DOC(10), { at: 'step' })], 'the sorting game');
    if (!onReferenceMac()) {
      none(inconclusiveFailures(reply, /reference Mac/i), 'off the reference Mac, the read of the sorting game');
      return;
    }
    const read = measuredRead(reply, 'the sorting game');
    none(cpuFailures(read, 'sorter'), 'the sorting game\'s CPU rows');
    expect(read.rows.find((r) => r.id === 'sorter')!.fuel, 'the sorter\'s fuel is more than the ticker\'s').toBeGreaterThan(read.rows.find((r) => r.id === 'ticker')?.fuel ?? 0);
  }, TIMEOUT);

  it(`${ID} the same read with the sorting item's row left out fails, naming the first CPU row and the sum`, () => {
    const ev = temp();
    const [reply] = readAfterShows(binOf('show'), ev, DOC(11), [sortingGame(ev)], [frameCost(DOC(11), { at: 'step' })], 'the sorting game');
    if (!onReferenceMac()) {
      none(inconclusiveFailures(reply, /reference Mac/i), 'off the reference Mac, the read of the sorting game');
      return;
    }
    const read = measuredRead(reply, 'the sorting game');
    const dropped = { ...read, rows: read.rows.filter((r) => r.id !== 'sorter') };
    failsNaming(cpuFailures(dropped, 'sorter'), [/first CPU row/, /sum to/], 'the read without the sorter');
  }, TIMEOUT);
});
