import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CHECK, MINUTE, Mcp, cleanup, closed, describeItem, events, inboxRow, live, ofKind, openInNeedsYou, paseoAgent, refusalsOf, said, turnStarts, waitFor, world, type Ev, type Line, type World,
} from '../65/helpers.ts';
import type { Provider } from '../65/fixtures/providers.ts';
import type { Phone } from '../65/redraft-1579/fixtures/phone.ts';
import { phoneOf } from '../65/redraft-1579/helpers.ts';

afterEach(cleanup, 120_000);

const STEP = { question: 'Create done.txt in the repo, then say you did it', steps: ['Create done.txt at the repo\'s root'], where: 'your terminal', why: 'the release waits on it' };

interface Raised { w: World; phone: Phone; paseo: Provider; task: string; asked: Promise<Line> }

async function taskOnThePhone(channels: ('paseo' | 'chat' | 'email')[]): Promise<Raised> {
  const w = await world({ channels, link: true, phone: true });
  const paseo = w.providers.paseo!;
  const phone = await phoneOf(w);
  const a = paseoAgent(w.repo);
  await turnStarts(w, a);
  const mcp = await Mcp.start(w, a);
  const asked = mcp.call('deep_ask', { kind: 'unblock', ...STEP, options: null, recommended: null, check: CHECK, thread: null, subject: null });
  asked.catch(() => undefined);
  // deadline: a hang raising the task turns into BLOCKED
  const raised = await waitFor(async () => (await ofKind(w, 'ask.created')).find((e) => e.data.kind === 'unblock'), 30_000, 'the task deep_ask raised')
    .catch((e: Error) => { throw Error(`BLOCKED: ${e.message}`); });
  const task = `ask:${raised.id}`;
  for (const k of channels) {
    // deadline: a channel that never shows the task fails here
    await waitFor(() => w.providers[k]!.latest(task), MINUTE, `the task on the ${k} channel`);
  }
  expect(live(paseo.latest(task)), `the phone can say "I did it": ${describeItem(paseo.latest(task))}`).toBe(true);
  return { w, phone, paseo, task, asked };
}

async function didItRunsTheCheckAgain(r: Raised): Promise<{ run: Ev; finished: Ev }> {
  const before = (await events(r.w)).at(-1)!.log_pos;
  r.phone.answer(r.paseo, r.task, 'done');
  // deadline: the issue's failure was this wait running out
  const run = await waitFor(async () => (await events(r.w)).find((e) => e.kind === 'run.started' && e.log_pos > before && e.data.check === CHECK), MINUTE, `${CHECK} run again after the phone's "I did it"`)
    .catch(async (e: Error) => { throw Error(`${e.message}; the hub's refusals: ${said(await refusalsOf(r.w, r.task))}; answers recorded: ${said(await ofKind(r.w, 'ask.answered', r.task))}`); });
  // deadline: a run that never finishes fails here
  const finished = await waitFor(async () => (await events(r.w)).find((e) => e.kind === 'run.finished' && e.subject === run.subject), 2 * MINUTE, `${CHECK}'s run to finish`);
  return { run, finished };
}

describe('#5230.e50c22f7 The Proof case passes on main: the phone\'s "I did it" starts the task\'s check again, and the task closes on its result', () => {
  it('#5230.e50c22f7 the step done, the phone\'s "I did it" runs task-done again, it passes, and the task closes on chat, in email and in Needs you', async () => {
    const r = await taskOnThePhone(['paseo', 'chat', 'email']);
    const { chat, email } = r.w.providers as Record<'chat' | 'email', Provider>;
    writeFileSync(join(r.w.repo, 'done.txt'), 'done\n');
    const { finished } = await didItRunsTheCheckAgain(r);
    expect(finished.data.outcome, `${CHECK} passes now that done.txt is there: ${said([finished])}`).toBe('passed');
    const open = async (): Promise<string> => `chat ${describeItem(chat.latest(r.task))}; email ${describeItem(email.latest(r.task))}; Needs you ${JSON.stringify(await inboxRow(r.w, r.task))}`;
    // deadline: a task left open on any surface fails here, naming where
    await waitFor(async () => closed(chat.latest(r.task)) && closed(email.latest(r.task)) && (await inboxRow(r.w, r.task))?.status === 'closed', MINUTE, 'the task closed on chat, in email and in Needs you')
      .catch(async (e: Error) => { throw Error(`${e.message}: ${await open()}`); });
    expect((await r.asked).answer, 'the agent\'s deep_ask got "I did it"').toBe('done');
    const back = (await ofKind(r.w, 'ask.created')).filter((e) => e.log_pos > finished.log_pos && e.data.kind === 'unblock');
    expect(back, `a passing run sends no task back to you: ${said(back)}`).toEqual([]);
  });

  it('#5230.e50c22f7 the step not done, the phone\'s "I did it" runs task-done again, it fails, and the task comes back to you open on the phone and in Needs you', async () => {
    const r = await taskOnThePhone(['paseo']);
    const { finished } = await didItRunsTheCheckAgain(r);
    expect(finished.data.outcome, `${CHECK} still fails with no done.txt: ${said([finished])}`).not.toBe('passed');
    // deadline: a hub that closes the task on your word alone fails here
    const again = await waitFor(async () => (await ofKind(r.w, 'ask.created')).find((e) => e.log_pos > finished.log_pos && e.data.kind === 'unblock'), MINUTE, `the task back with you after ${CHECK} failed`)
      .catch(async (e: Error) => { throw Error(`${e.message}; Needs you: ${JSON.stringify(await inboxRow(r.w, r.task))}`); });
    const back = `ask:${again.id}`;
    expect(openInNeedsYou(await inboxRow(r.w, back)), `the task is open in Needs you again: ${JSON.stringify(await inboxRow(r.w, back))}`).toBe(true);
    // deadline: a task that never reaches the phone again fails here
    await waitFor(() => live(r.paseo.latest(back)), MINUTE, 'the task on the phone again, with "I did it"')
      .catch((e: Error) => { throw Error(`${e.message}: ${describeItem(r.paseo.latest(back))}`); });
  });
});
