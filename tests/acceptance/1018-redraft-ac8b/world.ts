import { mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DEFAULT_RULES, SETTINGS, type Draft } from '../29/h-d.ts';
import { git } from '../31/helpers.ts';
import { built, installVitest } from '../875/helpers.ts';
import { tempDir, type Trees } from '../1018/helpers.ts';

export function linkedTrees(files: Record<string, string>, links: Record<string, string>, drafts: Draft[], trees: number, auditRate: number): Trees {
  built();
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS, audit: { rate: auditRate, seed: 0 } }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  git(repo, ['init', '-q', '-b', 'main']);
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), bytes);
  }
  for (const [link, target] of Object.entries(links)) {
    mkdirSync(dirname(join(repo, link)), { recursive: true });
    symlinkSync(target, join(repo, link));
  }
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'the sample repo, its drafted checks and the rates link']);
  const base = git(repo, ['rev-parse', 'HEAD']);
  const paths: string[] = [];
  for (let i = 1; i <= trees; i++) {
    const tree = join(tmp, `w${i}`);
    git(repo, ['worktree', 'add', '-q', '-b', `session-${i}`, tree, 'main']);
    installVitest(tree);
    paths.push(realpathSync(tree));
  }
  const draftsFile = join(tmp, 'drafts.json');
  writeFileSync(draftsFile, `${JSON.stringify({ drafts }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] }, null, 2)}\n`);
  return { tmp, home, root, repo: realpathSync(repo), confirm, drafts: draftsFile, work, base, trees: paths };
}
