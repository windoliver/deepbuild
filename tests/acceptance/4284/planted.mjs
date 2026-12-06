import assert from 'node:assert/strict';
import { wellFormed } from './example.mjs';
import { stateOf } from './spike.mjs';

export function caught(check, plant, pattern, state = 'FAIL') {
  const clean = wellFormed();
  assert.deepEqual(check(clean.record, clean.report), [], 'the well-formed example spike reads clean');
  const planted = wellFormed();
  plant(planted);
  const problems = check(planted.record, planted.report);
  assert.ok(problems.some((p) => pattern.test(p) && stateOf(p) === state), `expected a ${state} matching ${pattern}, got:\n${problems.join('\n') || '(none)'}`);
}
