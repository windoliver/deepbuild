import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { baseScripts, cleanEnv, git, mergeBase, removeDir, root, tryGit, unitLaneRun, unusedFolder } from './helpers.mjs';

const folder = unusedFolder(root, 90790);
const writer = (dir) => `import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from 'vitest';
test('draws its before and after pictures into docs/evidence/${folder}', () => {
  const dir = join(${JSON.stringify(dir)}, 'docs/evidence/${folder}');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'scene-before.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  writeFileSync(join(dir, 'scene-after.apng'), Buffer.from('89504e470d0a1a0a', 'hex'));
  expect(true).toBe(true);
});
`;

const dirs = [];
after(() => dirs.forEach(removeDir));

test('#4075.63ae0a07 git ignores the pictures and recordings a test writes under a new docs/evidence/<n>/ folder', () => {
  const paths = ['scene-before.png', 'scene-after.apng', 'run.mp4'].map((name) => `docs/evidence/${folder}/${name}`);
  const r = tryGit(root, ['check-ignore', '--no-index', '-v', ...paths]);
  const ignored = r.stdout.split('\n').filter(Boolean).map((line) => line.split('\t')[1]);
  assert.deepEqual(ignored, paths, `git check-ignore ignores only ${JSON.stringify(ignored)} of ${JSON.stringify(paths)}`);
});

test('#4075.63ae0a07 a unit lane run whose taste test writes its pictures under docs/evidence/<n>/ leaves the tree as it found it', () => {
  const run = unitLaneRun('blind-4075-unit-', writer('.'), 'tests/planted-4075-taste.test.ts');
  dirs.push(run.sandbox);
  const wrote = run.written(`docs/evidence/${folder}`);
  assert.deepEqual(run.before, [], 'the fixture was not clean before the run');
  assert.ok(wrote.length >= 2, `the planted taste test wrote no pictures under docs/evidence/${folder} (did the lane run it?):\n${run.output.split('\n').slice(-40).join('\n')}`);
  assert.deepEqual(run.after, [], `git status after the unit lane run:\n${run.after.join('\n')}`);
  assert.equal(run.exit, 0, `the unit lane did not pass:\n${run.output.split('\n').slice(-40).join('\n')}`);
});

test('#4075.63ae0a07 node scripts/taste.mjs lane prints the same after the change as the merge base\'s does on the merge base', () => {
  const base = mergeBase();
  const scripts = baseScripts(base, 'scripts/taste.mjs');
  dirs.push(scripts);
  const env = cleanEnv();
  const before = spawnSync(process.execPath, [join(scripts, 'scripts/taste.mjs'), 'lane', '--root', root, '--rev', base], { cwd: root, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  const now = spawnSync(process.execPath, ['scripts/taste.mjs', 'lane'], { cwd: root, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.ok(before.stdout.length > 0 || before.stderr.length > 0, `the merge base's taste lane printed nothing: exit ${before.status}`);
  assert.deepEqual({ exit: now.status, stderr: now.stderr, stdout: now.stdout }, { exit: before.status, stderr: before.stderr, stdout: before.stdout }, `taste lane at ${git(root, ['rev-parse', '--short', 'HEAD']).trim()} differs from the merge base ${base.slice(0, 10)}'s`);
});
