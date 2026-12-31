import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { commitInto, CRITERION, hanging, ISSUE, leave, MIN, must, openRun, real, rowOf, tilde, treesAndBranches, waitUntil } from './helpers.ts';

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test(CRITERION[5], async () => {
  const { w } = await openRun({ issues: 1, scope: `work through #${ISSUE} with Claude Code, one at a time`, plan: { [ISSUE]: { launches: ['hang', 'gated'] } } });
  const first = await hanging(w, ISSUE);
  await commitInto(w, first);
  const before = await treesAndBranches(w);
  await leave(w, first, 'all worktrees gone');
  const folder = new RegExp(`(?:~|${escaped(w.home)})/\\.deepbuild/worktrees(?![\\w-]|/[\\w.-])`);
  let row = '';
  await waitUntil(async () => folder.test(row = await rowOf(w, ISSUE)), 3 * MIN, 2000);
  await waitUntil(() => w.on(ISSUE).some((l) => l.launch === 2), 30_000);
  const after = await treesAndBranches(w);
  const made = (await w.git(w.checkout, 'worktree', 'list', '--porcelain')).split('\n')
    .filter((line) => line.startsWith(`worktree ${w.root}/`) && real(line.slice('worktree '.length)) !== real(first.cwd));
  must(!existsSync(join(w.root, 'worktrees')), `with the folder of all worktrees missing, nothing makes it again, yet ~/.deepbuild/worktrees exists: ${after}`);
  must(made.length === 0 && !w.on(ISSUE).some((l) => l.launch === 2), `with the folder of all worktrees missing, no worktree is made and #${ISSUE} doesn't start: ${tilde(w, made.join(', '))}; before ${before} || after ${after}`);
  must(folder.test(row), `#${ISSUE}'s row names the reason, the missing folder ~/.deepbuild/worktrees: ${tilde(w, row).slice(0, 1500)}`);
}, 60 * MIN);
