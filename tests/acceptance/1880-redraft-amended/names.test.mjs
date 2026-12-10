import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const readList = (url) => JSON.parse(readFileSync(url, 'utf8'));
const entriesOf = (list) => Object.entries(list).flatMap(([form, entries]) => Object.entries(entries).map(([key, count]) => [`${form} ${key}`, count]));

test('#1880.fe1487a3 tests/agent-name-branches.test.mjs passes at the change', () => {
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=spec', 'tests/agent-name-branches.test.mjs'], { cwd: root, env, encoding: 'utf8' });
  const output = `${run.stdout}\n${run.stderr}`;
  assert.match(run.stdout, /^ℹ pass [1-9]/m, output);
  assert.match(run.stdout, /^ℹ fail 0$/m, output);
  assert.equal(run.status, 0, output);
});

test('#1880.fe1487a3 tests/agent-name-branches.json gains no entry and no count over the base list', () => {
  const base = new Map(entriesOf(readList(new URL('./base-agent-name-branches.json', import.meta.url))));
  const grown = entriesOf(readList(new URL('../../agent-name-branches.json', import.meta.url)))
    .filter(([entry, count]) => !base.has(entry) || count > base.get(entry))
    .map(([entry, count]) => `${entry}: ${count}, base ${base.get(entry) ?? 'none'}`);
  assert.deepEqual(grown, []);
});
