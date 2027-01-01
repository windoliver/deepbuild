import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../29/h-d.ts';
import { MIN, must, real, waitUntil, World, type AgentPlan, type Ev, type Launch, type Line } from '../1332/helpers.ts';

export { MIN, must, real, waitUntil };
export type { Ev, Launch, Line };

export const CRITERION = {
  1: "#6362.aaf58018 #7's first attempt makes one commit and is killed, and its folder is deleted. Its next attempt starts in a new worktree on the same branch, holding that commit, as attempt 2. A planted run that goes on with the recorded path never starts it and fails, naming the path",
  2: '#6362.60f4b000 The same with the branch deleted too: attempt 2 starts from the default branch',
  3: "#6362.a329a633 In both, the brief says the uncommitted work is gone. In a twin where the folder is still there, the attempt goes on in it with its uncommitted files, and the brief doesn't say so",
  4: "#6362.d2eba2a2 A second worktree in the repo's list whose folder is missing is still listed afterwards. A planted run that prunes the whole list fails, naming it",
  5: "#6362.513c6648 With the folder of all worktrees missing, no worktree is made and #7's row names the reason",
  6: "#6362.3694cf03 While #7's folder is gone, #8 starts in the same pass",
} as const;

export const PLANTS = {
  recordedPath: 'gone-tree-recorded-path',
  prunesAll: 'gone-tree-prunes-all',
  endsPass: 'gone-tree-ends-pass',
} as const;

export const ISSUE = 100;
export const NOTES = `notes-${ISSUE}.txt`;
export const COMMITTED = `src/kept-${ISSUE}.txt`;
export const OTHER = 'unplugged-tree';

export type Left = 'folder kept' | 'folder gone' | 'branch gone too' | 'all worktrees gone';

export interface Gone {
  w: World;
  first: Launch;
  commit: string;
  next: Launch | undefined;
  other: string;
  trees: { before: string; after: string };
}

export function blockedUnlessBuilt(): void {
  const unbuilt = ['deep-hook', 'deep-evidence', 'deep-show', 'deep-js-list'].filter((helper) => !existsSync(join(REPO, 'target/debug', helper)));
  if (unbuilt.length) throw Error(`BLOCKED: not built under target/debug: ${unbuilt.map((helper) => `${helper} (cargo build --locked -p ${helper})`).join(', ')}`);
}

export const tilde = (w: World, text: string): string => text.replaceAll(w.home, '~');

export async function treesAndBranches(w: World): Promise<string> {
  const trees = await w.git(w.checkout, 'worktree', 'list', '--porcelain');
  const branches = await w.git(w.checkout, 'for-each-ref', '--format=branch %(refname:short) %(objectname:short)', 'refs/heads/');
  return tilde(w, `${trees}\n${branches}`);
}

export async function openRun(o: { issues: number; scope: string; plan: Record<number, AgentPlan>; plant?: string; other?: boolean }): Promise<{ w: World; other: string }> {
  blockedUnlessBuilt();
  const w = await World.open({ issues: Array.from({ length: o.issues }, () => ({})), plan: o.plan, ...(o.plant ? { plant: o.plant } : {}) });
  const other = join(w.tmp, OTHER);
  if (o.other) {
    await w.git(w.checkout, 'worktree', 'add', '-q', '-b', 'elsewhere', other, 'origin/main');
    rmSync(other, { recursive: true, force: true });
  }
  const asked = await w.run(o.scope);
  must(asked.code === 0, `deep work "${o.scope}" raises the run's one approval: exit ${asked.code}, ${asked.stderr.slice(-600)}`);
  await w.approve(asked);
  return { w, other };
}

export async function hanging(w: World, issue: number): Promise<Launch> {
  const first = await waitUntil(() => w.on(issue).find((l) => l.hanging), 15 * MIN);
  if (!first) throw Error(`BLOCKED: #${issue}'s played agent never reached the middle of its first turn: ${w.hub.stderr().slice(-600)}`);
  return first;
}

export async function commitInto(w: World, l: Launch): Promise<string> {
  mkdirSync(join(l.cwd, 'src'), { recursive: true });
  writeFileSync(join(l.cwd, COMMITTED), `committed by attempt 1 of #${l.issue}\n`);
  await w.git(l.cwd, 'add', COMMITTED);
  await w.git(l.cwd, 'commit', '-q', '-m', `Attempt 1 of #${l.issue} commits once`);
  return (await w.git(l.cwd, 'rev-parse', 'HEAD')).trim();
}

export async function leave(w: World, first: Launch, left: Left): Promise<void> {
  if (left === 'all worktrees gone') rmSync(join(w.root, 'worktrees'), { recursive: true, force: true });
  if (left === 'folder gone' || left === 'branch gone too') rmSync(first.cwd, { recursive: true, force: true });
  if (left === 'branch gone too') await w.git(w.checkout, 'update-ref', '-d', `refs/heads/${first.branch}`);
  w.kill(first);
}

const runs = new Map<string, Promise<Gone>>();

export function goneRun(left: Exclude<Left, 'all worktrees gone'>, plant?: string): Promise<Gone> {
  const key = `${left} ${plant ?? ''}`;
  if (!runs.has(key)) runs.set(key, makeGoneRun(left, plant));
  return runs.get(key)!;
}

async function makeGoneRun(left: Exclude<Left, 'all worktrees gone'>, plant?: string): Promise<Gone> {
  const { w, other } = await openRun({ issues: 1, scope: `work through #${ISSUE} with Claude Code, one at a time`, plan: { [ISSUE]: { launches: ['hang', 'gated'] } }, other: true, ...(plant ? { plant } : {}) });
  const first = await hanging(w, ISSUE);
  const commit = await commitInto(w, first);
  const before = await treesAndBranches(w);
  await leave(w, first, left);
  const next = await waitUntil(() => w.on(ISSUE).find((l) => l.launch === 2), 5 * MIN);
  return { w, first, commit, next, other, trees: { before, after: await treesAndBranches(w) } };
}

export const attemptStarted = (events: readonly Ev[], issue: number, attempt: number): Ev | undefined =>
  events.find((e) => e.kind === 'work.attempt' && e.data.step === 'started' && e.data.issue === issue && e.data.attempt === attempt);

export async function rowOf(w: World, issue: number): Promise<string> {
  return (await w.show()).rows.get(issue)?.text ?? '';
}

export function neverStarted(r: Gone, rows: string): string {
  return `#${ISSUE}'s attempt 2 never started in 5 minutes after attempt 1 was killed: the run went on with the recorded worktree ${tilde(r.w, r.first.cwd)}, whose folder is gone; #${ISSUE}'s row: ${tilde(r.w, rows).slice(0, 1200)}; the list before and after: ${r.trees.before} || ${r.trees.after}`;
}

export function saysWorkGone(brief: string): boolean {
  return brief.split(/(?<=[.!?])\s+|\n/).some((sentence) => /uncommitted|not committed|never committed/i.test(sentence) && /\b(gone|lost|deleted|removed|missing|discarded)\b/i.test(sentence));
}

export async function isAncestor(w: World, cwd: string, commit: string): Promise<boolean> {
  return w.git(cwd, 'merge-base', '--is-ancestor', commit, 'HEAD').then(() => true, () => false);
}

export async function mustBeDead(pid: number): Promise<void> {
  const gone = await waitUntil(() => { try { process.kill(pid, 0); return false; } catch { return true; } }, 30_000, 100);
  if (!gone) throw Error(`BLOCKED: the played agent ${pid} was killed but still lives after 30 s`);
}
