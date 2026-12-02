import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, classedDoc, passes, recountOf, shownIssues, useRender,
} from './helpers.ts';

const render = useRender();
const ID = AC[6];
const KEYS = ['a', 'at50', 'b', 'c', 'd', 'e', 'gap'];
const VALUES = [20, 50, 100, 200, 400, 800, NaN];

describe(`${ID} data.classes recounts the classes from the table on its own`, () => {
  it(`${ID} with closed left and closed right, data.classes raises nothing and its counts plus missing equal the rows, the row at a break counted once`, () => {
    const bin = render();
    const want = { left: [1, 2, 1, 1, 1], right: [2, 1, 1, 1, 1] } as const;
    for (const closed of ['left', 'right'] as const) {
      const c = passes(bin, classedDoc(closed, KEYS, VALUES), `the classed map closed ${closed}`);
      const failed = c.issues.filter((e) => e.code === 'data.classes');
      expect(failed.map((e) => e.ids.join(',')), `data.classes raises nothing on the honest scale closed ${closed}: ${shownIssues(c)}`).toEqual([]);
      const r = recountOf(c, 'cls');
      expect(r.set, 'the recount names the set it read').toBe('map');
      expect(r.rows, 'the table holds 7 rows').toBe(7);
      expect(r.counts, `counts per class of [50, 150, 300, 600] closed ${closed}, map#at50 counted once`).toEqual([...want[closed]]);
      expect(r.missing, 'one NaN row is missing').toBe(1);
      expect(r.counts.reduce((a, b) => a + b, 0) + r.missing, 'counts plus missing equal rows').toBe(r.rows);
    }
  }, TIMEOUT);
});
