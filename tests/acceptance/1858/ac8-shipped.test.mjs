import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, checkCore, closedKeyIssues, shippedDocuments, shown } from './helpers.mjs';

test(`${AC.ac8} every shipped fixture and pack example with a budget, transport or seed raises nothing at budget, transport or seed in the core check`, { timeout: 3_600_000 }, () => {
  const found = shippedDocuments();
  assert.ok(found.length >= 100, `BLOCKED: the scan found ${found.length} shipped documents with a budget, transport or seed, fewer than the base holds`);
  const results = checkCore(found.map((f) => f.doc));
  const refused = found.map((f, i) => ({ where: `${f.file}${f.at === '/' ? '' : `#${f.at}`}`, issues: closedKeyIssues(results[i]) })).filter((r) => r.issues.length);
  assert.deepEqual(refused, [], `shipped documents refused at budget, transport or seed: ${shown(refused.slice(0, 10))}`);
});
