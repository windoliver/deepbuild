import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BYTES_SAVED_BY_ONE_MOVE, DEVICE_SLACK, REPO, VIEW, buildDeepGpu, dropCheckout, mergeBase, mergeBaseCheckout, requireReferenceMac,
} from '../4819/helpers.mjs';
import { sceneDeviceBytes, widths } from './helpers.mjs';

test('with the water\'s reflection and normal and the light shafts made at 1,920 x 1,080, the device holds fewer bytes than on the merge base by the widths that moved', () => {
  requireReferenceMac();
  const base = mergeBase();
  const scene = widths(base).filter((t) => t.scene);
  const moved = scene.filter((t) => t.moved);
  assert.ok(moved.length > 0, 'at least one of water.rs\'s REFLECTION and NORMAL and shafts.rs\'s SHAFTS moved to four 16-bit floats; with none moved there is no saving to count');
  const reads = scene.map((t) => t.read);
  const work = mkdtempSync(join(tmpdir(), 'deep-4819-device-'));
  const checkout = mergeBaseCheckout(base);
  try {
    const now = sceneDeviceBytes(buildDeepGpu(REPO, join(work, 'target-change')), work, reads);
    const before = sceneDeviceBytes(buildDeepGpu(checkout, join(work, 'target-base')), work, reads);
    const expected = moved.length * BYTES_SAVED_BY_ONE_MOVE;
    console.log(JSON.stringify({ view: VIEW, reads, moved: moved.map((t) => `${t.file}:${t.target}`), gpu_bytes: { merge_base: before, change: now }, saved: before - now, expected }));
    assert.ok(now < before, `the device holds fewer bytes: ${now} on the change, ${before} on the merge base`);
    assert.ok(Math.abs(before - now - expected) <= DEVICE_SLACK, `the saving ${before - now} B is the moved widths, ${moved.length} x ${BYTES_SAVED_BY_ONE_MOVE} B = ${expected} B, within ${DEVICE_SLACK} B`);
  } finally {
    dropCheckout(checkout);
    rmSync(work, { recursive: true, force: true });
  }
});
