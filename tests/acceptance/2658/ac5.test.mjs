import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { measureOnce } from '../../../scripts/benchmark.mjs';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { edits, mergeBase, runSuite } from '../2660/ac7.mjs';

const AC5 = 'AC5 #2658.cc340abe';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const ROUNDS = 3;
const RISE = 0.02;
const RUN_MS = 45 * 60_000;

const median = (counts) => [...counts].sort((a, b) => a - b)[Math.floor(counts.length / 2)];

function baseReadings(id) {
  const base = JSON.parse(readFileSync(join(REPO, 'tests/acceptance/2658/base.json'), 'utf8'));
  return base.ac5?.instructions?.[id] ?? null;
}

function passesUnchanged(folder) {
  const changed = edits(folder, mergeBase());
  assert.deepEqual(changed, [], `${AC5}: FAIL: ${folder} is not unchanged from the merge base: ${changed.join('; ')}`);
  const run = runSuite(folder);
  assert.deepEqual(run.ran, run.expected, `${AC5}: BLOCKED: ${folder}'s run reported other files than its own`);
  assert.deepEqual(run.failed, [], `${AC5}: FAIL: ${folder} does not pass unchanged:\n  ${run.failed.join('\n  ')}`);
  assert.deepEqual(run.blocked, [], `${AC5}: BLOCKED: ${folder}'s tests that could not run:\n  ${run.blocked.join('\n  ')}`);
  assert.deepEqual(run.inconclusive, [], `${AC5}: INCONCLUSIVE: ${folder}'s tests this machine can't judge:\n  ${run.inconclusive.join('\n  ')}`);
  assert.ok(run.passed > 0, `${AC5}: INCONCLUSIVE: no test of ${folder} ran`);
}

function instructionsOf(id) {
  const task = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))).tasks.find((t) => t.id === id);
  assert.ok(task, `${AC5}: FAIL: benchmarks/budgets.json has no task ${id}`);
  return Array.from({ length: ROUNDS }, (_, round) => {
    const run = measureOnce(task.command, REPO, false, RUN_MS);
    assert.equal(run.status, 0, `${AC5}: BLOCKED: ${id}'s round ${round + 1} exited ${run.status}: ${String(run.output).slice(-1500)}`);
    assert.ok(Number.isSafeInteger(run.instructions) && run.instructions > 0, `${AC5}: INCONCLUSIVE: ${id}'s round ${round + 1} counted no instructions retired on this host`);
    return run.instructions;
  });
}

function retiresNoMore(id) {
  const now = instructionsOf(id);
  const then = baseReadings(id);
  console.log(`${id}: instructions retired on this checkout ${JSON.stringify(now)}, on the merge base ${JSON.stringify(then)}`);
  assert.ok(Array.isArray(then) && then.length, `${AC5}: BLOCKED: base.json holds no merge-base reading of ${id}; this checkout read ${JSON.stringify(now)}`);
  const limit = median(then) * (1 + RISE);
  assert.ok(median(now) <= limit, `${AC5}: ${id} retired a median ${median(now)} instructions over ${ROUNDS} rounds, ${((median(now) / median(then) - 1) * 100).toFixed(2)}% above the merge base's ${median(then)}; ${RISE * 100}% is the margin`);
}

test(`${AC5} tests/acceptance/393/ passes unchanged`, () => passesUnchanged('tests/acceptance/393'));
test(`${AC5} tests/acceptance/806/ passes unchanged`, () => passesUnchanged('tests/acceptance/806'));
test(`${AC5} canvas-scene-read in benchmarks/budgets.json retires no more instructions than on the merge base`, () => retiresNoMore('canvas-scene-read'));
test(`${AC5} canvas-patch-settled in benchmarks/budgets.json retires no more instructions than on the merge base`, () => retiresNoMore('canvas-patch-settled'));
