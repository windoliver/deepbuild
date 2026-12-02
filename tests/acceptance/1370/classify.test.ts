import { describe, expect, it } from 'vitest';
import {
  AC, CLASS_ROLES, TIMEOUT, cellCenter, classedDoc, classedRows, expectDrawnIn, passes, rasterOf, readPng, useRender, useTemp,
} from './helpers.ts';

const render = useRender();
const temp = useTemp('classify');
const ID = AC[1];
const KEYS = ['below50', 'at50', 'at150', 'at600', 'zero', 'nan'];
const VALUES = [49.9, 50, 150, 600, 0, NaN];

function expectClasses(closed: 'left' | 'right', want: Record<string, number | 'missing'>): void {
  const bin = render();
  const doc = classedDoc(closed, KEYS, VALUES);
  passes(bin, doc, `breaks [50, 150, 300, 600] closed ${closed}`);
  const rows = classedRows(bin, doc, 'map');
  const image = readPng(rasterOf(bin, doc, temp(), `classes-${closed}`).out);
  for (const [key, klass] of Object.entries(want)) {
    const row = rows[key];
    expect(row, `row map#${key} is answered`).toBeDefined();
    const role = klass === 'missing' ? 'nodata' : CLASS_ROLES[klass - 1]!;
    expect(row!.klass, `row map#${key} (${VALUES[KEYS.indexOf(key)]}) with closed ${closed} is in class ${klass}`).toBe(klass);
    expect(row!.role, `row map#${key} with closed ${closed} takes role ${role}`).toBe(role);
    expectDrawnIn(image, cellCenter(KEYS.indexOf(key)), role, `row map#${key}'s cell with closed ${closed}`);
  }
}

describe(`${ID} classes from named breaks, closed left or right, with zero a value and NaN missing`, () => {
  it(`${ID} closed left: 49.9 is class 1, 50 is 2, 150 is 3, 600 is 5, 0 stays class 1 and NaN goes to missing`, () => {
    expectClasses('left', { below50: 1, at50: 2, at150: 3, at600: 5, zero: 1, nan: 'missing' });
  }, TIMEOUT);

  it(`${ID} closed right: 50 is class 1, 150 is 2, 600 is 4, 0 stays class 1 and NaN goes to missing`, () => {
    expectClasses('right', { at50: 1, at150: 2, at600: 4, zero: 1, nan: 'missing' });
  }, TIMEOUT);
});
