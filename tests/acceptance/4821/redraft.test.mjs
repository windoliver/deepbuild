import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { redrafted } from '../../../scripts/lanes.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const FIRST_DRAFT = 'tests/acceptance/4395-redraft-ac1/latency.test.mjs';

const testFilesUnder = (folder) => readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
  const path = `${folder.replace(/\/$/, '')}/${entry.name}`;
  if (entry.isDirectory()) return ['twins', 'node_modules'].includes(entry.name) ? [] : testFilesUnder(path);
  return /\.test\.(?:mjs|js|ts)$/.test(entry.name) ? [path] : [];
});

const childEnv = () => {
  const env = { ...process.env, NO_COLOR: '1' };
  delete env.NODE_TEST_CONTEXT;
  return env;
};

const runAsTap = (folder, file) => {
  const vitest = /^import\b[^;]*?\bfrom\s+['"]vitest['"]/m.test(readFileSync(join(root, file), 'utf8'));
  const args = vitest
    ? ['node_modules/vitest/vitest.mjs', 'run', '--root', folder, '--reporter=tap', '--no-file-parallelism', '--testTimeout=1800000', '--hookTimeout=1800000', file.slice(folder.replace(/\/$/, '').length + 1)]
    : ['--test', '--test-reporter=tap', file];
  const run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 28, env: childEnv() });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
};

const outcomesOf = (tap) => tap.split('\n').map((line) => line.match(/^\s*(not ok|ok) \d+ - (.*?)(?: # (SKIP|TODO)\b\s*(.*))?$/)).filter(Boolean)
  .map(([, verdict, title, directive, note]) => ({ verdict, title, directive, note: note ?? '' }));

test('#4821.2fc1edab the blind redraft of 4395-redraft-ac1 named in redrafted runs its latency tests to PASS or INCONCLUSIVE, never FAIL', { timeout: 3_600_000 }, (t) => {
  const folder = redrafted[FIRST_DRAFT];
  assert.ok(folder && existsSync(join(root, folder)) && statSync(join(root, folder)).isDirectory(), `scripts/lanes.mjs redrafted names no redraft folder of ${FIRST_DRAFT}: ${folder}`);
  const files = testFilesUnder(folder);
  assert.ok(files.length, `${folder} holds no test file`);
  const inconclusive = [];
  for (const file of files) {
    const { status, output } = runAsTap(folder, file);
    const outcomes = outcomesOf(output);
    assert.ok(outcomes.length, `${file} ran no test (exit ${status}):\n${output}`);
    const failed = outcomes.filter(({ verdict, directive }) => verdict === 'not ok' && directive !== 'TODO');
    assert.deepEqual(failed.map(({ title }) => title), [], `${file} failed:\n${output}`);
    const skipped = outcomes.filter(({ directive }) => directive);
    const unsaid = skipped.filter(({ directive, note }) => directive !== 'SKIP' || !/^INCONCLUSIVE\b/.test(note));
    assert.deepEqual(unsaid.map(({ title, note }) => `${title}: ${note}`), [], `${file} skipped tests without reading INCONCLUSIVE:\n${output}`);
    assert.equal(status, 0, `${file} exited ${status}:\n${output}`);
    inconclusive.push(...skipped.map(({ title, note }) => `${file} ${title}: ${note}`));
  }
  if (inconclusive.length) t.skip(`INCONCLUSIVE: ${inconclusive.join('; ')}`);
});
