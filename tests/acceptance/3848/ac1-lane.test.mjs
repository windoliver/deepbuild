import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lane } from './helpers.mjs';

test('AC1 #3848.2d40be3f node scripts/design-links.mjs exits 0 with the open issues read', { timeout: 900_000 }, () => {
  const r = lane();
  assert.equal(r.status, 0, r.shown);
});
