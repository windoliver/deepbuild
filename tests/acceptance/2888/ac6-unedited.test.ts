import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO } from './helpers.ts';

const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: gitEnv() });
  expect(r.status, `git ${args.join(' ')}: ${r.stderr ?? ''}`).toBe(0);
  return r.stdout ?? '';
}

function editedAcceptanceTests(root: string, base: string): string[] {
  return git(root, ['diff', '--no-renames', '--name-status', base, '--', 'tests/acceptance'])
    .split('\n').filter((line) => line !== '' && !line.startsWith('A\t'))
    .map((line) => line.replace(/^\w+\t/, ''));
}

describe(`${AC[6]} no acceptance test is edited`, () => {
  it(`${AC[6]} no file under tests/acceptance that the merge base holds is changed or removed by the change`, () => {
    const base = git(REPO, ['merge-base', 'HEAD', 'origin/main']).trim();
    expect(editedAcceptanceTests(REPO, base), `files of tests/acceptance at the merge base ${base.slice(0, 9)} the change edits or removes`).toEqual([]);
  });

  it(`${AC[6]} an edited or removed acceptance test is named and an added one is not`, () => {
    const root = mkdtempSync(join(tmpdir(), 'deep-2888-git-'));
    try {
      git(root, ['init', '-q']);
      mkdirSync(join(root, 'tests', 'acceptance', '1'), { recursive: true });
      writeFileSync(join(root, 'tests', 'acceptance', '1', 'a.test.ts'), 'a\n');
      writeFileSync(join(root, 'tests', 'acceptance', '1', 'b.test.ts'), 'b\n');
      git(root, ['add', '.']);
      git(root, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'base']);
      const base = git(root, ['rev-parse', 'HEAD']).trim();
      writeFileSync(join(root, 'tests', 'acceptance', '1', 'a.test.ts'), 'a, loosened\n');
      rmSync(join(root, 'tests', 'acceptance', '1', 'b.test.ts'));
      writeFileSync(join(root, 'tests', 'acceptance', '1', 'c.test.ts'), 'c\n');
      git(root, ['add', '.']);
      expect(editedAcceptanceTests(root, base), 'the edited and the removed test, not the added one').toEqual(['tests/acceptance/1/a.test.ts', 'tests/acceptance/1/b.test.ts']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
