import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, VIEW, buildDeepGpu, dropCheckout, mergeBase, mergeBaseCheckout, requireReferenceMac } from '../4819/helpers.mjs';
import { widths } from '../4819-redraft-ac3-ac4/helpers.mjs';
import { assertDeviceSaving, readDevice } from './helpers.mjs';

test('with the water\'s reflection and normal and the light shafts made at 1,920 x 1,080, the device holds fewer bytes than on the merge base by the widths that moved, each target counted on the device', () => {
  requireReferenceMac();
  const base = mergeBase();
  const moved = Object.fromEntries(widths(base).filter((t) => t.scene).map((t) => [t.target, t.moved]));
  const work = mkdtempSync(join(tmpdir(), 'deep-4819-device-'));
  const checkout = mergeBaseCheckout(base);
  try {
    const change = readDevice(buildDeepGpu(REPO, join(work, 'target-change')), work);
    const before = readDevice(buildDeepGpu(checkout, join(work, 'target-base')), work);
    try {
      assertDeviceSaving(before, change, moved);
    } finally {
      console.log(JSON.stringify({ view: VIEW, moved, gpu_bytes: { merge_base: before, change } }));
    }
  } finally {
    dropCheckout(checkout);
    rmSync(work, { recursive: true, force: true });
  }
});
