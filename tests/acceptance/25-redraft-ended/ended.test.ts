import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  Claude, NO_ASK_WAIT, ask, cleanup, firedShown, makeHome, newSession, payload, said, setup, startHub, tag, typedPrompt,
  type Asked, type Fired, type Hub, type Line, type Session,
} from '../25/fallbacks/helpers.ts';
import { answerYours, blockedUnlessAsserted, carried, expectKept, expectReads, nothingDelivered } from './helpers.ts';

afterAll(cleanup, 60_000);

async function works(claude: Claude, s: Session, task: string, attempt: number): Promise<{ reply: Line; post: Fired }> {
  const claimed = await claude.deepTool(s, 'deep_claim', { task_ref: task, attempt, commit: tag(20), scope: 'session', predictions: null });
  if (!claimed.reply.result || claimed.reply.result.isError) throw Error(`BLOCKED: session ${s.id} must work ${task} by claiming it with deep_claim, which answered ${JSON.stringify(claimed.reply).slice(0, 1500)}`);
  return claimed;
}

async function asking(hub: Hub, claude: Claude, s: Session, word: string, task?: string): Promise<Asked> {
  await claude.hook('SessionStart', payload(s, 'SessionStart'));
  typedPrompt(s, `Work on the ${word} part.`);
  await claude.hook('UserPromptSubmit', payload(s, 'UserPromptSubmit', { prompt: `Work on the ${word} part.` }));
  await claude.initialize();
  if (task) await works(claude, s, task, 1);
  const asked = await ask(hub, claude, s, word);
  await asked.reply;
  return asked;
}

async function newcomerGetsNothing(home: string, worktree: string, asks: Asked[], otherTask?: string): Promise<void> {
  const d = newSession(home, worktree);
  const pd = await Claude.start(home);
  const seen: [string, string][] = [];
  seen.push(['its SessionStart', said(await pd.hook('SessionStart', payload(d, 'SessionStart')))]);
  typedPrompt(d, 'Fix the flaky footer test.');
  seen.push(['its UserPromptSubmit', said(await pd.hook('UserPromptSubmit', payload(d, 'UserPromptSubmit', { prompt: 'Fix the flaky footer test.' })))]);
  if (otherTask) {
    await pd.initialize();
    const claimed = await works(pd, d, otherTask, 1);
    seen.push(['its deep_claim result', JSON.stringify(claimed.reply)], ['its PostToolUse', said(claimed.post)]);
  }
  seen.push(['its Stop', said(await pd.hook('Stop', payload(d, 'Stop')))]);
  seen.push(['a wake of it', (await pd.wakes()).map((w) => `${w.stderr} ${w.prompt ?? ''}`).join(' ')]);
  await pd.hook('SessionEnd', payload(d, 'SessionEnd', { reason: 'prompt_input_exit' }));
  await pd.exit();
  const work = otherTask ? `other work (${otherTask})` : 'other work';
  for (const [where, text] of seen) {
    expect(carried(text, asks), `AC7 session ${d.id}, a new session on ${work} in the same worktree, must get nothing of the answers to ${asks.map((a) => a.handle).join(', ')}, yet ${where} carried some: ${JSON.stringify(text.slice(0, 1500))}`).toEqual([]);
  }
}

describe('AC7 #25.3010b97e An answer to a session that has ended reaches only the same thread at SessionStart (a resume, or the thread joined across `/clear` and `/compact`); otherwise it waits on its task\'s line and in its decision, and the next session that works the task reads it, while a new session on other work in the same worktree gets nothing', () => {
  it('AC7 #25.3010b97e answers to ended sessions reach a resume, the thread joined across /clear and the thread joined across /compact at their SessionStart, each its own answer only and once, and a new session on other work in the same worktree gets none', async (ctx) => blockedUnlessAsserted(async () => {
    const { home, tmp } = makeHome();
    const hub = await startHub(home, NO_ASK_WAIT);
    await setup(home);
    const worktree = join(tmp, 'wt');
    const r = newSession(home, worktree);
    const c1 = newSession(home, worktree);
    const k1 = newSession(home, worktree);
    const [pr, pc, pk] = await Promise.all([Claude.start(home), Claude.start(home), Claude.start(home)]);
    const [ar, ac, ak] = await Promise.all([asking(hub, pr, r, 'resume'), asking(hub, pc, c1, 'clear'), asking(hub, pk, k1, 'compact')]);
    const asks = [ar, ac, ak];

    await pr.hook('SessionEnd', payload(r, 'SessionEnd', { reason: 'prompt_input_exit' }));
    await pc.hook('SessionEnd', payload(c1, 'SessionEnd', { reason: 'clear' }));
    const k2 = newSession(home, worktree);
    await pk.hook('SessionStart', payload(k2, 'SessionStart', { source: 'compact' }));
    await pk.hook('SessionEnd', payload(k2, 'SessionEnd', { reason: 'prompt_input_exit' }));
    for (const a of asks) await answerYours(home, a);
    for (const a of asks) await expectKept(hub, a);
    await pr.exit();
    await pk.exit();

    await newcomerGetsNothing(home, worktree, asks);
    await nothingDelivered(hub, asks, 'its own thread starts again');

    const c2 = newSession(home, worktree);
    const cleared = await pc.hook('SessionStart', payload(c2, 'SessionStart', { source: 'clear' }));
    expectReads(ctx, carried(said(cleared), asks), [ac.handle], [cleared], `AC7 session ${c2.id} joins ${c1.id}'s thread across /clear, so its SessionStart must carry the answer to ${ac.handle} (${ac.pick.label}) and no other: ${firedShown(cleared)}`);

    const pr2 = await Claude.start(home, { args: ['--resume', r.id] });
    const resumed = await pr2.hook('SessionStart', payload(r, 'SessionStart', { source: 'resume' }));
    expectReads(ctx, carried(said(resumed), asks), [ar.handle], [resumed], `AC7 session ${r.id} is resumed, so its SessionStart must carry the answer to ${ar.handle} (${ar.pick.label}) and no other: ${firedShown(resumed)}`);

    const pk2 = await Claude.start(home, { args: ['--resume', k2.id] });
    const resumedK = await pk2.hook('SessionStart', payload(k2, 'SessionStart', { source: 'resume' }));
    expectReads(ctx, carried(said(resumedK), asks), [ak.handle], [resumedK], `AC7 session ${k2.id} carries ${k1.id}'s thread across /compact, so its resume's SessionStart must carry the answer to ${ak.handle} (${ak.pick.label}) and no other: ${firedShown(resumedK)}`);

    for (const [claude, s] of [[pc, c2], [pr2, r], [pk2, k2]] as const) {
      typedPrompt(s, 'Carry on.');
      const next = await claude.hook('UserPromptSubmit', payload(s, 'UserPromptSubmit', { prompt: 'Carry on.' }));
      expect(carried(said(next), asks), `AC7 an answer reaches its thread once, yet session ${s.id}'s next prompt carried one again: ${firedShown(next)}`).toEqual([]);
    }
  }), 900_000);

  it('AC7 #25.3010b97e an answer to an ended session of no live thread waits on its task and in its decision: a new session on other work in the same worktree gets nothing, and the next session that works the task reads it, once', async (ctx) => blockedUnlessAsserted(async () => {
    const { home, tmp } = makeHome();
    const hub = await startHub(home, NO_ASK_WAIT);
    await setup(home);
    const worktree = join(tmp, 'wt');
    const task = `task:T${tag(6)}`;
    const otherTask = `task:O${tag(6)}`;

    const a = newSession(home, worktree);
    const pa = await Claude.start(home);
    const asked = await asking(hub, pa, a, 'tables', task);
    await pa.hook('SessionEnd', payload(a, 'SessionEnd', { reason: 'prompt_input_exit' }));
    await pa.exit();
    await answerYours(home, asked);
    await expectKept(hub, asked);

    await newcomerGetsNothing(home, worktree, [asked], otherTask);
    await nothingDelivered(hub, [asked], `the next session that works ${task}`);

    const c = newSession(home, worktree);
    const pc = await Claude.start(home);
    const hooks: Fired[] = [];
    const seen: [string, string][] = [];
    const start = await pc.hook('SessionStart', payload(c, 'SessionStart'));
    hooks.push(start);
    seen.push(['its SessionStart', said(start)]);
    typedPrompt(c, `Pick up ${task}.`);
    const first = await pc.hook('UserPromptSubmit', payload(c, 'UserPromptSubmit', { prompt: `Pick up ${task}.` }));
    hooks.push(first);
    seen.push(['its first UserPromptSubmit', said(first)]);
    await pc.initialize();
    const claimed = await works(pc, c, task, 2);
    hooks.push(claimed.post);
    seen.push(['its deep_claim result', JSON.stringify(claimed.reply)], ['its PostToolUse', said(claimed.post)]);
    typedPrompt(c, 'Go on.');
    const next = await pc.hook('UserPromptSubmit', payload(c, 'UserPromptSubmit', { prompt: 'Go on.' }));
    hooks.push(next);
    seen.push(['its next UserPromptSubmit', said(next)]);
    const stop = await pc.hook('Stop', payload(c, 'Stop'));
    hooks.push(stop);
    seen.push(['its Stop', said(stop)]);

    const reading = seen.filter(([, text]) => carried(text, [asked]).length).map(([where]) => where);
    expectReads(ctx, reading.length ? [asked.handle] : [], [asked.handle], hooks, `AC7 session ${c.id} is the next session that works ${task}, so DeepBuild must give it your answer to ${asked.handle} (${asked.pick.label}), yet none of what it got carried it: ${JSON.stringify(seen.map(([where, text]) => `${where}: ${text.slice(0, 600)}`)).slice(0, 4000)}`);
    expect(reading, `AC7 session ${c.id} must read the answer to ${asked.handle} once, yet ${reading.join(' and ')} each carried it`).toHaveLength(1);
  }), 900_000);
});
