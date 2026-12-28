import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CHECK, MINUTE, cleanup, closed, describeItem, events, inboxRow, live, Mcp, ofKind, paseoAgent, refusalsOf, said, turnStarts, waitFor, world, type Ev, type Line, type World,
} from '../65/helpers.ts';
import type { Provider } from '../65/fixtures/providers.ts';
import { phoneOf } from '../65/redraft-1579/helpers.ts';

afterEach(cleanup, 120_000);

const TASK = {
  kind: 'unblock', question: 'Create done.txt in the repo, then say you did it', options: null, recommended: null,
  steps: ['Create done.txt at the repo\'s root'], where: 'your terminal', why: 'the release waits on it', check: CHECK, thread: null, subject: null,
};

async function taskOnPhone(w: World): Promise<{ task: string; asked: Promise<Line> }> {
  const a = paseoAgent(w.repo);
  await turnStarts(w, a);
  const mcp = await Mcp.start(w, a);
  const asked = mcp.call('deep_ask', TASK);
  const raised = await waitFor(async () => (await ofKind(w, 'ask.created')).find((e) => e.data.kind === 'unblock'), 30_000, 'the task deep_ask raised')
    .catch((e: Error) => { throw Error(`BLOCKED: ${e.message}`); });
  const task = `ask:${raised.id}`;
  for (const [k, p] of Object.entries(w.providers)) await waitFor(() => p!.latest(task), MINUTE, `the task on the ${k} channel`);
  expect(live(w.providers.paseo!.latest(task)), `the phone can say "I did it": ${describeItem(w.providers.paseo!.latest(task))}`).toBe(true);
  return { task, asked };
}

async function rerun(w: World, task: string, before: number): Promise<{ started: Ev; finished: Ev }> {
  const started = await waitFor(async () => (await events(w)).find((e) => e.kind === 'run.started' && e.log_pos > before && e.data.check === CHECK), MINUTE, `${CHECK} run again after the phone's "I did it"`)
    .catch(async (e: Error) => { throw Error(`${e.message}; the hub's refusals: ${said(await refusalsOf(w, task))}; the task's answers: ${said(await ofKind(w, 'ask.answered', task))}`); });
  const finished = await waitFor(async () => (await events(w)).find((e) => e.kind === 'run.finished' && e.subject === started.subject), 2 * MINUTE, `${CHECK}'s run to finish`);
  return { started, finished };
}

describe('#5230.e50c22f7 The Proof case passes on main: the phone\'s "I did it" starts the task\'s check again, and the task closes on its result', () => {
  it('#5230.e50c22f7 a task done and answered "I did it" on the paired phone has its check started again, passes, and closes on the phone, chat, email and in Needs you', async () => {
    const w = await world({ channels: ['paseo', 'chat', 'email'], link: true, phone: true });
    const { paseo, chat, email } = w.providers as Record<'paseo' | 'chat' | 'email', Provider>;
    const phone = await phoneOf(w);
    const { task, asked } = await taskOnPhone(w);
    writeFileSync(join(w.repo, 'done.txt'), 'done\n');
    const before = (await events(w)).at(-1)!.log_pos;
    phone.answer(paseo, task, 'done');
    const { finished } = await rerun(w, task, before);
    expect(finished.data.outcome, `${CHECK} passes now that done.txt is there: ${said([finished])}`).toBe('passed');
    const open = async (): Promise<string> => `phone ${describeItem(paseo.latest(task))}; chat ${describeItem(chat.latest(task))}; email ${describeItem(email.latest(task))}; Needs you ${JSON.stringify(await inboxRow(w, task))}`;
    await waitFor(async () => closed(chat.latest(task)) && closed(email.latest(task)) && (await inboxRow(w, task))?.status === 'closed', MINUTE, 'the task closed on chat, in email and in Needs you once its check passed')
      .catch(async (e: Error) => { throw Error(`${e.message}: ${await open()}`); });
    expect(live(paseo.latest(task)), `the phone no longer offers "I did it": ${await open()}`).toBe(false);
    expect((await asked).answer, 'the agent\'s deep_ask got "I did it"').toBe('done');
  }, 420_000);

  it('#5230.e50c22f7 "I did it" on the phone with the step not done starts the check again, which fails, and the task stays open in Needs you', async () => {
    const w = await world({ channels: ['paseo'], phone: true });
    const phone = await phoneOf(w);
    const { task } = await taskOnPhone(w);
    const before = (await events(w)).at(-1)!.log_pos;
    phone.answer(w.providers.paseo!, task, 'done');
    const { finished } = await rerun(w, task, before);
    expect(finished.data.outcome, `${CHECK} fails with no done.txt: ${said([finished])}`).not.toBe('passed');
    const row = await inboxRow(w, task);
    expect(row?.status, `the task stays open on a failed check, never closed on the word "I did it": ${JSON.stringify(row)}`).not.toBe('closed');
    expect(row, 'the task is still in Needs you').toBeDefined();
  }, 420_000);
});
