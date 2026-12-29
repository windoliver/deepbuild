// #2700 criterion 4 (#2700.40308efd): "`canvas-patch-settled` and `canvas-patch-dirty` in `benchmarks/budgets.json`
// retire no more instructions than on the merge base"
//   DEEP_2700_BASE=<built merge base> node --test tests/acceptance/2700/budgets.long.test.mjs     # by hand: hours, macOS
// Budgets: each task's command, as each checkout's budgets.json names it, runs in that checkout the way the perf lane
// runs a budget (scripts/benchmark.mjs `measure` and `judgeInstructions`, the judge's own code, not the code under
// test): one warm-up round, then 20 rounds alternating which side goes first, instructions retired counted for the
// command and every child it waits for, the pairs judged by the design's two seeded sign-flip tests. Only PASS
// passes: a rise above 2% at p under 0.01 FAILs, and a missing counter, an uncounted child or pairs that can't tell
// are INCONCLUSIVE.
// Both checkouts need `npm ci` and room for the release deep-show the two tasks build; the tasks draw through Metal.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { AC, CHANGE, machine } from './lib.mjs';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const BASE = process.env.DEEP_2700_BASE ? resolve(process.env.DEEP_2700_BASE) : null;

/** Why the change and the merge base can't be compared, or null. */
function sidesProblem() {
  if (!BASE) return 'BLOCKED: set DEEP_2700_BASE to a checkout of the merge base (git merge-base HEAD origin/main; 83b82f94a when this suite was written), with npm ci run in it';
  for (const checkout of [BASE, CHANGE]) {
    const missing = ['benchmarks/budgets.json', 'benchmarks/canvas.mjs', 'scripts/benchmark.mjs', 'node_modules/vitest/vitest.mjs'].filter((file) => !existsSync(join(checkout, file)));
    if (missing.length) return `BLOCKED: the checkout at ${checkout === BASE ? 'DEEP_2700_BASE' : 'the change'} lacks ${missing.join(', ')}; run npm ci there`;
  }
  return null;
}

async function task(id) {
  const blocked = sidesProblem();
  if (blocked) assert.fail(blocked);
  const named = (checkout) => JSON.parse(budgetsText(join(checkout, 'benchmarks/budgets.json'))).tasks.find((entry) => entry.id === id);
  const now = named(CHANGE), then = named(BASE);
  assert.ok(now, `benchmarks/budgets.json has no task ${id}`);
  if (!then) assert.fail(`BLOCKED: the merge base's benchmarks/budgets.json has no task ${id}`);
  assert.deepEqual(now.command, then.command, `${id}'s command is not the merge base's`);
  const { measure, judgeInstructions } = await import(pathToFileURL(join(CHANGE, 'scripts/benchmark.mjs')).href);
  let current, base;
  try {
    [current, base] = measure(now.command, CHANGE, { command: then.command, cwd: BASE });
  } catch (error) {
    assert.fail(`BLOCKED: ${id} could not be measured on both sides: ${String(error.message).slice(0, 1500)}`);
  }
  const verdict = judgeInstructions(current.instructions.map((count, round) => ({ current: count, base: base.instructions[round] })), [...new Set([...current.uncounted, ...base.uncounted])]);
  console.log(`${AC.budgets} ${id}: ${verdict.status}${verdict.reason ? `: ${verdict.reason}` : ''} (${machine()})`);
  assert.equal(verdict.status, 'PASS', `${verdict.status}: ${id}: ${verdict.reason ?? ''}\n${JSON.stringify({ change: verdict.change, seed: verdict.seed, pAbove: verdict.pAbove, pBelow: verdict.pBelow, pairs: verdict.pairs })}`);
}

test(`${AC.budgets} canvas-patch-settled retires no more instructions than on the merge base`, { timeout: 6 * 3_600_000 }, () => task('canvas-patch-settled'));
test(`${AC.budgets} canvas-patch-dirty retires no more instructions than on the merge base`, { timeout: 6 * 3_600_000 }, () => task('canvas-patch-dirty'));
