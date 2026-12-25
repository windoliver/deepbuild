import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { mustFail } from '../1332/helpers.ts';
import { CRITERION, MIN, must, PLANTS, SteppedRun, waitUntil, withClaudeSettingsReadOnly } from './helpers.ts';

const SCOPE = 'work through #100 with Claude Code, one at a time';
const NOTES = 'notes-100.txt';

async function judgeNothingLeft(): Promise<void> {
  const run = await SteppedRun.open({ issues: 1, scope: SCOPE, plan: { 100: { launches: ['gated'] } } });
  await withClaudeSettingsReadOnly(run.w, async () => {
    await run.approve();
    await run.triesOneByOne('claude-code', 4);
    let left: string[] = [];
    await waitUntil(async () => (left = await run.worktreesAndBranches(100)).length === 0, 2 * MIN);
    must(left.length === 0, `three starts that failed after their worktree was made leave no worktree and no deep/issue-100-* branch: ${left.join(', ')}`);
  });
}

async function judgeEarlierTreeKept(plant?: string): Promise<void> {
  const run = await SteppedRun.open({ issues: 1, scope: SCOPE, plan: { 100: { launches: ['hang', 'gated'] } }, ...(plant ? { plant } : {}) });
  await run.approve();
  const first = await waitUntil(() => run.w.on(100).find((l) => l.hanging), 15 * MIN);
  if (!first) throw Error("BLOCKED: #100's played agent never reached the middle of its turn");
  const notes = join(first.cwd, NOTES);
  await withClaudeSettingsReadOnly(run.w, async () => {
    run.w.kill(first);
    await run.doneBeforeTry('claude-code', 2, () => (existsSync(notes) ? undefined : true));
    must(existsSync(notes) && readFileSync(notes, 'utf8') === first.notes, `the earlier attempt's worktree lost its uncommitted ${NOTES} once a next attempt's start failed`);
    const branch = await run.w.git(run.w.checkout, 'for-each-ref', '--format=%(refname:short)', `refs/heads/${first.branch}`);
    must(branch.trim() === first.branch, `the earlier attempt's branch ${first.branch} stays`);
  });
}

test(CRITERION[5], async () => {
  await judgeNothingLeft();
  await judgeEarlierTreeKept();
  await mustFail(`the planted start ${PLANTS.cleansEarlierTree}`, () => judgeEarlierTreeKept(PLANTS.cleansEarlierTree), [NOTES]);
}, 120 * MIN);
