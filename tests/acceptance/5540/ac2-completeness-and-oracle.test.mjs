import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { addedProblems, problemsOf, review, ROOT, SUITE, tree, withFile, withoutFile } from './review.mjs';

const COMPLETENESS = 'AC3 completeness: every computed loader matches its independently reviewed input and boundary';
const ORACLE = 'oracle: reviewed loaders reject unreviewed, mutated, escaping and core-hidden paths';
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function runNamedTests(file, titles) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const args = ['--test', '--test-reporter=tap', ...titles.map((title) => `--test-name-pattern=^${escape(title)}$`), file];
  const result = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', env, maxBuffer: 1 << 26, timeout: 600_000 });
  const lines = result.stdout.split('\n').filter((line) => !/# SKIP/.test(line));
  const passed = titles.filter((title) => lines.some((line) => new RegExp(`^\\s*ok \\d+ - ${escape(title)}$`).test(line)));
  return { passed, output: `${result.stdout}\n${result.stderr}` };
}

test('#5540.82ac9ad8 the unchanged #1687 AC3 completeness test and its planted loader oracle both pass', () => {
  const { passed, output } = runNamedTests(`${SUITE}/ac3.test.mjs`, [COMPLETENESS, ORACLE]);
  assert.deepEqual(passed, [COMPLETENESS, ORACLE], `the #1687 AC3 completeness test and loader oracle must both pass:\n${output}`);
});

test('#5540.82ac9ad8 against the recorded review the current tree passes, while each frozen input changed or removed and an unreviewed loader added are rejected', () => {
  const clean = tree();
  assert.deepEqual(problemsOf(clean), [], 'BLOCKED: the recorded review does not match the current tree');
  const missed = [];
  for (const file of Object.keys(review.current.inputs)) {
    const expected = `reviewed input/guard changed: ${file}`;
    const changed = withFile(clean, file, `${clean.texts.get(file)}\nexport const unreviewedInput = 1;\n`);
    if (!addedProblems(clean, changed).includes(expected)) missed.push(`changed ${file}`);
    if (!addedProblems(clean, withoutFile(clean, file)).includes(expected)) missed.push(`removed ${file}`);
  }
  const loader = withFile(clean, 'packages/hub/src/planted-loader.ts', 'export const load = (name: string): Promise<unknown> => import(name);\n');
  if (!addedProblems(clean, loader).includes('new, removed or changed/unreviewed computed loader')) missed.push('unreviewed loader');
  assert.deepEqual(missed, [], 'each unreviewed input or loader must be rejected by the recorded review');
});
