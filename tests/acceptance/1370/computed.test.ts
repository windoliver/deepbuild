import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, classedRows, computedDoc, evaluatedBreaks, passes, useRender,
} from './helpers.ts';

const render = useRender();
const ID = AC[5];
const VALUES = [1, 2, 3, 10, 11, 12, 100, 101, 102];
const key = (v: number): string => `r${VALUES.indexOf(v) + 1}`;

function classesOf(type: 'quantile' | 'natural'): { byValue: Map<number, number>; breaks: number[] } {
  const bin = render();
  const doc = computedDoc(type, VALUES);
  passes(bin, doc, `${type}, k = 3`);
  const rows = classedRows(bin, doc, 'map');
  const byValue = new Map(VALUES.map((v) => {
    const k = rows[key(v)]?.klass;
    expect(typeof k, `row map#${key(v)} (${v}) is in a numbered class under ${type}: ${JSON.stringify(k)}`).toBe('number');
    return [v, k as number];
  }));
  return { byValue, breaks: evaluatedBreaks(bin, doc, 'cls') };
}

describe(`${ID} quantile and natural breaks computed on the rows and written into the evaluated scale`, () => {
  it(`${ID} natural, k = 3, classes 1–3, 10–12 and 100–102 apart, with its two breaks between those groups`, () => {
    const { byValue, breaks } = classesOf('natural');
    const groups = [[1, 2, 3], [10, 11, 12], [100, 101, 102]];
    groups.forEach((group, g) => group.forEach((v) => expect(byValue.get(v), `${v} is in class ${g + 1} under natural`).toBe(g + 1)));
    expect(breaks.length, `the evaluated scale holds k − 1 = 2 breaks: ${breaks.join(', ')}`).toBe(2);
    expect(breaks[0]! >= 3 && breaks[0]! <= 10, `the first break ${breaks[0]} lies between 3 and 10`).toBe(true);
    expect(breaks[1]! >= 12 && breaks[1]! <= 100, `the second break ${breaks[1]} lies between 12 and 100`).toBe(true);
  }, TIMEOUT);

  it(`${ID} quantile, k = 3, puts 3 rows in each class, with its two breaks written into the evaluated scale`, () => {
    const { byValue, breaks } = classesOf('quantile');
    const counts = [1, 2, 3].map((c) => [...byValue.values()].filter((k) => k === c).length);
    expect(counts, `rows per class under quantile: ${JSON.stringify([...byValue])}`).toEqual([3, 3, 3]);
    VALUES.forEach((v, i) => { if (i > 0) expect(byValue.get(v)!, `${v}'s class is not below ${VALUES[i - 1]}'s`).toBeGreaterThanOrEqual(byValue.get(VALUES[i - 1]!)!); });
    expect(breaks.length, `the evaluated scale holds k − 1 = 2 breaks: ${breaks.join(', ')}`).toBe(2);
  }, TIMEOUT);
});
