import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, ENGINE_CHECK, REPO, baseFilesIn, baseText, changedSinceBase, recordsOf, sourceReferencesIn } from './cases.mjs';

const SUITES = [...new Set([...CASES, ENGINE_CHECK].map((path) => path.split('/').slice(0, 3).join('/')))];
const isKeptRecord = (path) => path.split('/').includes('vendor') || /^(?:NOTICE|LICENSE|COPYING|README)|BASE-FAILURE|-RUN\.txt$/i.test(path.split('/').pop()) || CASES.includes(path);

test('#5544.8795c9fb the base\'s vendored files, notices, credits and failure records stay, and each case\'s records keep its pinned upstream references', () => {
  const kept = baseFilesIn(SUITES).filter(isKeptRecord);
  const references = CASES.flatMap((original) => {
    const records = recordsOf(original).filter((path) => existsSync(join(REPO, path))).map((path) => readFileSync(join(REPO, path), 'utf8')).join('\n');
    return sourceReferencesIn(baseText(original)).filter((reference) => !records.includes(reference)).map((reference) => `${original}: ${reference} is in none of its records (${recordsOf(original).join(', ')})`);
  });
  assert.deepEqual({ changed: changedSinceBase(kept), references }, { changed: [], references: [] });
});
