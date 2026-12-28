import assert from 'node:assert/strict';
import { test } from 'node:test';
import { debugBinary, requireNewPin } from './common.mjs';
import { liveRun, mentions, requireShown, scenario, STILL_MS, stillBoard, stillProblem } from './show.mjs';

const WATCH = { watch_from: 'settled', watch_ms: STILL_MS };

test('AC4 #3502.e758e239 on the new pin, the still board, once settled in the app\'s shown window, runs 0 request-frame callbacks over 60 s', { timeout: 3 * 3_600_000 }, () => {
  requireNewPin();
  const live = liveRun(debugBinary('deep-show'), scenario(stillBoard(), WATCH));
  requireShown(live, 'the still minute');
  console.log(`AC4 request_frames ${live.request_frames} at ${live.display?.refresh_hz} Hz`);
  assert.equal(stillProblem(live), null);
});

test('AC4 #3502.e758e239 a planted link that never pauses (link_never_stops) fails the same check, naming the count', { timeout: 3 * 3_600_000 }, () => {
  const live = liveRun(debugBinary('deep-show'), scenario(stillBoard(), WATCH, 'link_never_stops'));
  requireShown(live, 'link_never_stops');
  const problem = stillProblem(live);
  console.log(`AC4 planted: ${problem ?? 'no request-frame callback'}`);
  assert.ok(problem !== null && live.request_frames > 0 && mentions(problem, live.request_frames), `the check fails the planted link, naming its ${live.request_frames} callbacks: ${problem}`);
});
