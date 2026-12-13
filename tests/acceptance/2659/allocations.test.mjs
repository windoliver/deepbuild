import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ID, runProbe } from './lib.mjs';
import { FRAMES, KINDS, allocating, request } from './allocations.mjs';

test(`${ID[1]} after the first frame, ${FRAMES} frames of a document holding one constraint of each kind, and of each kind alone, allocate nothing on the heap`, { timeout: 4 * 3_600_000 }, () => {
  const results = runProbe('kinds', request());
  const { refused, over, counted } = allocating(results);
  assert.deepEqual(refused, [], `BLOCKED: the motion program refused a fixture, so its frames were not counted:\n${refused.join('\n')}`);
  assert.equal(counted, KINDS.length + 1, `BLOCKED: the probe counted ${counted} of ${KINDS.length + 1} documents: ${JSON.stringify(results)}`);
  assert.deepEqual(over, [], `frames after the first allocated, by constraint kind:\n${over.join('\n')}`);
});

test(`${ID[2]} the planted constraint that builds one vector per frame fails the allocation test, naming the constraint kind it allocates in`, { timeout: 4 * 3_600_000 }, () => {
  const results = runProbe('planted', request());
  const { refused, over } = allocating(results);
  assert.deepEqual(refused, [], `BLOCKED: the motion program refused a fixture under the planted constraint:\n${refused.join('\n')}`);
  const named = over.filter((line) => KINDS.some((kind) => line.startsWith(`${kind}:`)));
  assert.ok(named.length > 0, `the planted constraint passed the allocation test: no constraint kind's document allocated: ${JSON.stringify(results)}`);
  const perFrame = results.filter((r) => r.allocations >= FRAMES);
  assert.ok(perFrame.length > 0, `the planted constraint allocated fewer than once a frame in every document: ${JSON.stringify(results)}`);
});
