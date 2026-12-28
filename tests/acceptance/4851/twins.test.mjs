import assert from 'node:assert/strict';
import test from 'node:test';
import { problemsWithFourMsMiss, problemsWithKitTableReadings } from './kit-table.mjs';
import { gpuiComponentRelabelled, missingFourMsSaid, missingFourMsUnsaid, readAtThermalFair, withinFourMs } from './planted.mjs';

const holds = (problems) => assert.deepEqual(problems, [], problems.join('\n'));
const failsFor = (t, problems, reason) => {
  t.diagnostic(problems.join('\n'));
  assert.ok(problems.some((problem) => reason.test(problem)), `no problem matches ${reason}:\n${problems.join('\n')}`);
};

test('a planted record whose gpui-base reading is within 4 ms, read on a reference Mac at nominal thermal state beside #1477\'s gpui-component reading, meets both criteria', () => {
  holds(problemsWithKitTableReadings(withinFourMs()));
  holds(problemsWithFourMsMiss(withinFourMs()));
});

test('a planted record whose gpui-base reading misses 4 ms, saying so and naming deep-app\'s TableView instead, meets both criteria', () => {
  holds(problemsWithKitTableReadings(missingFourMsSaid()));
  holds(problemsWithFourMsMiss(missingFourMsSaid()));
});

test('AC1 twin: a gpui-base reading taken at thermal state fair, or #1477\'s gpui-component reading relabelled as gpui-base\'s, fails AC1', (t) => {
  failsFor(t, problemsWithKitTableReadings(readAtThermalFair()), /^INCONCLUSIVE: arms\.kit: .*thermal state is "fair"/);
  failsFor(t, problemsWithKitTableReadings(gpuiComponentRelabelled()), /^FAIL: arms\.kit\.raw is the gpui-component reading itself, relabelled/);
});

test('AC2 twin: a gpui-base reading 4.48 ms net of the blank arm whose record calls it within 4 ms and names no list instead fails AC2', (t) => {
  failsFor(t, problemsWithFourMsMiss(missingFourMsUnsaid()), /^FAIL: arms\.kit\.misses_4ms is false, but its p99 net of the blank arm is 4\.480 ms/);
  failsFor(t, problemsWithFourMsMiss(missingFourMsUnsaid()), /^FAIL: the gpui-base table misses 4 ms .* names no list the app uses instead/);
});
