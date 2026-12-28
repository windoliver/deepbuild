import { describe, expect, it } from 'vitest';
import { AC, FAITHFUL, TIMEOUT, arr, buildDeepShow, commitNumber, isObject, pointSunFixture, readingFindings, rowOf, runLane, show, shippedFixture, toolOf, world, writeOracleSuite, type JsonObject, type Stub } from './helpers.ts';

const REFERENCE = 'cpu-ref';
const WHITE_ROOM = 'parity/oracle/white-room';

function referenceRun(stub: Stub, n: number): JsonObject {
  const whiteRoom = { ...shippedFixture(WHITE_ROOM), tools: [REFERENCE] };
  const w = world();
  writeOracleSuite(w, [pointSunFixture(w, [REFERENCE]), whiteRoom], [{ name: REFERENCE, kind: 'reference', stub }]);
  buildDeepShow();
  return runLane(w, 'oracle', commitNumber(n));
}

describe(`${AC[7]} a CPU reference counts as an oracle only once it reproduces a stated fixture and its own planted twin fails`, () => {
  it(`${AC[7]} a planted reference that copies our output matches every comparison on the white room and is reported as a reading, never PASS`, () => {
    const record = referenceRun({ ...FAITHFUL(REFERENCE), copies_ours: true }, 30);
    const comparisons = arr(toolOf(rowOf(record, WHITE_ROOM), REFERENCE)['comparisons'], `${REFERENCE}'s comparisons on the white room`);
    expect(comparisons.length, 'the white room compares against the reference').toBeGreaterThan(0);
    for (const c of comparisons) expect(isObject(c) && c['score'], `the copying reference matches ${show(c)}`).toBe(0);
    expect(readingFindings(record, WHITE_ROOM, 'light-point-sun'), 'the white room against an unproved reference').toEqual([]);
  }, TIMEOUT);

  it(`${AC[7]} a reference that reproduces the point and sun light fixture, with its twin failing, counts as an oracle and the white room passes`, () => {
    const record = referenceRun(FAITHFUL(REFERENCE), 31);
    const light = rowOf(record, 'parity/oracle/light-point-sun');
    expect(light['verdict'], `the reference reproduces the light fixture and its twin fails (${show(light, 1500)})`).toBe('PASS');
    const row = rowOf(record, WHITE_ROOM);
    expect([row['verdict'], row['reading'] ?? false], `the white room compares against the proved reference (${show(row, 1500)})`).toEqual(['PASS', false]);
  }, TIMEOUT);
});
