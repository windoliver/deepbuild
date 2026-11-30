import assert from 'node:assert/strict';
import test from 'node:test';
import { judgeGeneratedExpressions } from './generated.mjs';
import { shippedScripts } from './helpers.mjs';
import { judgeExpressions, judgeMissingExpressions, shown } from './judges.mjs';

test('#2298.84ee5732 AC1: in a fixture workspace a locked crate under GPL-3.0-only fails the license reading, which names the crate, its version and the expression; under MIT OR GPL-3.0-only it passes; under MIT AND GPL-3.0-only it fails', () => {
  const problems = judgeExpressions(shippedScripts);
  assert.ok(problems.length === 0, shown(problems));
});

test('#2298.84ee5732 AC1: over generated expressions, joined by OR, by AND or by a slash, with WITH and parentheses, the license reading fails a crate exactly when the allow list cannot satisfy its expression', () => {
  const problems = judgeGeneratedExpressions(shippedScripts);
  assert.ok(problems.length === 0, problems.slice(0, 8).join('\n'));
});

test('#2298.84ee5732 AC1, from the Scope: a locked crate with no license field fails the license reading, named, and so does one that names a license file in place of an expression', () => {
  const problems = judgeMissingExpressions(shippedScripts);
  assert.ok(problems.length === 0, shown(problems));
});
