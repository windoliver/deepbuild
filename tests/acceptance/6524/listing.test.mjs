import assert from 'node:assert/strict';
import test from 'node:test';
import { beforeLaneOnTheFixture, BY_PATH, HELPER, listedAndReadInFull, OWN, provenOnTheMergeBase, RUST, rustStateLine, TAGGED_TEST_FILES } from './fixture.mjs';

const LIMIT = { timeout: 600_000 };

let laneNamingTheIssue;
const runLaneNamingTheIssue = (t) => (laneNamingTheIssue ??= beforeLaneOnTheFixture(t, { namesTheIssue: true }));

const filesWithoutTheirLine = (lane, expected) => expected.filter(({ line }) => !lane.lines.includes(line)).map(({ file }) => file);

test('#6524.6dc15113 the before lane gives the tests tagged in their own text, through a name imported from a helper and in a Rust test file the state lines the merge base gives them', LIMIT, (t) => {
  const lane = runLaneNamingTheIssue(t);
  const expected = [OWN, HELPER].map((each) => ({ file: each.file, line: provenOnTheMergeBase(each) })).concat({ file: RUST.file, line: rustStateLine(RUST) });
  assert.deepEqual(filesWithoutTheirLine(lane, expected), [], `files whose tests lack their state line\n${lane.shown}`);
});

test('#6524.6dc15113 the before lane gives the test tagged only through a file a call names by its relative path the state line the merge base gives it', LIMIT, (t) => {
  const lane = runLaneNamingTheIssue(t);
  assert.deepEqual(filesWithoutTheirLine(lane, [{ file: BY_PATH.file, line: provenOnTheMergeBase(BY_PATH) }]), [], `files whose tests lack their state line\n${lane.shown}`);
});

test('#6524.26dc2f53 with 200 more test files that hold no tag of the issue the before lane says it read in full no more test files than the four tagged ones', LIMIT, (t) => {
  const lane = runLaneNamingTheIssue(t);
  const counts = listedAndReadInFull(lane.lines);
  assert.ok(counts, `no single before line with how many test files it listed and how many it read in full\n${lane.shown}`);
  assert.ok(counts.read <= TAGGED_TEST_FILES.length, `listed ${counts.listed} test files and read ${counts.read} in full, more than the ${TAGGED_TEST_FILES.length} tagged\n${lane.shown}`);
});

test('#6524.3f901b7a for a change that names no issue and touches one tagged test file the before lane gives its test the state line the merge base gives it and says it read one file in full', LIMIT, (t) => {
  const lane = beforeLaneOnTheFixture(t, { namesTheIssue: false });
  assert.ok(lane.lines.includes(provenOnTheMergeBase(OWN)), `no line ${provenOnTheMergeBase(OWN)}\n${lane.shown}`);
  const counts = listedAndReadInFull(lane.lines);
  assert.ok(counts, `no single before line with how many test files it listed and how many it read in full\n${lane.shown}`);
  assert.equal(counts.read, 1, `listed ${counts.listed} test files and read ${counts.read} in full\n${lane.shown}`);
});
