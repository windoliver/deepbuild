import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstCriterion } from './helpers.mjs';

const AC1 = 'AC1 #3299.44ab2e7a';

let readings;
const read = () => (readings ??= firstCriterion());

test(`${AC1}: writing the gitignored files a panel load writes into the panel folders of crates/deep-app leaves the next build of deep-show fresh`, () => {
  assert.deepEqual(read().failures.writing, []);
});

test(`${AC1}: deleting them leaves the next build of deep-show fresh`, () => {
  assert.deepEqual(read().failures.deleting, []);
});

test(`${AC1}: deep-show's source digest is the same with and without them`, () => {
  assert.deepEqual(read().failures.digest, []);
});
