import assert from 'node:assert/strict';
import test from 'node:test';
import { judgeGeneratedVersions } from './generated.mjs';
import { judgeMatches, shippedStep, shown } from './judges.mjs';

test('#2298.76c82258 AC4: against a fixture snapshot the advisories step fails a lock at 1.1.0, naming the package, 1.1.0, the advisory ID and 1.2.0; passes a lock at 1.2.0 and at 1.10.0; passes with an ignore row, which it prints; fails an ignore row whose ID matches nothing in the lock as stale; and prints an advisory that says only that a package has no maintainer without failing', () => {
  const problems = judgeMatches(shippedStep());
  assert.ok(problems.length === 0, shown(problems));
});

test('#2298.76c82258 AC4: over generated versions the advisories step fails a locked crate or npm package exactly when its version is below the first fixed one, each part compared as a number', () => {
  const problems = judgeGeneratedVersions(shippedStep());
  assert.ok(problems.length === 0, problems.slice(0, 8).join('\n'));
});
