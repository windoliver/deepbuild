import { describe, expect, it } from 'vitest';
import { CELL, HEART, HEART_LEGEND, PALETTE } from './fixtures.ts';
import { AC, TIMEOUT, frameNames, runRows, type Json } from './helpers.ts';

const SHORT_ROW = 6;
const UNKNOWN_AT = { row: 9, column: 5 };
const withRow = (rows: string[], n: number, row: string): string[] => rows.map((r, i) => (i === n - 1 ? row : r));
const heartJob = (frames: string[][], legend: Json = HEART_LEGEND): Json => ({ palette: PALETTE, cell: CELL, legend, frames });
const SHORT = heartJob([HEART, withRow(HEART, SHORT_ROW, HEART[SHORT_ROW - 1]!.slice(0, 15))]);
const unknownRow = HEART[UNKNOWN_AT.row - 1]!;
const UNKNOWN = heartJob([withRow(HEART, UNKNOWN_AT.row, `${unknownRow.slice(0, UNKNOWN_AT.column - 1)}x${unknownRow.slice(UNKNOWN_AT.column)}`)]);
const INDEX_16 = heartJob([HEART], { ...HEART_LEGEND, w: 16 });
const ROWS_65 = heartJob([Array.from({ length: 65 }, () => '.'.repeat(CELL[0]))]);

const naming = (text: string, ...parts: RegExp[]): boolean => parts.every((p) => p.test(text));

describe(`${AC[2]} rows that don't fit are refused`, () => {
  it(`${AC[2]} a 15-character row in frame 2 is refused with rows.width naming frame 2, row ${SHORT_ROW} and 15; an x the legend lacks with rows.unknown_char naming row ${UNKNOWN_AT.row}, column ${UNKNOWN_AT.column}; index 16 on the 16-color palette with rows.index; a frame of 65 rows with rows.limit; none writes an asset`, () => {
    const cases: [string, Json, RegExp[]][] = [
      ['the 15-character row in frame 2', SHORT, [/^sprite\.rows: rows\.width\b/, /\bframe 2\b/, new RegExp(`\\brow ${SHORT_ROW}\\b`), /\b15\b/]],
      ['the x the legend lacks', UNKNOWN, [/^sprite\.rows: rows\.unknown_char\b/, new RegExp(`\\brow ${UNKNOWN_AT.row}\\b`), new RegExp(`\\bcolumn ${UNKNOWN_AT.column}\\b`)]],
      ['the legend entry of index 16', INDEX_16, [/^sprite\.rows: rows\.index\b/, /\b16\b/]],
      ['the frame of 65 rows', ROWS_65, [/^sprite\.rows: rows\.limit\b/, /\b64\b/]],
    ];
    const wrong = cases.flatMap(([what, params, parts]) => {
      const ran = runRows(params);
      const out: string[] = [];
      if (!naming(ran.refused ?? '', ...parts)) out.push(`${what}: refused ${JSON.stringify(ran.refused)}, not naming ${parts.map(String).join(' ')}`);
      if (Object.keys(ran.outputs).length) out.push(`${what}: wrote ${Object.keys(ran.outputs).join(', ')}`);
      return out;
    });
    expect(wrong, 'each refusal names what it should and writes no asset').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} planted pads_short_row writes frame.0 and frame.1 where the 15-character row in frame 2 must be refused with rows.width`, () => {
    const ran = runRows(SHORT, {}, 'pads_short_row');
    expect(ran.refused, 'the planted job is not refused').toBeNull();
    expect(frameNames(ran.outputs), 'the planted job writes both frames of the short-row fixture').toEqual(['frame.0', 'frame.1']);
  }, TIMEOUT);
});
