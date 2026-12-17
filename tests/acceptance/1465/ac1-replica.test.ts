import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { AC, git, mergeBase, onMacOrInconclusive, removeTempRoots, tempRoot } from './helpers.ts';

afterEach(() => {
  removeTempRoots();
});

test(`${AC[1]} the replica and the quiet check open the fixture page at its commit`, () => {
  onMacOrInconclusive('opening the fixture page in deep-drive through the quiet check');
  const base = mergeBase();
  const sha = git('log', '--format=%H', '--grep=^Fixture page: ', `${base}..HEAD`).split('\n').filter(Boolean)[0] ?? '';
  expect(sha, `no commit since ${base} has a line "Fixture page: <name>"`).toBeTruthy();
  const name = /^Fixture page: (\S+)\s*$/m.exec(git('show', '-s', '--format=%B', sha))?.[1] as string;
  const tree = join(tempRoot(), 'tree');
  const out = join(tempRoot(), 'out');
  git('worktree', 'add', '--detach', tree, sha);
  try {
    const run = spawnSync(process.execPath, ['scripts/quiet-check.mjs', '--theme', 'light', '--window', '960x640', '--out', out], { cwd: tree, encoding: 'utf8', timeout: 3_600_000 });
    expect(existsSync(join(out, 'report.json')), `${run.stdout}${run.stderr}`).toBe(true);
    const report = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'));
    expect(report.pages.some((page: { page: string }) => page.page === `page/${name}`), `${run.stdout}${run.stderr}`).toBe(true);
  } finally {
    git('worktree', 'remove', '--force', tree);
  }
}, 3_700_000);
