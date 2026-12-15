import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeBase, requireMetal } from '../4819/helpers.mjs';
import { runOracleSuite, widths } from './helpers.mjs';

test('each read-out target moved to 16-bit floats keeps its pass\'s pictures: its own oracle suites pass, planted twins included', () => {
  requireMetal();
  const targets = widths(mergeBase());
  const moved = targets.filter((t) => t.moved);
  assert.ok(moved.length > 0, 'at least one of water.rs\'s REFLECTION and NORMAL, shafts.rs\'s SHAFTS and print.rs\'s LINEAR moved to four 16-bit floats; with none moved there is nothing to judge');
  const off = [];
  for (const { target, file, suites } of moved) {
    for (const [suite, name] of suites) {
      const { status, result, inconclusive, tail } = runOracleSuite(suite, name);
      const where = `${target} (${file}): tests/acceptance/${suite}/${name}.ts`;
      if (inconclusive) off.push(`${where} ended INCONCLUSIVE: ${tail}`);
      else if (status !== 0 || !result?.success) off.push(`${where} failed: ${tail}`);
      else if (!(result.numPassedTests > 0) || result.numFailedTests || result.numPendingTests || result.numTodoTests) off.push(`${where} ran ${result.numPassedTests} passing, ${result.numFailedTests} failing, ${result.numPendingTests} skipped, ${result.numTodoTests} todo`);
    }
  }
  assert.deepEqual(off, [], 'every oracle suite of every moved target passes in full on the change');
});
