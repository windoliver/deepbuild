import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHECKOUT, comparisonCount } from './helpers.mjs';

const ID = '#1891.ff2a39a0';
const CEILING = 98;

test(`${ID} AC3: the hub's comparisons against an agent's name number at most ${CEILING}`, () => {
  const count = comparisonCount(CHECKOUT);
  assert.ok(count <= CEILING, `packages/hub/src holds ${count} comparisons against an agent's name, as tests/agent-name-branches.test.mjs counts them at the base; the criterion is at most ${CEILING}`);
});
