import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { assertNotStriped, assertStriped, capturedAfter, handedFrame, plainScene, readPng, reasonsOf, removeScratch, sceneWithOperators, slotOf, windowOver } from './helpers.mjs';

after(removeScratch);

const ADDED_MS = 2500;
const BEFORE_MS = 2000;
const AFTER_MS = 5500;

test('AC2 #5710.89d8df32 a revision that adds a compute and a pass operator to a document already on screen draws with them in the same view, its frame numbers running on, with no reason', () => {
  const report = windowOver([{ atMs: 0, doc: plainScene() }, { atMs: ADDED_MS, doc: sceneWithOperators() }], 6000, [BEFORE_MS, AFTER_MS]);
  const reasons = [...new Set(report.frames.flatMap(reasonsOf))];
  assert.deepEqual(reasons, [], `the layer draws both revisions with no reason; the window gave ${JSON.stringify(reasons)}`);
  const handed = handedFrame(report, 2);
  const before = capturedAfter(report, BEFORE_MS);
  assert.ok(before && before.frame < handed, `a frame before the revision was handed (frame ${handed}) captured the layer's slot`);
  assertNotStriped(readPng(slotOf(before).pixels), 'the document before the revision');
  const later = capturedAfter(report, AFTER_MS);
  assert.ok(later && later.frame > handed, 'a frame after the revision was handed captured the layer\'s slot');
  assertStriped(readPng(slotOf(later).pixels), 'the revision that added the operators');
  const seqs = report.frames.map(slotOf).filter(Boolean).map((s) => s.frame_seq);
  const fell = seqs.findIndex((seq, k) => k > 0 && seq < seqs[k - 1]);
  assert.equal(fell, -1, `the view's frame numbers never start over, as a reopened view's would: ${seqs.join(', ')}`);
  assert.ok(slotOf(later).frame_seq > slotOf(before).frame_seq, `the striped frame (view frame ${slotOf(later).frame_seq}) follows the one before the revision (view frame ${slotOf(before).frame_seq}) in the same view`);
});
