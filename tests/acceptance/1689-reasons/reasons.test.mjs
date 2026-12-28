import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const ID = '#1689.621001c5';
const HUB_FILES_THE_ISSUE_COUNTS = ['core.ts', 'server.ts', 'hookmap.ts', 'wiki-build.ts', 'doctor.ts', 'kinds.ts', 'verdict-chat.ts', 'status.ts', 'siblings.ts', 'rules.ts'].map((name) => `packages/hub/src/${name}`);

const jsonOrNothing = (path) => {
  try {
    return JSON.parse(readFileSync(new URL(path, `file://${root}`), 'utf8'));
  } catch {
    return undefined;
  }
};

const keptBranches = () => Object.entries(jsonOrNothing('tests/agent-name-branches.json') ?? {})
  .flatMap(([form, entries]) => Object.entries(entries).filter(([, count]) => count > 0).map(([key]) => ({ form, key })));

const testEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('NODE_TEST')));

const branchesInHubCode = () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1689-reasons-'));
  try {
    const out = join(dir, 'branches.json');
    const script = `const { branches } = await import(${JSON.stringify(new URL('tests/agent-name-branches.test.mjs', `file://${root}`).href)}); (await import('node:fs')).writeFileSync(${JSON.stringify(out)}, JSON.stringify(Object.entries(branches(${JSON.stringify(root)})).flatMap(([form, found]) => [...found.keys()].map((key) => ({ form, key })))));`;
    spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, env: testEnv(), encoding: 'utf8', timeout: 120_000 });
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const runLint = () => {
  return spawnSync(process.execPath, ['--test', 'tests/agent-name-branches.test.mjs'], { cwd: root, env: testEnv(), encoding: 'utf8', timeout: 120_000 });
};

test(`${ID} each branch on an agent's name in the hub's code has its reason in tests/agent-name-branch-reasons.json, and that file gives none for a branch the code doesn't hold`, () => {
  const kept = branchesInHubCode();
  const reasons = jsonOrNothing('tests/agent-name-branch-reasons.json');
  assert.equal(typeof reasons, 'object', 'tests/agent-name-branch-reasons.json holds a JSON object');
  assert.ok(reasons !== null && !Array.isArray(reasons));
  const given = Object.entries(reasons).flatMap(([form, entries]) => Object.keys(entries ?? {}).map((key) => `${form} ${key}`)).sort();
  assert.deepEqual(given, kept.map(({ form, key }) => `${form} ${key}`).sort());
  const without = kept.filter(({ form, key }) => typeof reasons[form][key] !== 'string' || reasons[form][key].trim() === '');
  assert.deepEqual(without, []);
});

test(`${ID} the lint passes on the hub and its allowlist keeps no branch in the hub's own files the issue counts`, () => {
  const lint = runLint();
  assert.equal(lint.status, 0, `the lint fails on the hub:\n${lint.stdout}${lint.stderr}`);
  const inHubFiles = keptBranches().filter(({ key }) => HUB_FILES_THE_ISSUE_COUNTS.includes(key.split(' ')[0]));
  assert.deepEqual(inHubFiles, []);
});
