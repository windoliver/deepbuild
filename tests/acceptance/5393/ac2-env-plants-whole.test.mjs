import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLANT, ROWS, harness, report, said } from './whole-list.mjs';

const ID = '#5393.9c691ed6';

test(`${ID} a deep-app built with env-plants takes the whole list on every patch when DEEP_HUB_PLANT is set`, () => {
  const r = report(harness(['--features', 'env-plants']));
  const patched = r.events.filter((e) => e.rebuilt < ROWS);
  assert.deepEqual(
    said(patched),
    [],
    `FAIL: with env-plants and DEEP_HUB_PLANT=${PLANT}, ${patched.length} of ${r.events.length} hub events patched the list instead of taking all ${ROWS} rows whole`,
  );
});
