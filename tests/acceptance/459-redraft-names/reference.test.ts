import { describe, expect, it } from 'vitest';
import {
  AC, POINT_SUN, TIMEOUT, WHITE_ROOM, arr, buildDeepShow, commitId, forTool, obj, oracleWorld, rowOf, runLane, shippedFixture,
  shippedSuite, show, toolSide, type Behavior, type JsonObject,
} from './helpers.ts';

const REFERENCE = 'cpu-reference';

function referenceRun(behavior: Behavior): JsonObject {
  const shipped = shippedSuite();
  const fixtures = [POINT_SUN, WHITE_ROOM].map((name) => forTool(shippedFixture(shipped, name), REFERENCE));
  buildDeepShow();
  const w = oracleWorld(shipped, fixtures, { [REFERENCE]: { kind: 'reference', behavior } });
  return runLane(w, 'oracle', { commit: commitId(1) });
}
const whiteRoomComparisons = (record: JsonObject): JsonObject[] =>
  arr(toolSide(rowOf(record, WHITE_ROOM), REFERENCE)['comparisons'], `${WHITE_ROOM}'s ${REFERENCE} comparisons`).map((c) => obj(c, 'a comparison'));

describe(`${AC[7]} a CPU reference counts as an oracle only once it reproduces a stated fixture and its own twin fails`, () => {
  it(`${AC[7]} a CPU reference that reproduces the point-and-sun fixture, whose twins fail, counts: its white-room comparisons compare and pass`, () => {
    const record = referenceRun({});
    const lights = rowOf(record, POINT_SUN);
    expect(lights['verdict'], show(lights, 2000)).toBe('PASS');
    for (const twin of arr(lights['twins'], `${POINT_SUN}'s twins`)) expect(obj(twin, 'a twin')['verdict'], show(twin)).toBe('FAIL');
    const row = rowOf(record, WHITE_ROOM);
    expect({ verdict: row['verdict'], reading: row['reading'] === true }, show(row, 2000)).toEqual({ verdict: 'PASS', reading: false });
    const comparisons = whiteRoomComparisons(record);
    expect(comparisons.length).toBeGreaterThan(0);
    for (const c of comparisons) expect(c['verdict'], show(c)).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[7]} a planted reference that copies our output matches every comparison and is reported as a reading naming the fixture it hasn't reproduced, never PASS`, () => {
    const record = referenceRun({ copy_ours: true });
    expect(rowOf(record, POINT_SUN)['verdict'], show(rowOf(record, POINT_SUN), 2000)).not.toBe('PASS');
    const row = rowOf(record, WHITE_ROOM);
    expect({ verdict: row['verdict'], reading: row['reading'] }, show(row, 2000)).toEqual({ verdict: 'INCONCLUSIVE', reading: true });
    const reason = String(row['reason'] ?? '');
    expect(reason.startsWith('reading') && reason.includes(POINT_SUN), `the reason begins reading and names ${POINT_SUN}: ${reason}`).toBe(true);
    const comparisons = whiteRoomComparisons(record);
    expect(comparisons.length).toBeGreaterThan(0);
    for (const c of comparisons) {
      expect(c['score'], `the copy matches ours on ${String(c['name'])}: ${show(c)}`).toBe(0);
      expect(c['verdict'], `${String(c['name'])} is a reading, never PASS: ${show(c)}`).not.toBe('PASS');
    }
  }, TIMEOUT);
});
