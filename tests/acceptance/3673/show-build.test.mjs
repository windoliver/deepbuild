import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, cargo, shown } from './helpers.mjs';

test('#3673.e88bb8a1 cargo build --locked --bin deep-show succeeds', { timeout: CAP }, async () => {
  const ran = await cargo(['build', '--locked', '--bin', 'deep-show']);
  const errors = `${ran.stdout}\n${ran.stderr}`.split('\n').filter((line) => /^error(?:\[E\d+\])?:/.test(line));
  assert.deepEqual(errors, [], `cargo build --bin deep-show failed\n${shown(ran)}`);
  assert.equal(ran.code, 0, shown(ran));
});
