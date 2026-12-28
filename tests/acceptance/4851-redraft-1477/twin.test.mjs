import assert from 'node:assert/strict';
import test from 'node:test';
import { problemsWithFourMsMiss } from '../4851/kit-table.mjs';
import { problemsWithKitTableReadingsBeside } from './kit-table.mjs';
import { besideInRecord, gpuiComponentAsAnArm, gpuiComponentDropped } from './planted.mjs';

const holds = (problems) => assert.deepEqual(problems, [], problems.join('\n'));
const failsFor = (t, problems, reason) => {
  t.diagnostic(problems.join('\n'));
  assert.ok(problems.some((problem) => reason.test(problem)), `no problem matches ${reason}:\n${problems.join('\n')}`);
};

test('a planted record with the gpui-base reading as arms.kit and #1477\'s gpui-component reading as kit_gpui_component before decision meets the redrafted AC1 and the first draft\'s AC2', () => {
  holds(problemsWithKitTableReadingsBeside(besideInRecord()));
  holds(problemsWithFourMsMiss(besideInRecord()));
});

test('AC1 redraft twin: a record that lost #1477\'s gpui-component reading, or keeps it as an arm #1477\'s own test refuses, fails the redrafted AC1', (t) => {
  failsFor(t, problemsWithKitTableReadingsBeside(gpuiComponentDropped()), /^FAIL: the record holds no kit_gpui_component, #1477's gpui-component reading, beside arms\.kit$/);
  failsFor(t, problemsWithKitTableReadingsBeside(gpuiComponentAsAnArm()), /^FAIL: arms holds kit-gpui-component, which #1477's own record test refuses/);
});
