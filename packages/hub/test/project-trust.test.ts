import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { projectTrusted } from '../src/project-trust.js';

const home = realpathSync(mkdtempSync(join(tmpdir(), 'project-trust-')));
const at = (...names: string[]): string => join(home, ...names);
const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' });
const trusted = (folder: string): Promise<boolean> => projectTrusted(folder, { root: at('.deepbuild'), record: { trusted: async () => false } });
const env = { HOME: process.env.HOME, CODEX_HOME: process.env.CODEX_HOME };

beforeAll(() => {
  Object.assign(process.env, { HOME: home, CODEX_HOME: at('.codex') });
  for (const repo of ['shop', 'strange']) {
    git(home, 'init', '-q', repo);
    git(at(repo), 'commit', '-q', '--allow-empty', '-m', 'first');
  }
  for (const name of ['kept', 'relative', 'swapped', 'alone']) git(at('shop'), 'worktree', 'add', '-q', ...(name === 'relative' ? ['--relative-paths'] : []), at(name));
  git(at('strange'), 'worktree', 'add', '-q', at('strange-tree'));
  mkdirSync(at('kept', 'src'));
  cpSync(at('kept'), at('copied'), { recursive: true });
  mkdirSync(at('pointed'));
  writeFileSync(at('pointed', '.git'), `gitdir: ${at('shop', '.git')}\n`);
  mkdirSync(at('named'));
  mkdirSync(at('shop\\.git\\worktrees\\named'));
  writeFileSync(at('named', '.git'), `gitdir: ${at('shop\\.git\\worktrees\\named')}\n`);
  writeFileSync(at('shop\\.git\\worktrees\\named', 'gitdir'), `${at('named', '.git')}\n`);
  renameSync(at('swapped'), at('moved'));
  symlinkSync(at('moved'), at('swapped'));
  writeFileSync(at('.claude.json'), JSON.stringify({ projects: { [at('shop')]: { hasTrustDialogAccepted: true } } }));
});
afterAll(() => {
  for (const [name, value] of Object.entries(env)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  rmSync(home, { recursive: true, force: true });
});

describe('a repo trusted at its main checkout', () => {
  it.each(['shop', 'kept', 'relative'])('%s is trusted: the checkout itself, and each worktree it lists', async (name) => {
    expect(await trusted(at(name))).toBe(true);
  });

  it.each([
    ['copied', 'a copy of a worktree, with its .git file'],
    ['pointed', 'a folder whose .git file names the repo'],
    ['named', "a folder listed by one beside the repo whose name reads like the repo's own list"],
    ['swapped', 'a listed path that is now a link to another folder'],
    ['kept/src', 'a folder inside a worktree'],
    ['strange-tree', 'a worktree of a repo you never trusted'],
    ['nowhere', 'a folder that is not there'],
  ])('%s is not: %s', async (name) => {
    expect(await trusted(at(name))).toBe(false);
  });
});

it('trust given to one worktree reaches neither its checkout nor the others', async () => {
  writeFileSync(at('.claude.json'), JSON.stringify({ projects: { [at('alone')]: { hasTrustDialogAccepted: true } } }));
  expect(await Promise.all(['alone', 'shop', 'kept'].map((name) => trusted(at(name))))).toEqual([true, false, false]);
});
