import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FILE_MS, RECT, SQUARE, buildShow, laneOnExactCounts, naming } from './helper.mjs';

test('#2041 AC2 test.rounded_rect@1 described "Rounded rect" fails the lane naming it, "A rectangle with rounded corners" passes, and a sibling entry\'s copied description fails naming both', { timeout: FILE_MS }, () => {
  const restated = laneOnExactCounts(buildShow('test-rounded-restated'));
  assert.ok(restated.status === 1 && naming(restated.fails, RECT).length > 0, `"Rounded rect" for ${RECT}: the lane ${restated.said}`);
  const own = laneOnExactCounts(buildShow('test-rounded'));
  assert.ok(own.status === 0 && own.fails.length === 0, `"A rectangle with rounded corners" for ${RECT}: the lane ${own.said}`);
  const copied = laneOnExactCounts(buildShow('test-rounded-copied'));
  assert.ok(copied.status === 1 && naming(copied.fails, RECT, SQUARE).length > 0, `${SQUARE} copying ${RECT}'s description: the lane ${copied.said}`);
});
