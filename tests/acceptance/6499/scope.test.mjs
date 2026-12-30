import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILD_EVERY_WORKSPACE, EDITS_A, EDITS_C, FIXTURE_TESTS, PACKAGES, PLACES, READS_A, READS_B, beforeLaneIn, outcomeOn, packagesBuiltFor } from './helpers.mjs';

const LIMIT = { timeout: 1_200_000 };

test('#6499.8f8e6727 a wrong program that edits a file of a has a and then b, which depends on a, built for it, and c not', LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    assert.deepEqual(packagesBuiltFor(result, EDITS_A), ['a', 'b'], `packages built for ${EDITS_A.name}\n${result.shown}`);
  }
});

test("#6499.aa8b1739 a test of b that reads a through a's build passes on the change and fails at its assertion on the wrong program that edits a", LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    assert.ok(result.stateLines.includes(READS_B.line), `b did not carry the wrong a; packages built for ${EDITS_A.name}: ${packagesBuiltFor(result, EDITS_A)}; missing: ${READS_B.line}\n${result.shown}`);
  }
});

test("#6499.828ac9d2 after a wrong program that edits a, the tests that failed on it read the change's a and b on a wrong program that edits only c and pass there, in a temporary copy and in a bay", LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    assert.equal(result.usedBay, place === 'bay', `whether the lane ran in a bay\n${result.shown}`);
    const readers = { a: READS_A, b: READS_B };
    const outcomes = (program) => Object.fromEntries(Object.entries(readers).map(([name, reader]) => [name, outcomeOn(result, program, reader)]));
    assert.deepEqual(outcomes(EDITS_A), { a: 'fail', b: 'fail' }, `the test that reads each package, on ${EDITS_A.name}\n${result.shown}`);
    assert.deepEqual(outcomes(EDITS_C), { a: 'pass', b: 'pass' }, `the test that reads each package, on ${EDITS_C.name}, which edits only c\n${result.shown}`);
  }
});

test("#6499.cfe01ad0 a wrong program that holds a file outside the workspace packages, a package's package.json or the lock has every workspace built", LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    const leftOut = Object.fromEntries(BUILD_EVERY_WORKSPACE.map((program) => [program.path, PACKAGES.filter((name) => !packagesBuiltFor(result, program).includes(name))]));
    assert.deepEqual(leftOut, Object.fromEntries(BUILD_EVERY_WORKSPACE.map(({ path }) => [path, []])), `packages left out for the wrong program that edits each file\n${result.shown}`);
  }
});

test("#6499.8cf00661 with every wrong program, each test's state line is the one a lane that builds every workspace gives", LIMIT, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    const differing = FIXTURE_TESTS.filter(({ line }) => !result.stateLines.includes(line)).map(({ name, program }) => `${name}, on ${program.name}`);
    assert.deepEqual(differing, [], `tests whose state line differs\n${result.shown}`);
    assert.deepEqual(result.stateLines, FIXTURE_TESTS.map(({ line }) => line), `the state lines\n${result.shown}`);
  }
});
