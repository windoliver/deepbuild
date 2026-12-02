import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, checkCore, closedKeyIssues, envelope, refusedAt, shown } from './helpers.mjs';

test(`${AC.ac1} budget class "figur" is refused out_of_range naming budget/class, where class "figure" checks clean`, { timeout: 3_600_000 }, () => {
  const [typo, known] = checkCore([
    envelope('closed-budget-typo', { budget: { class: 'figur' } }),
    envelope('closed-budget-known', { budget: { class: 'figure' } }),
  ]);
  assert.deepEqual(closedKeyIssues(known), [], `the same document with class "figure" raises nothing at budget: ${shown(known.issues)}`);
  const { hit } = refusedAt(typo, 'budget/class', 'out_of_range');
  assert.ok(hit, `budget: {class: "figur"} is refused out_of_range at budget/class; the check returned ${shown(typo.issues)}`);
  assert.equal(typo.ok, false, 'a refused document does not check clean');
});
