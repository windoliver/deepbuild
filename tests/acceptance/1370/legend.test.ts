import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, checkOf, classedDoc, passes, rasterOf, shownIssues, shownText, useRender, useTemp,
} from './helpers.ts';

const render = useRender();
const temp = useTemp('legend');
const ID = AC[2];
const KEYS = ['a', 'b', 'c', 'd', 'e'];
const VALUES = [20, 100, 200, 400, 800];
const TYPED = ['< 50 people', '50 ≤ x < 150 people', '150 ≤ x < 300 people', '300 ≤ x < 600 people', '≥ 600 people'];

describe(`${ID} legend rows are written from the intervals and the unit, never typed`, () => {
  it(`${ID} the drawn legend row of class 2 reads "50 ≤ x < 150 people"`, () => {
    const bin = render();
    const doc = classedDoc('left', KEYS, VALUES);
    passes(bin, doc, 'the classed map');
    const { answer } = rasterOf(bin, doc, temp(), 'legend');
    expect(shownText(answer, 'cls#class2', 'the classed map'), 'class 2\'s legend row').toBe('50 ≤ x < 150 people');
  }, TIMEOUT);

  it(`${ID} a planted scale whose legend rows are typed fails honest numbers, naming the scale`, () => {
    const bin = render();
    const typed = checkOf(bin, classedDoc('left', KEYS, VALUES, { labels: TYPED }));
    const named = typed.errors.filter((e) => e.code === 'number_unsourced' && e.ids.includes('cls'));
    expect(named.length, `typed legend rows are number_unsourced, naming cls: ${shownIssues(typed)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
