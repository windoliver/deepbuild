import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { COMPUTE_ITEM, assertNotStriped, assertStriped, capturedAfter, plainScene, readPng, reasonsOf, removeScratch, sceneWithOperators, slotOf, windowOver } from './helpers.mjs';

after(removeScratch);

const CAPTURE_MS = 3000;

function capturedSlot(report, what) {
  const frame = capturedAfter(report, CAPTURE_MS);
  assert.ok(frame, `${what}: a frame at or after ${CAPTURE_MS} ms painted the layer's slot and captured its bytes; frames: ${JSON.stringify(report.frames.slice(-3)).slice(0, 1500)}`);
  return readPng(slotOf(frame).pixels);
}

test('AC1 #5710.c1df6f19 in the app\'s window a document with a gpu.compute@1 item and a gpu.pass@1 item reading its rows draws with no reason, and the pass\'s stripes are in the picture where the document without them has none', () => {
  const striped = windowOver([{ atMs: 0, doc: sceneWithOperators() }], 4000, [CAPTURE_MS]);
  const reasons = [...new Set(striped.frames.flatMap(reasonsOf))];
  assert.deepEqual(reasons, [], `the layer of a document with compute operator \`${COMPUTE_ITEM}\` and a pass reading it draws with no reason; the window gave ${JSON.stringify(reasons)}`);
  assertStriped(capturedSlot(striped, 'with its operators'), 'the document with its operators');
  const plain = windowOver([{ atMs: 0, doc: plainScene() }], 4000, [CAPTURE_MS]);
  assert.deepEqual([...new Set(plain.frames.flatMap(reasonsOf))], [], 'the same document without its operators draws with no reason');
  assertNotStriped(capturedSlot(plain, 'without its operators'), 'the same document without its operators');
});
