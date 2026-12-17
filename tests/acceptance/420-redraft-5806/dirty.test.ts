import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AC8, PLANTED, SLAB, deepShow, kindRows, sweepFailures, useEvidence, type JsonObject } from './helpers.ts';

describe(AC8, () => {
  const evidence = useEvidence();
  let bin = '';
  let rows: JsonObject[] = [];
  beforeAll(() => {
    bin = deepShow();
    rows = kindRows(bin, evidence.dir());
  }, 7_200_000);
  afterAll(() => evidence.done());

  it(`${AC8} for every schema path of every scene3d and building kind, a patch changing only that path followed by one frame equals a clean rebuild by hash`, () => {
    const modules = new Set(rows.map((r) => r['module']));
    expect([...modules].sort(), 'the registry lists kinds of both the scene3d and the building module').toEqual(['building', 'scene3d']);
    const failures = sweepFailures(bin, evidence.dir(), rows);
    expect(failures, `${failures.length} paths are not proven:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, 1_800_000);

  it(`${AC8} a planted kind that maps slab@1's rebuild-class size to shading fails the sweep, naming params/size`, () => {
    const slab = rows.filter((r) => r['kind'] === SLAB);
    expect(slab.length, `the registry lists ${SLAB}`).toBe(1);
    const failures = sweepFailures(bin, evidence.dir(), slab, PLANTED);
    expect(failures.some((f) => f.startsWith(`${SLAB} params/size:`)), `under ${PLANTED} a failure names ${SLAB} params/size; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
  }, 1_800_000);
});
