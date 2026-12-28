import { afterAll, describe, expect, it } from 'vitest';
import { CURRENT, firedShown, mergeBase, type Checkout } from '../83/helpers.ts';
import { ask, done, failureOf, firstDifference, held, normal, cloneSession, TASK_BRANCH, twelve, worked, worldOf } from './helpers.ts';

const AC5 = 'AC5 #3471.96e2f939';

afterAll(done, 120_000);

const AT_WORK = 'claude/issue-24-price-model';

async function atWork(co: Checkout, plantName?: string): Promise<{ answer: string | undefined; normal: string; shown: string }> {
  const w = await worldOf(twelve, { co, plant: plantName, branch: AT_WORK });
  const claude = await worked(w, w.main, 'Build the price model (#24).');
  const closed = cloneSession(w, TASK_BRANCH);
  await held(w, await worked(w, closed, 'Fix the cart total (#20).'), closed);
  const a = await ask(claude, w.main);
  return { answer: a.answer, normal: normal(a.answer, w.main), shown: firedShown(a.fired) };
}

describe(`${AC5} In a session still at work, "what's next?" returns what the merge base returns, byte for byte`, () => {
  it(`${AC5} "what's next?" in the session at work on open #24 answers exactly as the merge base answers the same steps, its worktree, session ID and time in state aside; a hub planted to answer it with the reading (DEEP_HUB_PLANT=reading-answers-at-work) fails this check, naming the line`, async () => {
    const theirs = await atWork(await mergeBase());
    expect(theirs.answer, `the merge base answers "what's next?" at the prompt hook: ${theirs.shown}`).toBeDefined();
    const judge = (mine: { normal: string }) => {
      const diff = firstDifference(mine.normal, theirs.normal);
      expect(diff, `the answer in a session at work is the merge base's, byte for byte. Ours: ${JSON.stringify(mine.normal)}; the merge base's: ${JSON.stringify(theirs.normal)}`).toBeNull();
    };
    const mine = await atWork(CURRENT);
    expect(mine.answer, `"what's next?" is answered at the prompt hook: ${mine.shown}`).toBeDefined();
    judge(mine);
    const planted = await atWork(CURRENT, 'reading-answers-at-work').catch((e: Error) => e);
    expect(planted instanceof Error ? planted.message : null, 'the hub runs with DEEP_HUB_PLANT=reading-answers-at-work').toBeNull();
    const failure = await failureOf(() => judge(planted as { normal: string }));
    expect(failure, 'a hub that answers a session at work with the reading must fail').not.toBeNull();
    expect(failure, 'the failure names the line').toContain('differs');
  }, 1_800_000);
});
