import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { after, test } from 'node:test';
import {
  FIRST, HARMLESS_TWIN_LINE, HELPER, SECOND, buildsOf, carriedLine, changeRunsOf, fixtureRepository, mergeBaseRunsOf, recordOf,
  stateOf, traceLines, wholeLine, withOneMoreNewline, wrongProgramRunsOf,
} from './helpers.mjs';

const LIMIT = { timeout: 3_600_000 };

const removalsAtTheEnd = [];
after(() => removalsAtTheEnd.forEach((remove) => remove()));

let recorded;
const recordedFixture = () => {
  if (!recorded) {
    const fixture = fixtureRepository((remove) => removalsAtTheEnd.push(remove));
    const earlier = fixture.prove();
    recorded = { fixture, earlier, record: recordOf(earlier.recordFolder) };
  }
  const { earlier, record } = recorded;
  assert.ok(record, `the earlier proof kept no proof-record.json in DEEP_PROOF_RECORD\n${earlier.shown}`);
  assert.equal(record.finished, true, `the earlier proof's record is not finished\n${earlier.shown}`);
  assert.deepEqual([FIRST, SECOND].map((each) => record.tests?.find((row) => row.test === each.key)?.line), [wholeLine(FIRST), wholeLine(SECOND)], `the earlier record's lines\n${earlier.shown}`);
  return recorded;
};

const correctedSecondTestFile = ({ fixture }) => {
  fixture.resetToTheRecordedChange();
  fixture.correct(withOneMoreNewline(fixture, SECOND.file), 'Correct the second suite');
};

let carriedTrace;
const carriedTraceRun = () => {
  const shared = recordedFixture();
  if (!carriedTrace) {
    correctedSecondTestFile(shared);
    carriedTrace = shared.fixture.prove({ lane: 'trace', earlierFolder: shared.earlier.recordFolder });
  }
  return carriedTrace;
};

const assertCarried = (result, each, tree) => {
  assert.ok(result.lines.includes(carriedLine(each, tree)), `missing: ${carriedLine(each, tree)}\n${result.shown}`);
  assert.equal(mergeBaseRunsOf(result, each), 0, `merge-base runs of ${each.file}\n${result.shown}`);
  assert.equal(buildsOf(result, each), 0, `builds of the wrong program ${each.twin.folder}\n${result.shown}`);
  assert.equal(wrongProgramRunsOf(result, each), 0, `runs of ${each.file} on the wrong program ${each.twin.folder}\n${result.shown}`);
  assert.ok(changeRunsOf(result, each) >= 1, `runs of ${each.file} on the change\n${result.shown}`);
};

const assertRanWhole = (result, each, line = wholeLine(each), twinLine = each.twin.line) => {
  assert.deepEqual(result.stateLines.filter((state) => state.includes(` ${each.key}: `)), [line], `the state lines of ${each.key}\n${result.shown}`);
  assert.ok(mergeBaseRunsOf(result, each) >= 1, `merge-base runs of ${each.file}\n${result.shown}`);
  assert.ok(buildsOf(result, each, twinLine) >= 1, `builds of the wrong program ${each.twin.folder}\n${result.shown}`);
};

test('#6556.ad738893 after a change to the second suite\'s test file only, the first suite\'s line is carried from the earlier tree with no merge-base run and no wrong program built, and the second suite runs whole', LIMIT, () => {
  const { fixture, record } = recordedFixture();
  const result = carriedTraceRun();
  assert.deepEqual(result.recordLines, [`before: the record ${record.sha256} of the tree ${fixture.earlierTree}: carries the lines of 1 test files`], `the line for the record given\n${result.shown}`);
  assertCarried(result, FIRST, fixture.earlierTree);
  assertRanWhole(result, SECOND);
});

test('#6556.b30ad822 a test\'s line is not carried, and it runs whole, when the change since the record touches a file outside the test paths, its own file, a helper it imports or a file of its wrong program', LIMIT, async (t) => {
  const { fixture, earlier } = recordedFixture();
  const cases = [
    { moved: 'NOTES.md', files: () => ({ 'NOTES.md': 'Prices are in cents.\n' }), secondCarried: false },
    { moved: FIRST.file, files: () => withOneMoreNewline(fixture, FIRST.file), secondCarried: true },
    { moved: HELPER, files: () => withOneMoreNewline(fixture, HELPER), secondCarried: true },
    { moved: `${FIRST.twin.folder}/lines.json`, files: () => withOneMoreNewline(fixture, `${FIRST.twin.folder}/lines.json`), secondCarried: true },
  ];
  for (const { moved, files, secondCarried } of cases) {
    await t.test(`moving ${moved} keeps the first suite's line from being carried`, () => {
      fixture.resetToTheRecordedChange();
      fixture.correct(files(), `Move ${moved}`);
      const result = fixture.prove({ earlierFolder: earlier.recordFolder });
      assert.deepEqual(result.lines.filter((line) => line.includes('carried from') && line.includes(FIRST.key)), [], `${moved} moved, yet the first suite's line is carried\n${result.shown}`);
      assertRanWhole(result, FIRST);
      if (secondCarried) assertCarried(result, SECOND, fixture.earlierTree);
    });
  }
});

test('#6556.6e89102e nothing is carried when the earlier line is not a PASS, the record is of a proof that did not finish, the merge base differs, or the record names another toolchain', LIMIT, async (t) => {
  const { fixture, earlier: recordedProof } = recordedFixture();
  const assertNothingCarried = (result, which) => {
    assert.deepEqual(result.lines.filter((line) => line.includes('carried from')), [], `${which}, yet lines are carried\n${result.shown}`);
  };

  await t.test('an earlier line that is not a PASS is not carried', () => {
    const notPassed = fixtureRepository(after, { firstTwinLine: HARMLESS_TWIN_LINE });
    const earlier = notPassed.prove();
    const record = recordOf(earlier.recordFolder);
    assert.ok(record?.finished, `the earlier proof kept no finished proof-record.json\n${earlier.shown}`);
    assert.notEqual(record.tests?.find((row) => row.test === FIRST.key)?.state, 'PASS', `the earlier record's state of ${FIRST.key}\n${earlier.shown}`);
    notPassed.correct(withOneMoreNewline(notPassed, SECOND.file), 'Correct the second suite');
    const result = notPassed.prove({ earlierFolder: earlier.recordFolder });
    assertNothingCarried(result, 'the earlier line of the first suite is not a PASS');
    assert.ok(buildsOf(result, FIRST, HARMLESS_TWIN_LINE) >= 1, `builds of the wrong program ${FIRST.twin.folder}\n${result.shown}`);
    assert.ok(mergeBaseRunsOf(result, FIRST) >= 1, `merge-base runs of ${FIRST.file}\n${result.shown}`);
  });

  await t.test('a record of a proof that did not finish carries nothing', async () => {
    fixture.resetToTheRecordedChange();
    const stopped = await fixture.stopAProofAfterItsFirstRecord();
    assert.ok(stopped.unfinished, 'the stopped proof left no proof-record.json with "finished": false');
    correctedSecondTestFile({ fixture });
    const result = fixture.prove({ earlierFolder: stopped.recordFolder });
    assertNothingCarried(result, 'the record is of a proof that did not finish');
    assert.equal(result.recordLines.length, 1, `the line for the record given\n${result.shown}`);
    assert.match(result.recordLines[0], /: nothing is carried, /, result.shown);
    assertRanWhole(result, FIRST);
  });

  await t.test('a record of another merge base carries nothing', () => {
    fixture.resetToTheRecordedChange();
    fixture.moveTheMergeBaseToAnEmptyCommit();
    const result = fixture.prove({ earlierFolder: recordedProof.recordFolder });
    assertNothingCarried(result, 'the merge base differs');
    assert.match(result.recordLines.join('\n'), /^before: the record [0-9a-f]{64} of the tree [0-9a-f]+: nothing is carried, /, result.shown);
    assertRanWhole(result, FIRST);
    assertRanWhole(result, SECOND);
  });

  await t.test('a record that names another toolchain carries nothing', () => {
    fixture.resetToTheRecordedChange();
    const otherToolchain = fixture.proveWithAnotherCargo();
    const record = recordOf(otherToolchain.recordFolder);
    assert.ok(record?.finished, `the proof with another cargo kept no finished proof-record.json\n${otherToolchain.shown}`);
    assert.equal(record.toolchain?.cargo, 'cargo 0.0.1-fixture (another toolchain)', `the record's cargo\n${otherToolchain.shown}`);
    correctedSecondTestFile({ fixture });
    const result = fixture.prove({ earlierFolder: otherToolchain.recordFolder });
    assertNothingCarried(result, 'the record names another toolchain');
    assert.match(result.recordLines.join('\n'), /^before: the record [0-9a-f]{64} of the tree [0-9a-f]+: nothing is carried, /, result.shown);
    assertRanWhole(result, FIRST);
  });
});

test('#6556.e088435a a test whose line could be carried and which fails on the change reads FAIL on the change', LIMIT, (t) => {
  const shared = recordedFixture();
  const { fixture, earlier } = shared;
  correctedSecondTestFile(shared);
  writeFileSync(fixture.gate(`break-${FIRST.name}`), '');
  t.after(() => rmSync(fixture.gate(`break-${FIRST.name}`), { force: true }));
  const result = fixture.prove({ earlierFolder: earlier.recordFolder });
  assert.deepEqual(stateOf(result, FIRST), ['FAIL'], `the states of ${FIRST.key}\n${result.shown}`);
  assert.ok(result.stateLines.some((line) => line.startsWith(`FAIL before: ${FIRST.key}: fails on the change`)), `no line says ${FIRST.key} fails on the change\n${result.shown}`);
  assert.ok(changeRunsOf(result, FIRST) >= 1, `runs of ${FIRST.file} on the change\n${result.shown}`);
});

test('#6556.910fdcab for the first criterion\'s change each test reads the state a proof given no record reads, and the trace lane reads the same', LIMIT, () => {
  const shared = recordedFixture();
  const carried = carriedTraceRun();
  correctedSecondTestFile(shared);
  const unrecorded = shared.fixture.prove({ lane: 'trace' });
  assert.ok(carried.lines.includes(carriedLine(FIRST, shared.fixture.earlierTree)), `missing: ${carriedLine(FIRST, shared.fixture.earlierTree)}\n${carried.shown}`);
  assert.deepEqual(unrecorded.recordLines, [], `a proof given no record printed a record line\n${unrecorded.shown}`);
  for (const each of [FIRST, SECOND]) assert.deepEqual(stateOf(carried, each), stateOf(unrecorded, each), `the states of ${each.key}, given the record and given none\ngiven the record:\n${carried.shown}\ngiven none:\n${unrecorded.shown}`);
  assert.deepEqual(traceLines(carried), traceLines(unrecorded), `the trace lines, given the record and given none\ngiven the record:\n${carried.shown}\ngiven none:\n${unrecorded.shown}`);
  assert.equal(carried.status, unrecorded.status, `the exit status, given the record and given none\ngiven the record:\n${carried.shown}\ngiven none:\n${unrecorded.shown}`);
});
