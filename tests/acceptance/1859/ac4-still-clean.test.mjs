import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { AC, HERE, builtFixtures, check, clean, hasVector, shown, trackedDocuments } from './helpers.mjs';

// The documents that checked clean on the merge base in this build, and the vector fixtures it found (README.md, AC4).
const base = JSON.parse(readFileSync(join(HERE, 'base-clean.json'), 'utf8'));

test(`${AC.ac4} every vector fixture and shipped document that checked clean on the merge base still checks clean`, { timeout: 3_600_000 }, () => {
  assert.ok(base.clean.length >= 60, `BLOCKED: only ${base.clean.length} documents checked clean on the merge base`);
  const docs = trackedDocuments();
  const results = check(docs.map((d) => d.doc));
  const now = new Map(docs.map((d, i) => [d.key, { vector: hasVector(d.doc), result: results[i] }]));
  for (const f of builtFixtures()) now.set(f.key, { vector: f.vector, result: f.result });
  const lostVector = base.vector.filter((k) => !now.get(k)?.vector);
  assert.deepEqual(lostVector, [], `BLOCKED: the scan no longer finds these vector fixtures: ${shown(lostVector)}`);
  const missing = base.clean.filter((k) => !now.has(k));
  assert.deepEqual(missing, [], `documents that checked clean on the merge base are gone: ${shown(missing)}`);
  const refused = base.clean.filter((k) => !clean(now.get(k).result)).map((k) => ({ doc: k, issues: now.get(k).result.issues.map((i) => [i.code, i.severity, i.path]) }));
  assert.deepEqual(refused, [], `documents that checked clean on the merge base no longer do: ${shown(refused.slice(0, 10))}`);
});
