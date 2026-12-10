import test from 'node:test';
import { judgeLimit } from '../../../scripts/benchmark.mjs';
import { budgetLoadCases } from './budget-load-cases.mjs';

for (const { title, check } of budgetLoadCases) test(title, () => check(judgeLimit));
