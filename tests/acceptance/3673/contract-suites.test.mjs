import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CAP, REPO, knownFailures, listed, shown, vitest } from './helpers.mjs';

test('#3673.daef0d15 packages/contracts/test/contracts.test.ts and the tests/acceptance/313 suite pass, so no pinned digest changed', { timeout: CAP }, async () => {
  const suite = readdirSync(join(REPO, 'tests/acceptance/313')).filter((name) => /\.test\.ts$/.test(name)).map((name) => `tests/acceptance/313/${name}`);
  assert.ok(suite.length > 0, 'tests/acceptance/313 holds no test file');
  const ran = await vitest(['packages/contracts/test/contracts.test.ts', ...suite]);
  const files = new Set(ran.tests.map((t) => t.file));
  for (const file of ['packages/contracts/test/contracts.test.ts', ...suite]) assert.ok(files.has(file), `${file} reported no test\n${shown(ran)}`);
  const retired = new Set((knownFailures().skips ?? []).map((s) => s.id));
  const failing = ran.tests.filter((t) => t.status === 'failed' && !retired.has(`${t.file} › ${t.name}`));
  assert.equal(failing.length, 0, `failing:\n${listed(failing)}\n${shown(ran)}`);
  assert.ok(ran.tests.some((t) => t.status === 'passed'), `no test passed\n${shown(ran)}`);
});
