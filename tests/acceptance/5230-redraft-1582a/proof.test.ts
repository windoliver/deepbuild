import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CHECK, MINUTE, closed, describeItem, events, inTime, inboxRow, live, Mcp, ofKind, paseoAgent, refusalsOf, said, turnStarts, waitFor, within, type Ev, type Line, type World,
} from '../65/helpers.ts';
import type { Provider } from '../65/fixtures/providers.ts';
import { phoneOf } from '../65/redraft-1579/helpers.ts';
import { cleanup, world } from '../65-redraft-1582a/helpers.ts';

afterEach(cleanup, 120_000); // deadline: stopping the hub and the providers

async function unblockTaskOnThePhone(w: World): Promise<{ task: string; asked: Promise<Line> }> {
  const a = paseoAgent(w.repo);
  await turnStarts(w, a);
  const mcp = await Mcp.start(w, a);
  const asked = mcp.call('deep_ask', {
    kind: 'unblock', question: 'Create done.txt in the repo, then say you did it', options: null, recommended: null,
    steps: ['Create done.txt at the repo\'s root'], where: 'your terminal', why: 'the release waits on it', check: CHECK, thread: null, subject: null,
  });
  asked.catch(() => undefined);
  const raised = await waitFor(async () => (await ofKind(w, 'ask.created')).find((e) => e.data.kind === 'unblock'), 30_000, 'the task deep_ask raised') // deadline: the hub records an MCP ask at once
    .catch((e: Error) => { throw Error(`BLOCKED: ${e.message}`); });
  const task = `ask:${raised.id}`;
  for (const [k, p] of Object.entries(w.providers) as [string, Provider][]) await waitFor(() => p.latest(task), MINUTE, `the task on the ${k} channel`); // deadline: a channel's send within its poll
  expect(live(w.providers.paseo!.latest(task)), `the phone can say "I did it": ${describeItem(w.providers.paseo!.latest(task))}`).toBe(true);
  return { task, asked };
}

async function checkRunAfter(w: World, before: number, task: string): Promise<{ run: Ev; finished: Ev }> {
  const run = await waitFor(async () => (await events(w)).find((e) => e.kind === 'run.started' && e.log_pos > before && e.data.check === CHECK), MINUTE, `${CHECK} run again after the phone's "I did it"`) // deadline: the re-run starts within a minute or never
    .catch(async (e: Error) => { throw Error(`${e.message}; the hub's refusals: ${said(await refusalsOf(w, task))}`); });
  const finished = await waitFor(async () => (await events(w)).find((e) => e.kind === 'run.finished' && e.subject === run.subject && e.log_pos > run.log_pos), 2 * MINUTE, `${CHECK}'s run to finish`); // deadline: one node --test run
  return { run, finished };
}

describe('#5230.e50c22f7 The Proof case passes on main: the phone\'s "I did it" starts the task\'s check again, and the task closes on its result', () => {
  it('#5230.e50c22f7 "I did it" on the phone after done.txt is made re-runs task-done, which passes, and the task closes on chat, email and in Needs you', async (ctx) => {
    const w = await world({ channels: ['paseo', 'chat', 'email'], link: true, phone: true });
    const { chat, email, paseo } = w.providers as Record<'paseo' | 'chat' | 'email', Provider>;
    const phone = await phoneOf(w);
    const { task, asked } = await unblockTaskOnThePhone(w);
    writeFileSync(join(w.repo, 'done.txt'), 'done\n');
    const before = (await events(w)).at(-1)!.log_pos;
    phone.answer(paseo, task, 'done');
    const { finished } = await checkRunAfter(w, before, task);
    expect(finished.data.outcome, `${CHECK} passes now that done.txt is there: ${said([finished])}`).toBe('passed');
    const open = async (): Promise<string> => `chat ${describeItem(chat.latest(task))}; email ${describeItem(email.latest(task))}; Needs you ${JSON.stringify(await inboxRow(w, task))}`;
    await inTime(ctx, 'the task closed on chat, in email and in Needs you once its check passed', finished.ts, 10_000, // deadline: the design's 10 s for an answered ask to leave every channel
      async () => closed(chat.latest(task)) && closed(email.latest(task)) && (await inboxRow(w, task))?.status === 'closed', open);
    expect((await asked).answer, 'the agent\'s deep_ask got "I did it"').toBe('done');
  });

  it('#5230.e50c22f7 "I did it" on the phone with no done.txt re-runs task-done, which fails, and the task stays open', async () => {
    const w = await world({ channels: ['paseo'], phone: true });
    const phone = await phoneOf(w);
    const { task } = await unblockTaskOnThePhone(w);
    const before = (await events(w)).at(-1)!.log_pos;
    phone.answer(w.providers.paseo!, task, 'done');
    const { finished } = await checkRunAfter(w, before, task);
    expect(finished.data.outcome, `${CHECK} still fails with no done.txt: ${said([finished])}`).not.toBe('passed');
    const closedRow = await within(10_000, async () => ((await inboxRow(w, task))?.status === 'closed' ? await inboxRow(w, task) : undefined)); // deadline: the same 10 s a passing check has to close it
    expect(closedRow, `the task stays open in Needs you when its check fails: ${JSON.stringify(closedRow)}`).toBeUndefined();
  });
});
