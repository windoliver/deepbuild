import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CHECKOUT, TASTE, here } from './helpers.mjs';

test('AC4 the taste call is recorded in docs/evidence/3418/taste-call.json and names the words chosen', () => {
  assert.ok(existsSync(join(CHECKOUT, TASTE)), `${TASTE} does not exist`);
  const record = JSON.parse(here(TASTE));
  assert.ok(record.call, 'the record holds no call');
  assert.ok(record.when && record.who, 'the record holds no who or when');
  const named = JSON.stringify(record);
  assert.match(named, /finished/);
  assert.match(named, /stuck/);
});
