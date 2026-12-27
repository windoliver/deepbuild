import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { mergedWithMain } from '../src/release.js';

const realGit = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'release-old-git-')));
const path = process.env.PATH;

const git = (cwd: string, ...args: string[]): string => execFileSync(realGit, ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', env: { PATH: path ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1' } }).trim();

function repoWithHead(name: string): { dir: string; head: string } {
  const dir = join(tmp, name);
  mkdirSync(dir);
  git(dir, 'init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'a.txt'), 'a\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'work');
  writeFileSync(join(dir, 'b.txt'), 'b\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'head');
  const head = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'checkout', '-q', 'main');
  writeFileSync(join(dir, 'c.txt'), 'c\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'main moves on');
  return { dir, head };
}

beforeAll(() => {
  const bin = join(tmp, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nif [ "$1" = --no-lazy-fetch ]; then echo "unknown option: --no-lazy-fetch" >&2; exit 129; fi\nexec '${realGit}' "$@"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  process.env.PATH = `${bin}:${path ?? ''}`;
});
afterAll(() => {
  if (path === undefined) delete process.env.PATH; else process.env.PATH = path;
  rmSync(tmp, { recursive: true, force: true });
});

it('a git with no --no-lazy-fetch, such as 2.43, still merges the head with main', async () => {
  const { dir, head } = repoWithHead('plain');
  const merged = await mergedWithMain(dir, head);
  expect(merged).toMatchObject({ main: git(dir, 'rev-parse', 'main') });
  expect('commit' in merged && /^[0-9a-f]{40}$/.test(merged.commit) && merged.commit !== head).toBe(true);
}, 60_000);

it('a partial clone on a git that cannot turn lazy fetch off is missing its main line, not read', async () => {
  const { dir, head } = repoWithHead('partial');
  git(dir, 'config', 'remote.origin.url', join(tmp, 'nowhere.git'));
  git(dir, 'config', 'remote.origin.promisor', 'true');
  git(dir, 'config', 'extensions.partialClone', 'origin');
  const merged = await mergedWithMain(dir, head);
  expect(merged).toEqual({ missing: expect.stringMatching(/main line/) });
}, 60_000);
