import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CHECKOUT, LONG, run } from './helpers.mjs';

const FILE = 'tests/acceptance/3066/by-reason.test.mjs';
const BASE_SHA256 = '18435a7b4864c571e769491869332a1b645438cb4071988cb95af5fab6783417';

test(`#3712.b8924e55 \`${FILE}\` passes unchanged`, LONG, () => {
  const sha = createHash('sha256').update(readFileSync(`${CHECKOUT}${FILE}`)).digest('hex');
  assert.equal(sha, BASE_SHA256, `${FILE} is not the file of base commit 4d8a9eb04`);
  const out = run(['--test', '--test-reporter=tap', FILE]);
  const passed = Number(out.stdout.match(/^# pass (\d+)$/m)?.[1] ?? 0);
  const failed = Number(out.stdout.match(/^# fail (\d+)$/m)?.[1] ?? -1);
  assert.ok(passed >= 1 && failed === 0 && out.status === 0, `${FILE} does not pass: ${passed} passed, ${failed} failed\n${out.all}`);
});
