import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, node, shown } from './helpers.mjs';

test('#3673.ef5cacb5 node scripts/contract-diff.mjs check exits 0 with a PASS contracts line', { timeout: CAP }, async () => {
  const ran = await node(['scripts/contract-diff.mjs', 'check']);
  assert.match(ran.stdout, /^PASS contracts\b/m, `contract-diff check printed no PASS contracts line\n${shown(ran)}`);
  assert.doesNotMatch(ran.stdout, /^(?:FAIL|BLOCKED|INVALID) contracts\b/m, shown(ran));
  assert.equal(ran.code, 0, shown(ran));
});
