import assert from 'node:assert/strict';
import test from 'node:test';
import { EDITED_SECOND, FIRST, SECOND, buildsOf, closesTraceLine, linesNaming, partOf, partOfThenCloses, partOfTraceLine, passedOnTheChange, proofOnTwoSuites, provenByTwinLine } from './helpers.mjs';

const LIMIT = { timeout: 1_200_000 };

let editsOnlySecond;
const runEditsOnlySecond = (t) => (editsOnlySecond ??= proofOnTwoSuites(t, { commits: partOf(EDITED_SECOND) }));

test('#6567.2e2d1a0e a Part of change that edits only the second suite builds no wrong program of the first, runs its test on the change, prints one left-alone line for it and no PASS, and proves the second as today', LIMIT, (t) => {
  const result = runEditsOnlySecond(t);
  assert.equal(buildsOf(result, FIRST), 0, `workspace builds of the first suite's wrong program ${FIRST.twin}\n${result.shown}`);
  assert.ok(passedOnTheChange(result, FIRST), `the first suite's test has no pass on the change in the kept reports\n${result.shown}`);
  const named = linesNaming(result, FIRST);
  assert.deepEqual(result.stateLines.filter((line) => line.includes(FIRST.key)), [], `state lines that name the left-alone test\n${result.shown}`);
  assert.equal(named.length, 1, `lines that name the left-alone test\n${result.shown}`);
  assert.ok(named[0].startsWith(`before: ${FIRST.key}: `) && named[0].includes('left alone'), `the left-alone line: ${named[0]}\n${result.shown}`);
  assert.equal(buildsOf(result, SECOND), 1, `workspace builds of the second suite's wrong program ${SECOND.twin}\n${result.shown}`);
  assert.ok(result.lines.includes(provenByTwinLine(SECOND)), `missing: ${provenByTwinLine(SECOND)}\n${result.shown}`);
});

test('#6567.355ddffd the trace of a Part of change that leaves the first suite alone lists its criterion open and credits the second', LIMIT, (t) => {
  const result = runEditsOnlySecond(t);
  assert.deepEqual(result.lines.filter((line) => line.startsWith('PASS trace:') || line.startsWith('FAIL trace:')), [partOfTraceLine(FIRST)], `the trace lines; a lane that credits the left-alone criterion ${FIRST.tag} fails here\n${result.shown}`);
});

test('#6567.355ddffd the same change with Closes in a commit builds both wrong programs and proves both tests as today', LIMIT, (t) => {
  const result = proofOnTwoSuites(t, { commits: partOfThenCloses(EDITED_SECOND) });
  assert.deepEqual([buildsOf(result, FIRST), buildsOf(result, SECOND)], [1, 1], `workspace builds of ${FIRST.twin} and ${SECOND.twin}; a lane that leaves a test alone under Closes fails here\n${result.shown}`);
  for (const line of [provenByTwinLine(FIRST), provenByTwinLine(SECOND), closesTraceLine]) assert.ok(result.lines.includes(line), `missing: ${line}\n${result.shown}`);
  assert.equal(result.status, 0, result.shown);
});
