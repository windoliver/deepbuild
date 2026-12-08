import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertDeviceSaving } from './helpers.mjs';

const WIDE = { view: 33_685_504, mirror: 8_421_376 };
const MARCHES = 4_210_688 + 1_052_672;
const UNSHAFTED = 249_737_216;
const ALL_MOVED = { REFLECTION: true, NORMAL: true, SHAFTS: true };

function readingsOf({ halved = [], unrelated = 0 }) {
  const bytes = (t, b) => (halved.includes(t) ? b / 2 : b);
  const reflection = bytes('REFLECTION', WIDE.view);
  const normal = bytes('NORMAL', WIDE.view + WIDE.mirror);
  const unshafted = UNSHAFTED - unrelated;
  const none = unshafted + MARCHES + bytes('SHAFTS', WIDE.view + WIDE.mirror);
  return { all: none + reflection + normal, none, reflection: none + reflection, normal: none + normal, unshafted };
}

test('the device verdict fails a change that moves nothing, one that leaves a moved target wide on the device, and one that also shrinks an unrelated target, and passes the right one', () => {
  const base = readingsOf({});
  assert.deepEqual([base.none, base.reflection, base.normal, base.all], [297_107_456, 330_792_960, 339_214_336, 372_899_840]);
  assertDeviceSaving(base, readingsOf({ halved: ['REFLECTION', 'NORMAL', 'SHAFTS'] }), ALL_MOVED);
  assert.throws(() => assertDeviceSaving(base, readingsOf({ halved: ['REFLECTION', 'NORMAL', 'SHAFTS'] }), { REFLECTION: false, NORMAL: false, SHAFTS: false }), /moved to four 16-bit floats/);
  assert.throws(() => assertDeviceSaving(base, base, ALL_MOVED), /fewer bytes/);
  assert.throws(() => assertDeviceSaving(base, readingsOf({ halved: ['REFLECTION', 'NORMAL'] }), ALL_MOVED), /SHAFTS's device saving/);
  assert.throws(() => assertDeviceSaving(base, readingsOf({ halved: ['REFLECTION', 'NORMAL', 'SHAFTS'], unrelated: 16_842_752 }), ALL_MOVED), /without the moved targets holds the same bytes/);
  assert.throws(() => assertDeviceSaving(base, readingsOf({ halved: ['REFLECTION', 'NORMAL', 'SHAFTS'] }), { REFLECTION: true, NORMAL: true, SHAFTS: false }), /SHAFTS's device saving/);
});
