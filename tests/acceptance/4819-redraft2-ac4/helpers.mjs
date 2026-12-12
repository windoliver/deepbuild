import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { VIEW, callDeepGpu } from '../4819/helpers.mjs';
import { HALL_LOOK } from '../447/helpers.ts';
import { waterHall } from '../4819-redraft-ac3-ac4/helpers.mjs';

export const VIEW_TEXELS = VIEW[0] * VIEW[1];
export const MIRROR_TEXELS = Math.ceil(VIEW[0] / 2) * Math.ceil(VIEW[1] / 2);
export const TEXELS_MADE = { REFLECTION: VIEW_TEXELS, NORMAL: VIEW_TEXELS + MIRROR_TEXELS, SHAFTS: VIEW_TEXELS + MIRROR_TEXELS };
export const DEVICE_SLACK = 1 << 20;

const READINGS = {
  all: { shafted: true, reads: ['reflection', 'normal', 'shafts'] },
  none: { shafted: true, reads: ['shafts'] },
  reflection: { shafted: true, reads: ['shafts', 'reflection'] },
  normal: { shafted: true, reads: ['shafts', 'normal'] },
  unshafted: { shafted: false, reads: [] },
};

function waterHallWithoutShafts(dir) {
  const doc = JSON.parse(readFileSync(waterHall(dir), 'utf8'));
  assert.ok(doc.items.sky.params.shafts, 'the water hall\'s sky draws shafts');
  delete doc.items.sky.params.shafts;
  const path = join(dir, 'hall-water-unshafted.json');
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

function frameDeviceBytes(bin, doc, reads) {
  const [reply] = callDeepGpu(bin, [{
    call: 'view3d', doc, look: HALL_LOOK, size: VIEW, frames: 1, fps: 30, capture: [0], timings: true,
    surface: { internal_scale: 1 }, targets: reads,
  }]);
  assert.equal(reply.code, undefined, `view3d draws the water hall: ${JSON.stringify(reply).slice(0, 1500)}`);
  const frame = (reply.frames ?? []).at(-1);
  for (const read of reads) assert.ok(frame?.[read], `the frame reads back its ${read} target, so the target was made: ${JSON.stringify(frame).slice(0, 1500)}`);
  assert.equal(typeof frame?.gpu_bytes, 'number', `the frame reads the device's bytes, never a missing read as 0: ${JSON.stringify(frame).slice(0, 1500)}`);
  return frame.gpu_bytes;
}

export function readDevice(bin, dir) {
  const docs = { true: waterHall(dir), false: waterHallWithoutShafts(dir) };
  return Object.fromEntries(Object.entries(READINGS).map(([name, { shafted, reads }]) => [name, frameDeviceBytes(bin, docs[shafted], reads)]));
}

export function deviceSaving(base, change, moved) {
  const padding = (base.reflection - base.none) / (VIEW_TEXELS * 16);
  const expected = Object.fromEntries(Object.entries(TEXELS_MADE).map(([t, texels]) => [t, moved[t] ? Math.round(texels * 8 * padding) : 0]));
  return {
    padding,
    expected,
    measured: {
      REFLECTION: (base.reflection - base.none) - (change.reflection - change.none),
      NORMAL: (base.normal - base.none) - (change.normal - change.none),
      SHAFTS: (base.none - base.unshafted) - (change.none - change.unshafted),
    },
    unrelated: base.unshafted - change.unshafted,
    saved: base.all - change.all,
    expectedSaved: Object.values(expected).reduce((a, b) => a + b, 0),
  };
}

export function assertDeviceSaving(base, change, moved) {
  const s = deviceSaving(base, change, moved);
  const shown = JSON.stringify({ base, change, moved, ...s });
  assert.ok(Object.values(moved).some(Boolean), `at least one of REFLECTION, NORMAL and SHAFTS moved to four 16-bit floats: ${shown}`);
  assert.ok(s.padding >= 1 && s.padding < 1.1, `the merge base's reflection target takes its texels' bytes on the device, under 10% more: ${shown}`);
  assert.ok(change.all < base.all, `the device holds fewer bytes on the change: ${shown}`);
  for (const t of Object.keys(TEXELS_MADE)) {
    assert.ok(Math.abs(s.measured[t] - s.expected[t]) <= DEVICE_SLACK, `${t}'s device saving ${s.measured[t]} B is its moved width, ${s.expected[t]} B, within ${DEVICE_SLACK} B: ${shown}`);
  }
  assert.ok(Math.abs(s.unrelated) <= DEVICE_SLACK, `the frame without the moved targets holds the same bytes on both builds, within ${DEVICE_SLACK} B: ${shown}`);
  assert.ok(Math.abs(s.saved - s.expectedSaved) <= DEVICE_SLACK, `the saving ${s.saved} B with every moved target made is the widths that moved, ${s.expectedSaved} B, within ${DEVICE_SLACK} B: ${shown}`);
  return s;
}
