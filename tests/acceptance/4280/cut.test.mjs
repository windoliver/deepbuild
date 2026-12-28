import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { affected, CRITERION, dump, expectLastLine, failureName, FAILURES, namesBound, resultOf, ROWS_INSIDE, sandbox, SET_MIB, stateLines, TEST, tree, vitestFailures, vitestStill } from './helpers.mjs';

const FAILING = 'tests/fixture-4280/failures.test.ts';
const STILL = 'tests/fixture-4280/still.test.ts';
const box = sandbox(after);
let run;

before(async () => {
  const fixture = tree(box, { [FAILING]: vitestFailures, [STILL]: vitestStill(box) });
  run = await affected(box, fixture, [FAILING, STILL], { extra: { DEEP_JOB_LOG_MIB: String(SET_MIB), DEEP_AFFECTED_MIN: '1.5' } });
}, TEST);

test(`${CRITERION.cut} a vitest file whose failures each carry a 1 MiB message, with the bound at 8 MiB: the rows inside the bound stand, the row the bound cuts is no result, and the file with no row reads INCONCLUSIVE naming the bound`, TEST, () => {
  const all = () => dump(box, run);
  expectLastLine(box, run);
  for (let at = 1; at <= ROWS_INSIDE; at++) {
    const id = `${FAILING} › ${failureName(at)}`;
    assert.ok(stateLines(run.stdout, id).some((line) => /^(?:NEW FAIL|FAIL)\b/.test(line)), `the row for ${id}, inside the ${SET_MIB} MiB bound, doesn't stand as a failure\n${all()}`);
  }
  for (let at = ROWS_INSIDE + 1; at <= FAILURES; at++) {
    const id = `${FAILING} › ${failureName(at)}`;
    assert.deepEqual(stateLines(run.stdout, id).filter((line) => /^(?:PASS|FAIL|NEW FAIL|KNOWN)\b/.test(line)), [], `the row for ${id}, which the ${SET_MIB} MiB bound cuts or leaves out, reads as a result\n${all()}`);
  }
  const still = stateLines(run.stdout, STILL);
  assert.ok(still.some((line) => line.startsWith('INCONCLUSIVE') && namesBound(line, SET_MIB)), `no INCONCLUSIVE line names ${STILL}, a file with no row, and the ${SET_MIB} MiB bound\n${all()}`);
  assert.equal(resultOf(run, STILL), 'INCONCLUSIVE', `--results reads ${STILL} as ${resultOf(run, STILL)}, not INCONCLUSIVE\n${all()}`);
});
