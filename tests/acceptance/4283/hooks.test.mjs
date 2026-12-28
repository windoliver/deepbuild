import { join } from 'node:path';
import test from 'node:test';
import { affected, afterHook, ALONE, expectPassed, IDLE_MIN, LANE, LINGER_MIN, sandbox, SUITE, suiteHook, TEARDOWN_LINGER_MIN, TEST, topHook, tree } from './helpers.mjs';

const SUITE_HOOK = `${ALONE}/suite-hook.test.mjs`;
const TOP_HOOK = `${ALONE}/top-hook.test.mjs`;
const AFTER_HOOK = `${ALONE}/after-hook.test.mjs`;

async function runOne(t, path, content, linger) {
  const box = sandbox(t);
  const fixture = tree(box, { [`${ALONE}/lane.json`]: LANE, [path]: content(box) });
  const file = join(box.dir, 'results.json');
  const run = await affected(box, fixture, [`--results=${file}`, path], { DEEP_JOB_LINGER_MIN: String(linger), DEEP_JOB_IDLE_MIN: String(IDLE_MIN) });
  return { box, run, file };
}

test("#4283.2bed889c a file whose suite's before hook writes nothing for longer than the grace, after an earlier test of the file passed, is not ended and passes", TEST, async (t) => {
  const { box, run, file } = await runOne(t, SUITE_HOOK, suiteHook, LINGER_MIN);
  expectPassed(box, run, file, SUITE_HOOK, `the before hook of its suite "${SUITE}" ran, after an earlier test had passed`);
});

test('#4283.a0f296e6 a file whose top-level before hook outlasts the grace before its first test is not ended and passes', TEST, async (t) => {
  const { box, run, file } = await runOne(t, TOP_HOOK, topHook, LINGER_MIN);
  expectPassed(box, run, file, TOP_HOOK, 'its top-level before hook ran before its first test');
});

test('#4283.a0f296e6 a file whose after hook takes 5 s under a grace of 10 s passes', TEST, async (t) => {
  const { box, run, file } = await runOne(t, AFTER_HOOK, afterHook, TEARDOWN_LINGER_MIN);
  expectPassed(box, run, file, AFTER_HOOK, 'its after hook ran');
});
