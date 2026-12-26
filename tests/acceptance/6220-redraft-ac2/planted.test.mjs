import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  AFTER_ENDED, AFTER_SEEK, ONE_FLICK_EARLY_STEP, TEST_MS, TWIN, elementScriptOf, exportedPiece, lastStepFailures, namesAnotherHash, namesAnotherStep,
  plantedShow, playedToEndedThenSoughtToDuration, workFolder,
} from './helpers.mjs';

const work = workFolder('planted');
after(() => work.remove());

test(`planted twin ${TWIN}: a player built from a copy of this checkout whose element frames the core no later than one flick before the span fails the same judge after ended and after the seek to duration, naming step ${ONE_FLICK_EARLY_STEP} and the app's step hash for it`, { timeout: TEST_MS }, async () => {
  const show = plantedShow();
  const { bundle, app } = exportedPiece(show, work.dir);
  const element = elementScriptOf(bundle);
  for (const { path, wrong } of show.laid) for (const line of wrong) assert.ok(element.includes(line), `the planted bundle's element holds the wrong line of ${path}: ${line}`);
  const reading = await playedToEndedThenSoughtToDuration(bundle);
  console.log(`the planted player: ${JSON.stringify(reading)}; the app: ${JSON.stringify(app)}`);
  assert.deepEqual(lastStepFailures(reading, app), [
    namesAnotherStep(AFTER_ENDED, ONE_FLICK_EARLY_STEP), namesAnotherHash(AFTER_ENDED, app.oneFlickEarly, app),
    namesAnotherStep(AFTER_SEEK, ONE_FLICK_EARLY_STEP), namesAnotherHash(AFTER_SEEK, app.oneFlickEarly, app),
  ]);
});
