import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgeBudget } from './ac7.mjs';

async function holds(id) {
  const { status, reading } = await judgeBudget(id);
  console.log(reading);
  assert.equal(status, 'PASS', `${status}: ${reading}`);
}

test('#2660.b417fd59 canvas-patch-settled in benchmarks/budgets.json retires no more instructions than on the merge base', () => holds('canvas-patch-settled'));
test('#2660.b417fd59 canvas-patch-dirty in benchmarks/budgets.json retires no more instructions than on the merge base', () => holds('canvas-patch-dirty'));
test('#2660.b417fd59 terminal-60hz in benchmarks/budgets.json retires no more instructions than on the merge base', () => holds('terminal-60hz'));
