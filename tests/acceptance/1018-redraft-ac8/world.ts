import { execFileSync } from 'node:child_process';
import { readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeTrees, type Trees } from '../1018/helpers.ts';

export interface Audit { rate: number; seed: number }

function gitIn(w: Trees, cwd: string, args: readonly string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test',
    },
  }).trim();
}

function withAudit(w: Trees, audit: Audit): void {
  const file = join(w.root, 'config.json');
  const config = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  writeFileSync(file, `${JSON.stringify({ ...config, audit }, null, 2)}\n`);
}

export function linkedTrees(files: Record<string, string>, drafts: Parameters<typeof makeTrees>[1], links: Record<string, string>, trees: number, audit: Audit): Trees {
  const w = makeTrees(files, drafts, trees);
  for (const [path, target] of Object.entries(links)) symlinkSync(target, join(w.repo, path));
  gitIn(w, w.repo, ['add', '-A']);
  gitIn(w, w.repo, ['commit', '-q', '-m', 'the checks read their rates through a link']);
  const base = gitIn(w, w.repo, ['rev-parse', 'HEAD']);
  for (const tree of w.trees) gitIn(w, tree, ['merge', '-q', '--ff-only', 'main']);
  withAudit(w, audit);
  return { ...w, base };
}
