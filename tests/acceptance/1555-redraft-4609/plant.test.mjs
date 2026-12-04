import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetLoadCases } from './budget-load-cases.mjs';
import { judgeReadingTheLoad } from './plants/judge-reading-the-load.mjs';

for (const { title, check } of budgetLoadCases) {
  test(`planted judge reading the load in place of idle fails: ${title}`, () => {
    assert.throws(() => check(judgeReadingTheLoad), assert.AssertionError);
  });
}
