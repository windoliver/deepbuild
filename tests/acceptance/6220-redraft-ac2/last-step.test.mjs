import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { LAST_STEP, SPAN_SECONDS, TEST_MS, checkoutShow, exportedPiece, lastStepFailures, playedToEndedThenSoughtToDuration, workFolder } from './helpers.mjs';

const work = workFolder('checkout');
after(() => work.remove());

test(`#6220.a4b484cb a piece whose logic takes its last step at exactly its span of ${SPAN_SECONDS} s, exported by this checkout and played in the web player to ended and then sought to duration: probe() names step ${LAST_STEP} and the step hash the app names for step ${LAST_STEP}`, { timeout: TEST_MS }, async () => {
  const { bundle, app } = exportedPiece(checkoutShow(), work.dir);
  const reading = await playedToEndedThenSoughtToDuration(bundle);
  console.log(`the checkout's player: ${JSON.stringify(reading)}; the app: ${JSON.stringify(app)}`);
  assert.deepEqual(lastStepFailures(reading, app), []);
});
