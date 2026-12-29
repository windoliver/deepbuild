import assert from 'node:assert/strict';
import test from 'node:test';
import { EDITS_A, EDITS_UNREAD_FILE, EDITS_WHAT_AN_UNFOLLOWED_SCRIPT_READS, FIXTURE_TESTS, PACKAGES, PLACES, READ_BY_BUILDS, READS_A, beforeLaneIn, outcomeOn, packagesBuiltFor } from './helpers.mjs';

const LIMIT = { timeout: 1_200_000 };

const packagesLeftOut = (result, programs) => Object.fromEntries(programs.map((program) => [program.path, PACKAGES.filter((name) => !packagesBuiltFor(result, program).includes(name))]));
const noneLeftOut = (programs) => Object.fromEntries(programs.map(({ path }) => [path, []]));

test("#6505.923b2b5b a wrong program that edits only a file no package build reads has no package built, and its tests read the change's build of every package", LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    assert.deepEqual(packagesBuiltFor(result, EDITS_UNREAD_FILE), [], `packages built for ${EDITS_UNREAD_FILE.name}, which edits only ${EDITS_UNREAD_FILE.path}\n${result.shown}`);
  }
});

test("#6505.0c5dde12 a wrong program that edits the script a package's build runs, a file that script imports, or the config a package's tsconfig.json extends has every workspace built", LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    assert.deepEqual(packagesLeftOut(result, READ_BY_BUILDS), noneLeftOut(READ_BY_BUILDS), `packages not built for the wrong program that edits each file\n${result.shown}`);
  }
});

test('#6505.e782e8e3 a wrong program that edits a file outside the packages which a build script reads by a path the lane cannot resolve has every workspace built', LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    const programs = [EDITS_WHAT_AN_UNFOLLOWED_SCRIPT_READS];
    assert.deepEqual(packagesLeftOut(result, programs), noneLeftOut(programs), `packages not built for ${EDITS_WHAT_AN_UNFOLLOWED_SCRIPT_READS.name}\n${result.shown}`);
  }
});

test("#6505.02dbb039 after a wrong program that edits a file of a, the test of a that failed on it passes on a later wrong program that edits only a file no build reads, reading the change's build", LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    const outcomes = Object.fromEntries([EDITS_A, EDITS_UNREAD_FILE].map((program) => [program.name, outcomeOn(result, program, READS_A)]));
    assert.deepEqual(outcomes, { [EDITS_A.name]: 'fail', [EDITS_UNREAD_FILE.name]: 'pass' }, `the test that reads package a, on each wrong program in turn\n${result.shown}`);
  }
});

test("#6505.8cf00661 with every wrong program, each test's state line is the one the lane that builds every workspace gives", LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    const differing = FIXTURE_TESTS.filter(({ line }) => !result.stateLines.includes(line)).map(({ name, program }) => `${name}, on ${program.name}`);
    assert.deepEqual(differing, [], `tests whose state line differs\n${result.shown}`);
    assert.deepEqual([...result.stateLines].sort(), FIXTURE_TESTS.map(({ line }) => line).sort(), `the state lines\n${result.shown}`);
  }
});
