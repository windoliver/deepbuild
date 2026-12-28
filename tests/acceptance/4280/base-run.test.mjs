import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { affected, CRITERION, dump, FLOOD, floodFile, lastLine, logSize, mergeBase, sandbox, SET_MIB, SHOW_CAP_MIB, SHOW_TICK_MS, SUMMARY, TEST, tree, LONGEST_STRING } from './helpers.mjs';

const box = sandbox(after);
let run;

before(async () => {
  const fixture = tree(box, { [FLOOD]: floodFile(box, SET_MIB, { tick: SHOW_TICK_MS, capMib: SHOW_CAP_MIB }) }, { scriptsAt: mergeBase() });
  run = await affected(box, fixture, [FLOOD], { extra: { DEEP_JOB_LOG_MIB: String(SET_MIB) } });
}, TEST);

test(`${CRITERION.flood} on the merge base the same test, left to print past 512 MiB, ends the run with ERR_STRING_TOO_LONG and no last line`, TEST, () => {
  const all = () => dump(box, run);
  assert.ok(!run.limited, `the merge base's run did not end within its limit\n${all()}`);
  assert.ok(logSize(box) > LONGEST_STRING, `the flooding test's log reached ${logSize(box)} bytes, not past the longest string, ${LONGEST_STRING} bytes\n${all()}`);
  assert.match(run.stderr, /ERR_STRING_TOO_LONG/, `the merge base's run did not die on ERR_STRING_TOO_LONG\n${all()}`);
  assert.doesNotMatch(lastLine(run.stdout), SUMMARY, `the merge base's run ended with its last line\n${all()}`);
  assert.notEqual(run.status, 0, `the merge base's run exited 0\n${all()}`);
});
