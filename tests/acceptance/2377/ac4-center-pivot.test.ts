import { describe, expect, it } from 'vitest';
import { CELL, SLICE } from '../2039/fixtures.ts';
import { PANEL, WALK } from './fixtures.ts';
import { AC, TIMEOUT, anchorProblems, importSprite, jsonOutput, namedIn, none, rowProblems, slicesTable, type Row } from './helpers.ts';

const ID = AC[4];
const PANEL_ROW: Row = ['panel', '0', '4', '4', '24', '24', '8', '8', '8', '8'];
const FEET: [number, number] = [0.5, 0.9375];
const FEET_ROWS: Row[] = [0, 1, 2, 3].map((f) => ['feet', String(f), '2', '1', '10', '15', '', '', '', '']);
const nineOf = (table: Row[] | string): Record<string, number> | string => {
  if (typeof table === 'string') return table;
  const row = table.find((r) => r[0] === 'panel');
  if (!row) return 'no panel row';
  return { left: Number(row[6]), top: Number(row[7]), right: Number(row[8]), bottom: Number(row[9]) };
};

describe(`${ID} a slice's center and pivot`, () => {
  it(`${ID} the 24 × 24 px slice panel with an 8 × 8 px center at (8, 8) gives left, top, right and bottom of 8 each, the slice #2039's atlas row takes on its 24 × 24 px cell and draws with its corners at their own size`, () => {
    expect(PANEL.slices[0], 'the fixture: panel is 24 × 24 px with an 8 × 8 px center at (8, 8)').toEqual({ name: 'panel', keys: [{ frame: 0, box: { x: 4, y: 4, w: 24, h: 24 }, center: { x: 8, y: 8, w: 8, h: 8 } }] });
    const table = slicesTable(importSprite(PANEL, 'file'));
    none(rowProblems(table, [PANEL_ROW], ['panel']), 'the slices table holds panel\'s row with its nine-part values');
    const nine = nineOf(table);
    expect(nine, 'panel\'s four values are the slice #2039\'s first row takes, left, top, right and bottom 8 each').toEqual({ ...SLICE });
    expect([Number(PANEL_ROW[4]), Number(PANEL_ROW[5])], 'on a cell of #2039\'s fixture size').toEqual(CELL);
  }, TIMEOUT);

  it(`${ID} the slice feet, its box at (2, 1) on the 16 × 16 px walk with a pivot of (6, 14) from its corner, gives the anchor feet at (0.5, 0.9375) on each of the four frames it covers`, () => {
    expect([WALK.width, WALK.height, WALK.slices.find((s) => s.name === 'feet')], 'the fixture: feet set at frame 1 and never changed').toEqual([16, 16, { name: 'feet', keys: [{ frame: 0, box: { x: 2, y: 1, w: 10, h: 15 }, pivot: { x: 6, y: 14 } }] }]);
    const ran = importSprite(WALK, 'file');
    none(rowProblems(slicesTable(ran), FEET_ROWS, ['feet']), 'feet has a row on each frame it covers');
    none(anchorProblems(jsonOutput(ran, 'anchors'), 4, 'feet', FEET), 'each frame\'s image has the anchor feet at the box\'s corner plus the pivot, as fractions of the frame');
  }, TIMEOUT);

  it(`${ID} planted pivot_from_frame_corner puts feet at (0.375, 0.875), and the check fails naming feet`, () => {
    const anchors = jsonOutput(importSprite(WALK, 'file', 'pivot_from_frame_corner'), 'anchors');
    expect(typeof anchors === 'string' ? anchors : anchors['frame.0']?.['feet'], 'the planted importer reads the pivot from the frame\'s corner').toEqual([0.375, 0.875]);
    namedIn(anchorProblems(anchors, 4, 'feet', FEET), [/^anchor feet on frame\.0\b/, /\[0\.375,0\.875\]/], 'the anchor check on planted pivot_from_frame_corner');
    none(anchorProblems(jsonOutput(importSprite(WALK, 'file'), 'anchors'), 4, 'feet', FEET), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);

  it(`${ID} planted drops_centers gives panel's row no nine-part values, and the check fails naming panel`, () => {
    const table = slicesTable(importSprite(PANEL, 'file', 'drops_centers'));
    const row = typeof table === 'string' ? table : table.find((r) => r[0] === 'panel');
    expect(row, 'the planted importer keeps panel\'s box and drops its center').toEqual(['panel', '0', '4', '4', '24', '24', '', '', '', '']);
    namedIn(rowProblems(table, [PANEL_ROW], ['panel']), [/^slice panel at frame 1 \(frame\.0\)/, /the row is panel,0,4,4,24,24,,,,/], 'the row check on planted drops_centers');
    none(rowProblems(slicesTable(importSprite(PANEL, 'file')), [PANEL_ROW], ['panel']), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
