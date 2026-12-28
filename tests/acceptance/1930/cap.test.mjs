import assert from 'node:assert/strict';
import test from 'node:test';
import { rustTest, targetOf } from './lib.mjs';

const TARGET = targetOf('recipes');

const assertRustTestPasses = (name) => {
  const { result, failure } = rustTest(TARGET, name);
  assert.equal(result, 'ok', failure);
};

test('#1930.02669818 four recipes passed as values, each repeating 1,024 times, are refused over_budget naming the instance, a step and the cap, in a child under 64 MB in under 1 s', () => {
  assertRustTestPasses('ac5_four_recipe_values_each_repeating_1024_are_refused_over_budget_in_a_child_under_64_mb_in_under_1_s');
});
