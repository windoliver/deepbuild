import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BYTES_SAVED_BY_ONE_MOVE, DEVICE_SLACK, REPO, VIEW, buildDeepGpu, callDeepGpu, dropCheckout, look, mergeBase, mergeBaseCheckout,
  movedTargets, requireReferenceMac, showpieceDoc,
} from './helpers.mjs';

function deviceBytesWithEveryPassOn(bin, dir) {
  const doc = showpieceDoc(dir);
  const [reply] = callDeepGpu(bin, [{
    call: 'live', look: look(), frames: 30, report: ['memory'],
    sessions: [{ session: 's1', writer: 'agent:alpha', doc, size: VIEW }],
  }]);
  const last = reply.frames?.at(-1);
  assert.equal(typeof last?.device_bytes, 'number', `the last frame reads the device's bytes, never a missing read as 0: ${JSON.stringify(last).slice(0, 1500)}`);
  return last.device_bytes;
}

test('with every shipped pass on at 1,920 x 1,080 the device holds fewer bytes than on the merge base, by the widths that moved', () => {
  requireReferenceMac();
  const base = mergeBase();
  const moved = movedTargets(base);
  assert.ok(moved.length > 0, 'at least one target moved from four 32-bit floats; with none moved there is no saving to count');
  const work = mkdtempSync(join(tmpdir(), 'deep-4819-device-'));
  const checkout = mergeBaseCheckout(base);
  try {
    const now = deviceBytesWithEveryPassOn(buildDeepGpu(REPO, join(work, 'target-change')), work);
    const before = deviceBytesWithEveryPassOn(buildDeepGpu(checkout, join(work, 'target-base')), work);
    const expected = moved.length * BYTES_SAVED_BY_ONE_MOVE;
    console.log(JSON.stringify({ view: VIEW, moved, device_bytes: { merge_base: before, change: now }, saved: before - now, expected }));
    assert.ok(now < before, `the device holds fewer bytes: ${now} on the change, ${before} on the merge base`);
    assert.ok(Math.abs(before - now - expected) <= DEVICE_SLACK, `the saving ${before - now} B is the moved widths, ${moved.length} x ${BYTES_SAVED_BY_ONE_MOVE} B = ${expected} B, within ${DEVICE_SLACK} B`);
  } finally {
    dropCheckout(checkout);
    rmSync(work, { recursive: true, force: true });
  }
});
