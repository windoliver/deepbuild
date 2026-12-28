import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './idle-hub.mjs';

const tasks = readdirSync(join(ROOT, 'benchmarks/tasks')).filter((name) => name.endsWith('.json')).map((name) => JSON.parse(readFileSync(join(ROOT, 'benchmarks/tasks', name), 'utf8')));
const words = (task) => `${task.id} ${(task.command ?? []).join(' ')}`;
const limitsOf = (task) => Object.entries(task.limits ?? {});

const TARGETS = {
  'AC1 idle wakeups, CPU and instructions of the hub and its children': (task) => /hub/.test(words(task)) && /idle/.test(words(task))
    && limitsOf(task).some(([key, value]) => /wakeup/i.test(key) && value === 5)
    && limitsOf(task).some(([key, value]) => /cpu/i.test(key) && value === 1)
    && limitsOf(task).some(([key, value]) => /instruction/i.test(key) && value === 2_000_000),
  "AC4 the hub's process starts with one sandboxed package idle": (task) => /hub/.test(words(task)) && /sandbox/i.test(words(task))
    && limitsOf(task).some(([key]) => /start|spawn/i.test(key)),
  'AC5 the sandbox-report stream under 1 M instructions a second': (task) => /stream|log|report/i.test(words(task)) && /sandbox|report|log/i.test(words(task))
    && limitsOf(task).some(([key, value]) => /instruction/i.test(key) && value <= 1_000_000),
  'AC7 under 0.1% of a core for the hub and its children, 0.5% for its own process': (task) => /hub/.test(words(task)) && /idle/.test(words(task))
    && limitsOf(task).some(([key, value]) => /percent|core|cpu/i.test(key) && value === 0.1)
    && limitsOf(task).some(([key, value]) => /percent|core|cpu/i.test(key) && value === 0.5),
};

const missingTargets = (list) => Object.entries(TARGETS).filter(([, holds]) => !list.some(holds)).map(([name]) => name);

test('hub-idle or a task beside it in benchmarks/tasks holds each counted criterion of #2676 at its issue value', () => {
  assert.deepEqual(missingTargets(tasks), []);
});

test('a planted task list whose limits are ten times the issue values fails naming each criterion', () => {
  const loosened = tasks.map((task) => ({ ...task, limits: Object.fromEntries(limitsOf(task).map(([key, value]) => [key, value * 10])) }));
  assert.deepEqual(missingTargets(loosened).map((name) => name.split(' ')[0]).filter((name) => name !== 'AC4'), ['AC1', 'AC5', 'AC7']);
});
