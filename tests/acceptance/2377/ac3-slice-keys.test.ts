import { describe, expect, it } from 'vitest';
import { WALK } from './fixtures.ts';
import { AC, TIMEOUT, expectedRows, importSprite, namedIn, none, rowProblems, slicesTable } from './helpers.ts';

const ID = AC[3];
const HIT_ROWS = [
  ['hit', '0', '2', '3', '10', '12', '', '', '', ''],
  ['hit', '1', '2', '3', '10', '12', '', '', '', ''],
  ['hit', '2', '4', '2', '9', '13', '', '', '', ''],
  ['hit', '3', '4', '2', '9', '13', '', '', '', ''],
];
const FLASH_ROWS = [['flash', '0', '1', '1', '4', '4', '', '', '', '']];

describe(`${ID} a slice's keys become its rows`, () => {
  it(`${ID} hit, set at frame 1 and changed at frame 3 of the 4-frame walk, gives four rows, frames 1 and 2 with the first box and 3 and 4 with the second; flash, given a key of zero width at frame 2, has one row, for frame 1`, () => {
    expect(expectedRows(WALK).filter((r) => r[0] === 'hit' || r[0] === 'flash'), 'the fixture\'s keys give these rows').toEqual([...HIT_ROWS, ...FLASH_ROWS]);
    const table = slicesTable(importSprite(WALK, 'file'));
    none(rowProblems(table, [...HIT_ROWS, ...FLASH_ROWS], ['hit', 'flash']), 'the slices table holds hit\'s four rows and flash\'s one');
  }, TIMEOUT);

  it(`${ID} planted keeps_first_box gives hit four equal rows, and the check fails naming frame 3`, () => {
    const table = slicesTable(importSprite(WALK, 'file', 'keeps_first_box'));
    const hit = typeof table === 'string' ? table : table.filter((r) => r[0] === 'hit').map((r) => r.slice(2).join(','));
    expect(hit, 'the planted importer gives hit the first box on all four frames').toEqual(Array(4).fill('2,3,10,12,,,,'));
    namedIn(rowProblems(table, HIT_ROWS, ['hit']), [/^slice hit at frame 3 \(frame\.2\)/, /the row is hit,2,2,3,10,12/], 'the row check on planted keeps_first_box');
    none(rowProblems(slicesTable(importSprite(WALK, 'file')), HIT_ROWS, ['hit']), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
