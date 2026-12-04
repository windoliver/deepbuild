import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REDRAFT_313, SUITE_313, SUITE_MS, judged313, linuxMissing, referenceMacMissing, runVitest } from './helpers.mjs';

const LONG = { timeout: SUITE_MS }; // deadline: a hung child run fails the test instead of holding the lane

function expect313Passes() {
  const { problems, redrafted } = judged313(runVitest([...SUITE_313, ...REDRAFT_313]));
  assert.deepEqual(problems, [], `every case of ${SUITE_313.join(' and ')} must pass, each case tests/acceptance/313-redraft-2560/ redrafts judged by its redraft (redrafted here: ${redrafted.join('; ') || 'none'})`);
}

test('#1121.67106686 the 313 generator and packaging suites pass on the Linux dev machine, each redrafted case judged by its 313-redraft-2560 redraft', LONG, (t) => {
  const missing = linuxMissing();
  if (missing) return t.skip(missing);
  expect313Passes();
});

test('#1121.67106686 the 313 generator and packaging suites pass on the reference Mac, each redrafted case judged by its 313-redraft-2560 redraft', LONG, async (t) => {
  const missing = await referenceMacMissing();
  if (missing) return t.skip(missing);
  expect313Passes();
});
