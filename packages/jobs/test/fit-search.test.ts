import { describe, expect, it } from 'vitest';
import { search } from '../fit/tool/search.mjs';

const range = { min: 0, max: 10 };
const target = { value: 5, tolerance: 0.01, weight: 1 };

function fitted(read: (at: number[]) => (number | null)[], start: number[], bakes: number) {
  const fit = search({ params: start.map(() => range), targets: [target], bakes, seed: 1 }, start);
  let asked = fit.next();
  while (!asked.done) asked = fit.next(asked.value.map(read));
  return asked.value;
}

describe('the search of a fit', () => {
  it('ends as bounds when its best trial holds two params at their min', () => {
    const { stop, best, pinned } = fitted(([a, b]) => [a! + b! + 6], [4, 4], 200);
    expect({ stop, at: best.at, pinned }).toEqual({ stop: 'bounds', at: [0, 0], pinned: [0, 1] });
  });

  it('calls no param unfelt before it has moved it over its range', () => {
    expect(fitted(([a, b]) => [a! + b! / 2], [1, 1], 3).quiet).toEqual([]);
  });

  it('feels a param whose reading comes only where another has moved', () => {
    const { stop, quiet } = fitted(([a, b]) => [a! < 6 ? null : a! - b! / 2], [1, 1], 100);
    expect({ stop, quiet }).toEqual({ stop: 'met', quiet: [] });
  });
});
