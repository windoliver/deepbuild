import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, checkCore, envelope, refusedAt, shown } from './helpers.mjs';

test(`${AC.ac4} an unknown transport member, spna, is refused unknown_field naming transport/spna`, { timeout: 3_600_000 }, () => {
  const [result] = checkCore([envelope('closed-transport-spna', { transport: { spna: '10s' } })]);
  const { hit } = refusedAt(result, 'transport/spna', 'unknown_field');
  assert.ok(hit, `transport: {spna: "10s"} is refused unknown_field at transport/spna; the check returned ${shown(result.issues)}`);
  assert.equal(result.ok, false, 'a refused document does not check clean');
});

test(`${AC.ac4} transport reduced_motion "slw", outside hold and slow, is refused out_of_range naming transport/reduced_motion`, { timeout: 3_600_000 }, () => {
  const [result, slow] = checkCore([
    envelope('closed-transport-slw', { transport: { reduced_motion: 'slw' } }),
    envelope('closed-transport-slow', { transport: { reduced_motion: 'slow' } }),
  ]);
  assert.deepEqual(refusedAt(slow, 'transport/reduced_motion').at, [], `reduced_motion "slow" raises nothing at transport/reduced_motion: ${shown(slow.issues)}`);
  const { hit } = refusedAt(result, 'transport/reduced_motion', 'out_of_range');
  assert.ok(hit, `transport: {reduced_motion: "slw"} is refused out_of_range at transport/reduced_motion; the check returned ${shown(result.issues)}`);
  assert.equal(result.ok, false, 'a refused document does not check clean');
});
