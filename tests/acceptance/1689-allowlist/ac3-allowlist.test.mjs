import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const LIST = 'tests/agent-name-branches.json';
const FORMS = ['comparison', 'set', 'sql', 'registry'];
const MUST_KEEP = [
  "packages/hub/src/core.ts agent === 'claude'",
  "packages/hub/src/paseo-reading.ts coverage('paseo'",
  "packages/hub/src/paseo-reading.ts coveredBy('paseo'",
];

const withoutTestContext = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => name !== 'NODE_TEST_CONTEXT'));
const assertLintPassesOverHub = () => {
  const lint = spawnSync(process.execPath, ['--test', 'tests/agent-name-branches.test.mjs'], { cwd: root, encoding: 'utf8', env: withoutTestContext() });
  assert.equal(lint.status, 0, `the lint failed:\n${lint.stdout}${lint.stderr}`);
};
const readList = () => JSON.parse(readFileSync(join(root, LIST), 'utf8'));
const listedEntries = (list) => FORMS.flatMap((form) => Object.keys(list[form] ?? {})).sort();

test(`#1689.4556b56f AC3: every entry agent-name-branches.json lists carries a non-empty reason in that file, and every reason there names an entry still listed`, () => {
  assertLintPassesOverHub();
  const list = readList();
  const entries = listedEntries(list);
  const reasons = list.reasons;
  assert.equal(typeof reasons, 'object', `${LIST} holds no "reasons" object`);
  assert.ok(reasons !== null && !Array.isArray(reasons), `${LIST}'s "reasons" is not an object keyed by entry`);
  const unreasoned = entries.filter((key) => typeof reasons[key] !== 'string' || reasons[key].trim() === '');
  assert.deepEqual(unreasoned, [], 'entries with no reason');
  const orphans = Object.keys(reasons).filter((key) => !entries.includes(key)).sort();
  assert.deepEqual(orphans, [], 'reasons for entries no longer listed');
});

test(`#1689.4556b56f AC3: the allowlist ends at the must-keep branches named by tests/acceptance/1689-core/README.md (Must-keep branches) and tests/acceptance/1689-paseo-rest-2/README.md (Must keep), and the lint still finds each in the hub's code`, () => {
  const list = readList();
  assert.deepEqual(listedEntries(list), [...MUST_KEEP].sort());
  for (const key of MUST_KEEP) {
    const [file, ...expression] = key.split(' ');
    assert.ok(readFileSync(join(root, file), 'utf8').includes(expression.join(' ')), `${file} no longer holds ${expression.join(' ')}`);
  }
  assertLintPassesOverHub();
});
