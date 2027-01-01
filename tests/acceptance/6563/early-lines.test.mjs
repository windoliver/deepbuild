import assert from 'node:assert/strict';
import test from 'node:test';
import { FAILS_ON_BASE, FAILS_ON_CHANGE, FIRST, PARENT, SECOND, SETTLED_BEFORE_SECOND_BUILD, TWO_WRONG_PROGRAMS, UNAPPLIED_WRONG_PROGRAM, entriesNaming, finishedProof, mergeBaseLaneProof, passNaming, printedWhenBuildStarted, proofStoppedDuringSecondBuild } from './helpers.mjs';

const LIMIT = { timeout: 1_800_000 };

function printedBefore(result, program) {
  const printed = printedWhenBuildStarted(result, program);
  assert.ok(printed, `no build of ${program.name} was logged\n${result.shown}`);
  return printed;
}

test("#6563.737ef2e9 the FAIL line of a test that fails on the change, with its Fix line, is printed before the first wrong program's build starts", LIMIT, async (t) => {
  const [result, reference] = [await finishedProof(t), await mergeBaseLaneProof(t)];
  const expected = entriesNaming(reference.entries, FAILS_ON_CHANGE);
  assert.equal(expected.length, 1, `the merge base's lane line for ${FAILS_ON_CHANGE.key}\n${reference.shown}`);
  assert.match(expected[0], /^FAIL before: .*: fails on the change \(.*\)\n {2}Fix: /, reference.shown);
  assert.deepEqual(entriesNaming(printedBefore(result, FIRST), FAILS_ON_CHANGE), expected, `lines naming ${FAILS_ON_CHANGE.key} printed before the build of ${FIRST.name} started\n${result.shown}`);
});

test('#6563.96c89924 a test proven by the merge base reads PASS before any wrong program is built, and one that fails on its first wrong program reads PASS before its second is built', LIMIT, async (t) => {
  const result = await finishedProof(t);
  assert.deepEqual(passNaming(printedBefore(result, FIRST), FAILS_ON_BASE), [`PASS before: ${FAILS_ON_BASE.key}: failed on the merge base at its assertion`], `PASS of ${FAILS_ON_BASE.key} printed before the build of ${FIRST.name} started\n${result.shown}`);
  assert.deepEqual(passNaming(printedBefore(result, SECOND), TWO_WRONG_PROGRAMS), [`PASS before: ${TWO_WRONG_PROGRAMS.key}: failed on ${FIRST.name} at its assertion`], `PASS of ${TWO_WRONG_PROGRAMS.key} printed before the build of ${SECOND.name} started\n${result.shown}`);
});

test('#6563.68682a5e a test whose wrong program does not apply never reads PASS, and a parent proven through its subtests reads PASS only after its last subtest is settled', LIMIT, async (t) => {
  const result = await finishedProof(t);
  assert.deepEqual(passNaming(result.entries, UNAPPLIED_WRONG_PROGRAM), [], `PASS lines of ${UNAPPLIED_WRONG_PROGRAM.key}, whose wrong program does not apply\n${result.shown}`);
  assert.deepEqual(passNaming(printedBefore(result, SECOND), PARENT), [], `PASS of ${PARENT.key} printed before the build of ${SECOND.name}, which settles its second subtest, started\n${result.shown}`);
  assert.deepEqual(passNaming(result.entries, PARENT), [`PASS before: ${PARENT.key}: each of its 2 subtests is proven`], `PASS of ${PARENT.key} at the end\n${result.shown}`);
});

test("#6563.97b1ed57 a finished proof prints each of the merge base lane's before and trace lines once, with the same states and words, and exits the same", LIMIT, async (t) => {
  const [result, reference] = [await finishedProof(t), await mergeBaseLaneProof(t)];
  const twice = result.entries.filter((entry, index) => result.entries.indexOf(entry) !== index);
  assert.deepEqual(twice, [], `lines printed more than once\n${result.shown}`);
  assert.deepEqual(result.entries.filter((entry) => !reference.entries.includes(entry)), [], `lines the merge base's lane does not print\n${result.shown}\n${reference.shown}`);
  assert.deepEqual(reference.entries.filter((entry) => !result.entries.includes(entry)), [], `lines of the merge base's lane missing\n${result.shown}\n${reference.shown}`);
  assert.ok(reference.entries.some((entry) => entry.startsWith('PASS trace: ')), `the merge base's lane printed its trace line\n${reference.shown}`);
  assert.deepEqual(result.exit, reference.exit, `exit\n${result.shown}\n${reference.shown}`);
});

test("#6563.6696fd5d a proof stopped during a wrong program's build keeps every line settled before the stop, prints no trace line and exits non-zero", LIMIT, async (t) => {
  const [result, reference] = [await proofStoppedDuringSecondBuild(t), await mergeBaseLaneProof(t)];
  assert.ok(result.stopped, `the proof was stopped during the build of ${SECOND.name}\n${result.shown}`);
  for (const settled of SETTLED_BEFORE_SECOND_BUILD) {
    const expected = entriesNaming(reference.entries, settled);
    assert.equal(expected.length, 1, `the merge base's lane line for ${settled.key}\n${reference.shown}`);
    assert.deepEqual(entriesNaming(result.entries, settled), expected, `lines naming ${settled.key} on the stopped proof\n${result.shown}`);
  }
  assert.deepEqual(result.entries.filter((entry) => / trace: /.test(entry.split('\n')[0])), [], `trace lines of the stopped proof\n${result.shown}`);
  assert.notEqual(result.exit.status, 0, `exit of the stopped proof\n${result.shown}`);
});
