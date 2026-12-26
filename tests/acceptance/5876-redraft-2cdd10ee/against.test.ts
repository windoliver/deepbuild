import { describe, expect, it } from 'vitest';
import { useDir, useShow } from '../433/helpers.ts';
import { AC, PLANTED_PASS, SLOW, UNTOUCHED, againstRows, aoFixture, answeredOnItsMachine, readAgainst, rowKinds } from './frame-cost.ts';

const show = useShow();
const dir = useDir();

describe(`${AC} frame_cost against a revision, on the same track under the same lease`, () => {
  it(`${AC} against the revision without the look's ambient occlusion, the scene3d.ao row's after_ms is lower and outside the spread, and both logic counters, whose steps read no scene, read false`, () => {
    const { read } = readAgainst(show(), aoFixture(dir()), 'withoutPass');
    answeredOnItsMachine(read);
    const rows = againstRows(read);
    const pass = rows.find((r) => r.id === PLANTED_PASS);
    expect(pass, `an against row for ${PLANTED_PASS}: ${JSON.stringify(rows)}`).toBeDefined();
    expect(pass!.after, `${PLANTED_PASS}: after_ms ${pass!.after} under before_ms ${pass!.before}`).toBeLessThan(pass!.before);
    expect(pass!.outside, `${PLANTED_PASS}: outside_spread`).toBe(true);
    const kinds = rowKinds(read);
    for (const id of UNTOUCHED) {
      expect(kinds.get(id), `${id} is a logic row of the read: ${JSON.stringify([...kinds])}`).toBe('logic');
      const row = rows.find((r) => r.id === id);
      expect(row, `an against row for ${id}: ${JSON.stringify(rows)}`).toBeDefined();
      expect(row!.outside, `${id} (before ${row!.before} ms, after ${row!.after} ms): outside_spread`).toBe(false);
    }
  }, SLOW);

  it(`${AC} the revision with the pass against itself reads outside_spread false on every row`, () => {
    const { read } = readAgainst(show(), aoFixture(dir()), 'withPass');
    answeredOnItsMachine(read);
    const rows = againstRows(read);
    expect(rows.map((r) => r.id), 'the comparison holds the planted pass\'s row').toContain(PLANTED_PASS);
    expect(rows.filter((r) => r.outside), 'rows outside the spread against the same revision').toEqual([]);
  }, SLOW);
});
