import { readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { isRecord } from '@deepbuild/contracts';
import { claudeJson, readJson } from './claude-settings.js';
import { codexTrusted } from './codex-settings.js';

interface Answers { root: string; record: { trusted(project: string): Promise<boolean> } }

const realOf = (path: string): string => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

async function trustedByPath(folder: string, { root, record }: Answers): Promise<boolean> {
  if (await record.trusted(folder).catch(() => false)) return true;
  const paths = [folder, realOf(folder)];
  const projects = readJson(claudeJson())?.projects;
  const inClaudeCode = isRecord(projects) && paths.some((p) => isRecord(projects[p]) && projects[p].hasTrustDialogAccepted === true);
  return inClaudeCode || codexTrusted(root, paths);
}

function checkoutListing(folder: string): string | undefined {
  try {
    const at = realpathSync(folder);
    const dotGit = join(at, '.git');
    const entry = realpathSync(resolve(at, /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf8'))?.[1]?.trim() ?? ''));
    const repo = dirname(dirname(entry));
    const isEntry = basename(repo) === '.git' && basename(dirname(entry)) === 'worktrees';
    const listed = isEntry && resolve(entry, readFileSync(join(entry, 'gitdir'), 'utf8').trim()) === dotGit;
    return listed ? dirname(repo) : undefined;
  } catch {
    return undefined;
  }
}

export async function projectTrusted(folder: string, answers: Answers): Promise<boolean> {
  if (await trustedByPath(folder, answers)) return true;
  const checkout = checkoutListing(folder);
  return checkout !== undefined && trustedByPath(checkout, answers);
}
