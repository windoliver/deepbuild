import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Provider } from '../65/fixtures/providers.ts';
import {
  CHECK, MINUTE, cleanup, closed, describeItem, events, inboxRow, live, refusalsOf, said, waitFor, within, world, type World,
} from '../65-redraft-1582b/helpers.ts';
import { raiseUnblockTask } from './helpers.ts';

afterEach(cleanup, 120_000); // deadline: stopping a hub and its providers

async function checkRunAfterPhoneSaysDone(w: World, task: string, before: number) {
  const run = await waitFor(async () => (await events(w)).find((e) => e.kind === 'run.started' && e.log_pos > before && e.data.check === CHECK), MINUTE, `${CHECK} run again after the phone's "I did it"`) // deadline: the issue's failing run waited a minute
    .catch(async (e: Error) => { throw Error(`${e.message}; the hub's refusals: ${said(await refusalsOf(w, task))}`); });
  return waitFor(async () => (await events(w)).find((e) => e.kind === 'run.finished' && e.subject === run.subject), 2 * MINUTE, `${CHECK}'s run to finish`); // deadline: a node --test check finishes in seconds
}

describe('#5230.e50c22f7 The Proof case passes on main: the phone\'s "I did it" starts the task\'s check again, and the task closes on its result', () => {
  it('#5230.e50c22f7 the phone\'s "I did it" re-runs task-done, which passes, and the task closes on the phone, chat, email and in Needs you, and the agent gets "I did it"', async () => {
    const w = await world({ channels: ['paseo', 'chat', 'email'], link: true, phone: true });
    const { chat, email } = w.providers as Record<'chat' | 'email', Provider>;
    const { task, asked, phone, relay } = await raiseUnblockTask(w);
    for (const [k, p] of [['chat', chat], ['email', email]] as const) await waitFor(() => p.latest(task), MINUTE, `the task on ${k}`); // deadline: each channel polls its provider each second
    expect(live(relay.latest(task)), `the phone can say "I did it": ${describeItem(relay.latest(task))}`).toBe(true);

    writeFileSync(join(w.repo, 'done.txt'), 'done\n');
    const before = (await events(w)).at(-1)!.log_pos;
    phone.answer(relay, task, 'done');
    const finished = await checkRunAfterPhoneSaysDone(w, task, before);
    expect(finished.data.outcome, `${CHECK} passes now that done.txt is there: ${said([finished])}`).toBe('passed');

    const open = async (): Promise<string> => `phone ${describeItem(relay.latest(task))}; chat ${describeItem(chat.latest(task))}; email ${describeItem(email.latest(task))}; Needs you ${JSON.stringify(await inboxRow(w, task))}`;
    await waitFor(async () => closed(relay.latest(task)) && closed(chat.latest(task)) && closed(email.latest(task)) && (await inboxRow(w, task))?.status === 'closed', MINUTE, 'the task closed everywhere') // deadline: closing reaches every channel within 10 s by #65
      .catch(async (e: Error) => { throw Error(`${e.message}: ${await open()}`); });
    expect((await asked).answer, 'the agent\'s deep_ask got "I did it"').toBe('done');
  });

  it('#5230.e50c22f7 the phone\'s "I did it" with done.txt still missing re-runs task-done, which fails, and the task stays open in Needs you', async () => {
    const w = await world({ channels: ['paseo'], phone: true });
    const { task, phone, relay } = await raiseUnblockTask(w);
    const before = (await events(w)).at(-1)!.log_pos;
    phone.answer(relay, task, 'done');
    const finished = await checkRunAfterPhoneSaysDone(w, task, before);
    expect(finished.data.outcome, `${CHECK} fails while done.txt is missing: ${said([finished])}`).not.toBe('passed');
    const closedRow = await within(10_000, async () => { const row = await inboxRow(w, task); return !row || row.status === 'closed' ? row ?? { gone: true } : undefined; }); // deadline: a close reaches Needs you within 10 s by #65
    expect(closedRow, `a claim the check refutes doesn't close the task; Needs you: ${JSON.stringify(await inboxRow(w, task))}`).toBeUndefined();
  });
});
