import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, node, shown } from './helpers.mjs';

test('#3673.3d03bd4b node scripts/vendor-rebase.mjs check exits 0 on the checkout', { timeout: CAP }, async () => {
  const ran = await node(['scripts/vendor-rebase.mjs', 'check']);
  const refused = ran.stdout.split('\n').filter((line) => /^(?:FAIL|BLOCKED|INVALID|INCONCLUSIVE) /.test(line));
  assert.deepEqual(refused, [], `vendor-rebase check refused the carried patches\n${shown(ran)}`);
  assert.equal(ran.code, 0, shown(ran));
});
