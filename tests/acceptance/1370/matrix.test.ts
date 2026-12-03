import { describe, expect, it } from 'vitest';
import {
  AC, MATRIX_ROLES, TIMEOUT, boxCenter, cellCenter, classedRows, expectDrawnIn, keyOf, matrixDoc, passes, rasterOf, readPng, shownText, useRender, useTemp,
} from './helpers.ts';

const render = useRender();
const temp = useTemp('matrix');
const ID = AC[4];
const KEYS = ['mid_high', 'edge_low', 'nan_y'];
const INCOME = [15, 20, 15];
const AGE = [2.5, 1, NaN];

describe(`${ID} a two-variable matrix indexed [y][x], missing if either axis is, with high/high at the key's top right`, () => {
  it(`${ID} (15, 2.5) takes roles[2][1], (20, 1) takes roles[1][2], and NaN in y goes to missing`, () => {
    const bin = render();
    const doc = matrixDoc(KEYS, INCOME, AGE);
    passes(bin, doc, 'the matrix map');
    const rows = classedRows(bin, doc, 'map');
    const image = readPng(rasterOf(bin, doc, temp(), 'matrix').out);
    const cases: [string, [number, number] | 'missing'][] = [['mid_high', [2, 1]], ['edge_low', [1, 2]], ['nan_y', 'missing']];
    for (const [key, cell] of cases) {
      const i = KEYS.indexOf(key);
      const role = cell === 'missing' ? 'nodata' : MATRIX_ROLES[cell[0]]![cell[1]]!;
      const named = cell === 'missing' ? 'missing' : `cell roles[${cell[0]}][${cell[1]}]`;
      expect(rows[key], `row map#${key} is answered`).toBeDefined();
      expect(rows[key]!.klass, `row map#${key} (${INCOME[i]}, ${AGE[i]}) is in ${named}`).toEqual(cell);
      expect(rows[key]!.role, `row map#${key} (${INCOME[i]}, ${AGE[i]}) takes ${named}, role ${role}`).toBe(role);
      expectDrawnIn(image, cellCenter(i), role, `row map#${key}'s cell, ${named}`);
    }
  }, TIMEOUT);

  it(`${ID} the 2D key has y rising upward, its top right high/high, and both axis labels`, () => {
    const bin = render();
    const doc = matrixDoc(KEYS, INCOME, AGE);
    passes(bin, doc, 'the matrix map');
    const key = keyOf(bin, doc, 'bi');
    const cellsOfKey = MATRIX_ROLES.flatMap((row, y) => row.map((role, x) => {
      const entry = key.find((e) => e.id === `bi#cell-${y}-${x}`);
      expect(entry, `the key lists bi#cell-${y}-${x}`).toBeDefined();
      expect(entry!.role, `the key's cell roles[${y}][${x}] is drawn in ${role}`).toBe(role);
      return { y, x, at: boxCenter(entry!.box) };
    }));
    for (const a of cellsOfKey) for (const b of cellsOfKey) {
      if (a.x === b.x && a.y < b.y) expect(a.at[1], `key cell roles[${b.y}][${b.x}] stands above roles[${a.y}][${a.x}]: y rises upward`).toBeGreaterThan(b.at[1]);
      if (a.y === b.y && a.x < b.x) expect(a.at[0], `key cell roles[${b.y}][${b.x}] stands right of roles[${a.y}][${a.x}]`).toBeLessThan(b.at[0]);
    }
    const topRight = [...cellsOfKey].sort((a, b) => (b.at[0] - a.at[0]) || (a.at[1] - b.at[1]))[0]!;
    expect([topRight.y, topRight.x], 'the key\'s top right cell is high/high, roles[2][2]').toEqual([2, 2]);
    const drawn = rasterOf(bin, doc, temp(), 'matrix-key');
    expectDrawnIn(readPng(drawn.out), topRight.at, 'm22', 'the key\'s top right cell');
    expect(shownText(drawn.answer, 'bi#x', 'the matrix key'), 'the key\'s x axis label names its column').toContain('income');
    expect(shownText(drawn.answer, 'bi#y', 'the matrix key'), 'the key\'s y axis label names its column').toContain('age');
  }, TIMEOUT);
});
