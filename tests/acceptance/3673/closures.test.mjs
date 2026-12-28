import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, node, shown } from './helpers.mjs';

test('#3673.1821145d node scripts/canvas-closures.mjs drift exits 0', { timeout: CAP }, async () => {
  const ran = await node(['scripts/canvas-closures.mjs', 'drift']);
  assert.doesNotMatch(ran.stdout, /^FAIL /m, `canvas-closures drift found drift\n${shown(ran)}`);
  assert.match(ran.stdout, /^PASS drift\b/m, shown(ran));
  assert.equal(ran.code, 0, shown(ran));
});
