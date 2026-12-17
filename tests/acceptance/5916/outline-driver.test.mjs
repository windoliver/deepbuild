import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { FLICKS, evalCall, outlineIssues, potterDrivingOutlinePoint, presentThen, pulls, removeScratch, shown } from './helpers.mjs';

after(removeScratch);

const POINT = 'items/vase/params/outline/2';
const RADIUS = 'items/clay/params/radius';
const near = (actual, expected, what) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) < 1e-6, `${what}: expected ${expected}, got ${shown(actual)}`);

test("#5916.b1c21445 the potter whose driver targets items/vase/params/outline/2/0 presents with no issue at the vase's outline, and at h = 0 the point reads 0.27", () => {
  const [presented, frame] = presentThen(potterDrivingOutlinePoint(), [evalCall(0, [POINT, RADIUS])]);
  assert.equal(presented.outcome, 'presented', `the document presents: ${shown(presented)}`);
  assert.deepEqual(outlineIssues(presented), [], `presenting raises no issue at the vase's outline: ${shown(presented)}`);
  assert.equal(frame.outcome, 'evaluated', `the frame at 0 s evaluates: ${shown(frame)}`);
  assert.deepEqual(outlineIssues(frame), [], `the frame at 0 s raises no issue at the vase's outline: ${shown(frame.issues)}`);
  const point = frame.values?.[POINT];
  assert.ok(Array.isArray(point), `the vase's outline point 2 reads as a list: ${shown(frame.values)}`);
  near(point[0], 0.27, 'the driven radius of outline point 2 at h = 0');
  near(point[1], 0.3, 'the undriven height of outline point 2');
  near(frame.values?.[RADIUS], 0.16, 'the clay ball radius its own driver gives at h = 0');
});

test("#5916.b1c21445 after five pulls raise game.height to 1 the driver moves the vase's outline point 2 to 0.37 as the clay ball's driver moves its radius to 0.05, with no issue at the vase's outline", () => {
  const [presented, frame] = presentThen(potterDrivingOutlinePoint(), [evalCall(6 * FLICKS, [POINT, RADIUS], pulls(5))]);
  assert.equal(presented.outcome, 'presented', `the document presents: ${shown(presented)}`);
  assert.equal(frame.outcome, 'evaluated', `the frame at 6 s evaluates: ${shown(frame)}`);
  assert.deepEqual(outlineIssues(frame), [], `the frame at 6 s raises no issue at the vase's outline: ${shown(frame.issues)}`);
  near(frame.values?.[RADIUS], 0.05, 'the clay ball radius its own driver gives at h = 1');
  const point = frame.values?.[POINT];
  assert.ok(Array.isArray(point), `the vase's outline point 2 reads as a list: ${shown(frame.values)}`);
  near(point[0], 0.37, 'the driven radius of outline point 2 at h = 1');
  near(point[1], 0.3, 'the undriven height of outline point 2');
});
