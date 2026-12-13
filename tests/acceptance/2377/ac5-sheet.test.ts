import { describe, expect, it } from 'vitest';
import { PANEL, WALK } from './fixtures.ts';
import { AC, TIMEOUT, expectedRows, firstMissingRow, importSprite, jsonOutput, namedIn, none, orderProblems, playsProblems, rowProblems, slicesTable, sum, type Json } from './helpers.ts';

const ID = AC[5];
const want = (clips: Json | string): Record<string, { frames: number[]; durations: number[] }> | string => {
  if (typeof clips === 'string') return clips;
  return Object.fromEntries(Object.entries(clips).map(([tag, c]) => [tag, { frames: (c as Json[]).map((x) => Number(x['frame'])), durations: WALK.durations }]));
};

describe(`${ID} the sheet with its JSON reads the same as the layered file`, () => {
  it(`${ID} the walk and the panel exported as sheets with their JSON import to the same clip frame orders, plays and slice rows as the layered files, row for row`, () => {
    const file = importSprite(WALK, 'file');
    const sheet = importSprite(WALK, 'sheet');
    const fileTable = slicesTable(file);
    none(rowProblems(fileTable, expectedRows(WALK)), 'the layered walk\'s table holds the file\'s rows');
    const fileClips = jsonOutput(file, 'clips');
    const wanted = want(fileClips);
    expect(typeof wanted === 'string' ? wanted : Object.keys(wanted).sort(), 'the layered walk gives a clip a tag').toEqual(['ahead', 'back', 'bounce', 'sway']);
    none(orderProblems(jsonOutput(sheet, 'clips'), wanted as Record<string, { frames: number[]; durations: number[] }>), 'the sheet\'s clips play the layered file\'s frame orders for the same durations');
    const plays = jsonOutput(file, 'plays');
    none(typeof plays === 'string' ? [plays] : playsProblems(jsonOutput(sheet, 'plays'), plays as Record<string, { loop: boolean; ms: number }>), 'the sheet\'s clips loop or end as the layered file\'s do');
    expect(typeof fileClips === 'string' ? fileClips : sum((fileClips['bounce'] as Json[]).map((c) => Number(c['ms']))), 'bounce ends after 1,050 ms in both').toBe(1050);
    none(firstMissingRow(fileTable, slicesTable(sheet), 'the walk sheet\'s table'), 'the sheet\'s table holds the layered walk\'s rows, row for row');
    const panelTable = slicesTable(importSprite(PANEL, 'file'));
    none(rowProblems(panelTable, expectedRows(PANEL)), 'the layered panel\'s table holds its row with its center');
    none(firstMissingRow(panelTable, slicesTable(importSprite(PANEL, 'sheet')), 'the panel sheet\'s table'), 'the panel sheet\'s table holds the layered panel\'s row, center included');
  }, TIMEOUT);

  it(`${ID} planted sheet_reads_no_slices reads the sheet's tags and not its slices, and the check fails naming the first missing row, hit at frame 1`, () => {
    const fileTable = slicesTable(importSprite(WALK, 'file'));
    none(rowProblems(fileTable, expectedRows(WALK)), 'the layered walk\'s table holds the file\'s rows');
    const planted = importSprite(WALK, 'sheet', 'sheet_reads_no_slices');
    none(orderProblems(jsonOutput(planted, 'clips'), want(jsonOutput(importSprite(WALK, 'file'), 'clips')) as Record<string, { frames: number[]; durations: number[] }>), 'the planted importer reads the sheet\'s tags');
    const plantedTable = slicesTable(planted);
    expect(typeof plantedTable === 'string' ? [] : plantedTable, 'the planted importer gives the sheet no slice rows').toEqual([]);
    namedIn(firstMissingRow(fileTable, plantedTable, 'the walk sheet\'s table'), [/the first hit,0,2,3,10,12,,,,/, /slice hit at frame 1 \(frame\.0\)/], 'the row check on planted sheet_reads_no_slices');
    none(firstMissingRow(fileTable, slicesTable(importSprite(WALK, 'sheet')), 'the walk sheet\'s table'), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
