import assert from 'node:assert/strict';
import test from 'node:test';
import { ENTRIES, LONG, run } from './helpers.mjs';

test('#3712.4c6ac094 `node scripts/alone-lint.mjs` names none of the 10 entries #3712 lists', LONG, () => {
  const out = run(['scripts/alone-lint.mjs']);
  assert.match(out.stdout, /^(?:PASS|FAIL|BLOCKED) alone\b/m, `alone-lint printed no verdict\n${out.all}`);
  const lines = out.stdout.split('\n');
  const named = ENTRIES.filter((entry) => lines.some((line) => line.includes(entry)));
  assert.deepEqual(named, [], `alone-lint names ${named.join(', ')}\n${out.all}`);
});
