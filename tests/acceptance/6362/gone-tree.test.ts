import { existsSync } from 'node:fs';
import { test } from 'vitest';
import { asksBesides, mustFail } from '../1332/helpers.ts';
import { attemptStarted, CRITERION, goneRun, isAncestor, ISSUE, MIN, must, neverStarted, NOTES, OTHER, PLANTS, real, rowOf, saysWorkGone, tilde, type Gone } from './helpers.ts';

async function started(r: Gone): Promise<NonNullable<Gone['next']>> {
  const next = r.next;
  must(next !== undefined, neverStarted(r, await rowOf(r.w, ISSUE)));
  const recorded = attemptStarted(await r.w.events(), ISSUE, 2);
  must(recorded !== undefined && real(String(recorded.data.worktree)) === real(next.cwd), `#${ISSUE}'s next start is recorded as attempt 2 in the worktree it runs in, ${tilde(r.w, next.cwd)}: ${tilde(r.w, JSON.stringify(recorded?.data ?? null))}`);
  must(real(next.cwd) !== real(r.first.cwd) && existsSync(next.cwd), `attempt 2 runs in a new worktree, not the gone ${tilde(r.w, r.first.cwd)}: it ran in ${tilde(r.w, next.cwd)}`);
  const approval = (await r.w.events()).find((e) => e.kind === 'start.approval');
  const asks = await asksBesides(r.w, String(approval?.data.ask));
  must(asks.length === 0, `attempt 2 raises no ask: ${JSON.stringify(asks.map((a) => a.data.question ?? a.data.kind))}`);
  return next;
}

async function judgeBranchCarriesOn(plant?: string): Promise<void> {
  const r = await goneRun('folder gone', plant);
  const next = await started(r);
  must(next.branch === r.first.branch, `attempt 2 is on attempt 1's branch ${r.first.branch}, not ${next.branch}`);
  must(await isAncestor(r.w, next.cwd, r.commit), `attempt 2's worktree holds attempt 1's commit ${r.commit.slice(0, 12)}; the list before and after: ${r.trees.before} || ${r.trees.after}`);
}

test(CRITERION[1], async () => {
  await judgeBranchCarriesOn();
  const planted = await goneRun('folder gone', PLANTS.recordedPath);
  await mustFail(`the planted run ${PLANTS.recordedPath}`, () => judgeBranchCarriesOn(PLANTS.recordedPath), [tilde(planted.w, planted.first.cwd)]);
}, 60 * MIN);

test(CRITERION[2], async () => {
  const r = await goneRun('branch gone too');
  const next = await started(r);
  const main = (await r.w.git(r.w.checkout, 'rev-parse', 'refs/remotes/origin/main')).trim();
  const head = (await r.w.git(next.cwd, 'rev-parse', 'HEAD')).trim();
  must(head === main, `with attempt 1's branch deleted too, attempt 2 starts from the default branch's head ${main.slice(0, 12)}, not ${head.slice(0, 12)}`);
  must(!(await isAncestor(r.w, next.cwd, r.commit)), `attempt 2 doesn't hold the deleted branch's commit ${r.commit.slice(0, 12)}`);
}, 60 * MIN);

test(CRITERION[3], async () => {
  for (const left of ['folder gone', 'branch gone too'] as const) {
    const r = await goneRun(left);
    const next = await started(r);
    must(saysWorkGone(next.prompt ?? ''), `with the ${left === 'folder gone' ? 'folder' : 'folder and the branch'} gone, attempt 2's brief says attempt 1's uncommitted work is gone: ${JSON.stringify(next.prompt)}`);
  }
  const twin = await goneRun('folder kept');
  const next = twin.next;
  must(next !== undefined, `with the folder kept, #${ISSUE}'s attempt 2 never started: ${tilde(twin.w, await rowOf(twin.w, ISSUE)).slice(0, 1200)}`);
  must(real(next.cwd) === real(twin.first.cwd), `with the folder kept, attempt 2 goes on in ${tilde(twin.w, twin.first.cwd)}, not ${tilde(twin.w, next.cwd)}`);
  must(next.found.notes[NOTES] === twin.first.notes, `with the folder kept, attempt 2 finds attempt 1's uncommitted ${NOTES}: ${JSON.stringify(next.found)}`);
  must(!saysWorkGone(next.prompt ?? ''), `with the folder kept, attempt 2's brief doesn't say uncommitted work is gone: ${JSON.stringify(next.prompt)}`);
}, 60 * MIN);

async function judgeOtherListed(plant?: string): Promise<void> {
  const r = await goneRun('folder gone', plant);
  await started(r);
  const list = await r.w.git(r.w.checkout, 'worktree', 'list', '--porcelain');
  must(list.split('\n').includes(`worktree ${r.other}`), `the repo's list no longer holds the worktree ${OTHER}, whose folder is missing: before ${r.trees.before} || after ${tilde(r.w, list)}`);
}

test(CRITERION[4], async () => {
  await judgeOtherListed();
  await mustFail(`the planted run ${PLANTS.prunesAll}`, () => judgeOtherListed(PLANTS.prunesAll), [OTHER]);
}, 60 * MIN);
