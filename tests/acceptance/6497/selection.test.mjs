import assert from 'node:assert/strict';
import test from 'node:test';
import { A, B, B_FILE, beforeLaneFor, formsWithoutTheirPass, NAMED_FORMS, reportsNaming, UNRESOLVED_FORMS } from './helpers.mjs';

const LIMIT = { timeout: 600_000 };

let laneForA;
const runLaneForA = (t) => (laneForA ??= beforeLaneFor(t, A));

test('#6497.8d25ebb7 a test file of suite B that imports only an untagged function from suite A\'s helper is run by B\'s before lane and not by A\'s', LIMIT, (t) => {
  const forA = runLaneForA(t);
  assert.ok(reportsNaming(forA, NAMED_FORMS[0].file) > 0, `no report of the lane for #${A.issue} names ${NAMED_FORMS[0].file}\n${forA.shown}`);
  assert.equal(reportsNaming(forA, B_FILE), 0, `reports of the lane for #${A.issue} that name ${B_FILE}\n${forA.shown}`);
  const forB = beforeLaneFor(t, B);
  assert.ok(reportsNaming(forB, B_FILE) > 0, `no report of the lane for #${B.issue} names ${B_FILE}\n${forB.shown}`);
});

test('#6497.ce943e70 a test file that takes a tag constant of suite A by a named import, a renamed import, a re-export or a constant built from it is run by A\'s before lane and its test reads PASS from the merge base', LIMIT, (t) => {
  const forA = runLaneForA(t);
  assert.deepEqual(formsWithoutTheirPass(forA, NAMED_FORMS), [], `forms whose tagged test has no PASS line from the merge base\n${forA.shown}`);
});

test('#6497.d87f1334 a test file that reaches suite A\'s tag by a namespace import, an export *, a dynamic import() or a require is run by A\'s before lane and its test reads PASS from the merge base', LIMIT, (t) => {
  const forA = runLaneForA(t);
  assert.deepEqual(formsWithoutTheirPass(forA, UNRESOLVED_FORMS), [], `files whose tagged test has no PASS line from the merge base\n${forA.shown}`);
});
