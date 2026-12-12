import { expect, it } from 'vitest';
import {
  AC, TIMEOUT, TOOL, entryOf, failed, installRunner, lightFixtures, oracleWorld, reasonOf, removeRunner, reportOn, room, rowOf, runOracle,
  setPlan, toolPlan, WHITE_ROOM, writeSuite, type JsonObject, type OracleWorld,
} from './helpers.ts';

const OFF_BY_HALF = toolPlan('1.0', '1.0', { fixtures: { [WHITE_ROOM]: { add: { base_color: 0.5 } } } });

function failedThenRunnerRemoved(): { w: OracleWorld; earlier: JsonObject; gone: JsonObject } {
  const w = oracleWorld([...lightFixtures(), room()], { [TOOL]: OFF_BY_HALF });
  const earlier = runOracle(w);
  expect(rowOf(earlier, WHITE_ROOM)['verdict'], 'with the stub 0.5 off its walls, the white room fails').toBe('FAIL');
  removeRunner(w, TOOL);
  const gone = runOracle(w);
  expect(rowOf(gone, WHITE_ROOM)['verdict'], 'with its runner removed, the lane is BLOCKED').toBe('BLOCKED');
  return { w, earlier, gone };
}

it(`${AC[6]} a fixture that failed and then lost its runner stays FAIL in the release report and fails the bar until a run passes`, () => {
  const { w, earlier, gone } = failedThenRunnerRemoved();
  const blockedNow = reportOn(w, gone);
  const entry = entryOf(blockedNow.report, WHITE_ROOM);
  expect(entry['verdict']).toBe('FAIL');
  const named = [String(earlier['commit']), reasonOf(rowOf(earlier, WHITE_ROOM))].filter(Boolean);
  expect(named.some((earlierFailure) => reasonOf(entry).includes(earlierFailure)), `the reason "${reasonOf(entry)}" names the earlier failure (${named.join(' or ')})`).toBe(true);
  expect(blockedNow.status, 'the bar fails').not.toBe(0);
  expect(failed(blockedNow.report)).toContain(WHITE_ROOM);

  installRunner(w, TOOL);
  setPlan(w, TOOL, toolPlan('1.0', '1.1'));
  expect(rowOf(runOracle(w), WHITE_ROOM)['verdict'], 'with a fixed runner matching ours, the white room passes').toBe('PASS');
  removeRunner(w, TOOL);
  const afterPass = reportOn(w, runOracle(w));
  expect(entryOf(afterPass.report, WHITE_ROOM)['verdict'], 'after a passing run, a lost runner reads BLOCKED').toBe('BLOCKED');
  expect(failed(afterPass.report)).not.toContain(WHITE_ROOM);
}, TIMEOUT);

it(`${AC[6]} a fixture that failed and then lost its runner reads BLOCKED with the waiver's reason once you waive it, and no longer fails the bar`, () => {
  const { w } = failedThenRunnerRemoved();
  const reason = 'waived by you: the outside renderer is uninstalled on this machine';
  writeSuite(w, [...lightFixtures(), room()], [TOOL], [{ fixture: WHITE_ROOM, reason }]);
  const waived = reportOn(w, runOracle(w));
  const entry = entryOf(waived.report, WHITE_ROOM);
  expect(entry['verdict']).toBe('BLOCKED');
  expect(entry['reason']).toBe(reason);
  expect(failed(waived.report)).not.toContain(WHITE_ROOM);
}, TIMEOUT);
