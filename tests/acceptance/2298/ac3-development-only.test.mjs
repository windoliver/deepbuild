import assert from 'node:assert/strict';
import test from 'node:test';
import { shippedScripts } from './helpers.mjs';
import { judgeDevelopmentOnly, shown } from './judges.mjs';

test('#2298.890f54b1 AC3: a crate under MPL-2.0 passes by dev_allow when only a dev-dependency reaches it; reached through a normal dependency, a build dependency or only on another target it fails, naming the chain, and passes with an exception row that names its version; the row fails as stale, named, once the lock moves to another version', () => {
  const problems = judgeDevelopmentOnly(shippedScripts);
  assert.ok(problems.length === 0, shown(problems));
});
