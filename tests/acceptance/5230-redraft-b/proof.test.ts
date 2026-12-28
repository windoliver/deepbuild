import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CHECK, MINUTE, cleanup, closed, describeItem, events, inboxRow, live, Mcp, ofKind, paseoAgent, refusalsOf, said, turnStarts, waitFor, world,
  type Ev, type Line, type World,
} from '../65/helpers.ts';
import type { Provider } from '../65/fixtures/providers.ts';
import { phoneOf } from '../65/redraft-1579/helpers.ts';

afterEach(cleanup, 120_000);

const TASK = {
  kind: 'unblock', question: 'Create done.txt in the repo, then say you did it', options: null, recommended: null,
  steps: ['Create done.txt at the repo\'s root'], where: 'your terminal', why: 'the release waits on it', check: CHECK, thread: null, subject: null,
};

async function raiseTask(w: World): Promise<{ task: string; asked: Promise<Line> }> {
  const a = paseoAgent(w.repo);
  await turnStarts(w, a);
  const mcp = await Mcp.start(w, a);
  const asked = mcp.call('deep_ask', TASK);
  const raised = await waitFor(async () => (await ofKind(w, 'ask.created')).find((e) => e.data.kind === 'unblock'), 30_000, 'the task the agent\'s deep_ask raised') // deadline: deep_ask puts its ask in the record in seconds; past 30 s the setup is broken and the test is BLOCKED
    .catch((e: Error) => { throw Error(`BLOCKED: ${e.message}`); });
  return { task: `ask:${raised.id}`, asked };
}

async function rerunAfter(w: World, task: string, before: number): Promise<{ run: Ev; finished: Ev }> {
  const run = await waitFor(async () => (await events(w)).find((e) => e.kind === 'run.started' && e.log_pos > before && e.data.check === CHECK), MINUTE, `${CHECK} run again after the phone's "I did it"`) // deadline: the issue's own bound on the re-run; past a minute the check was never started again
    .catch(async (e: Error) => { throw Error(`${e.message}; the hub's refusals: ${said(await refusalsOf(w, task))}`); });
  const finished = await waitFor(async () => (await events(w)).find((e) => e.kind === 'run.finished' && e.subject === run.subject), 2 * MINUTE, `${CHECK}'s re-run to finish`); // deadline: a one-line node --test check ends in seconds; two minutes turns a hang into a failure
  return { run, finished };
}

const lastPos = async (w: World): Promise<number> => (await events(w)).at(-1)!.log_pos;

describe('#5230.e50c22f7 The Proof case passes on main: the phone\'s "I did it" starts the task\'s check again, and the task closes on its result', () => {
  // deadline: two hub worlds' setup, a check run and the closing fit well inside eight minutes; past that the test fails instead of hanging
  it('#5230.e50c22f7 the step done, the phone\'s "I did it" re-runs task-done, it passes, and the task closes on chat, in email and in Needs you, the agent getting "done"', async () => {
    const w = await world({ channels: ['paseo', 'chat', 'email'], link: true, phone: true });
    const { paseo, chat, email } = w.providers as Record<'paseo' | 'chat' | 'email', Provider>;
    const phone = await phoneOf(w);
    const { task, asked } = await raiseTask(w);
    for (const [k, p] of [['phone', paseo], ['chat', chat], ['email', email]] as const) await waitFor(() => p.latest(task), MINUTE, `the task on the ${k}`); // deadline: a channel delivers within seconds of the ask; a minute turns a missing card into a failure
    expect(live(paseo.latest(task)), `the phone can say "I did it": ${describeItem(paseo.latest(task))}`).toBe(true);

    writeFileSync(join(w.repo, 'done.txt'), 'done\n');
    const before = await lastPos(w);
    phone.answer(paseo, task, 'done');
    const { finished } = await rerunAfter(w, task, before);
    expect(finished.data.outcome, `${CHECK} passes now that done.txt is there: ${said([finished])}`).toBe('passed');

    const open = async (): Promise<string> => `chat ${describeItem(chat.latest(task))}; email ${describeItem(email.latest(task))}; Needs you ${JSON.stringify(await inboxRow(w, task))}`;
    await waitFor(async () => closed(chat.latest(task)) && closed(email.latest(task)) && (await inboxRow(w, task))?.status === 'closed', MINUTE, 'the task closed on chat, in email and in Needs you on the passing re-run') // deadline: closing follows the passing run within seconds; a minute turns a task left open into a failure
      .catch(async (e: Error) => { throw Error(`${e.message}: ${await open()}`); });
    expect((await asked).answer, 'the agent\'s deep_ask got "I did it"').toBe('done');
  }, 480_000);

  // deadline: one hub world's setup, two check runs and the closing fit well inside eight minutes; past that the test fails instead of hanging
  it('#5230.e50c22f7 "I did it" before the step is done re-runs task-done, it fails, and the task stays open; done and said again, it passes and closes', async () => {
    const w = await world({ channels: ['paseo', 'chat'], link: true, phone: true });
    const { paseo, chat } = w.providers as Record<'paseo' | 'chat', Provider>;
    const phone = await phoneOf(w);
    const { task, asked } = await raiseTask(w);
    let answered: Line | undefined;
    void asked.then((r) => { answered = r; }, () => undefined);
    await waitFor(() => paseo.latest(task), MINUTE, 'the task on the phone'); // deadline: a channel delivers within seconds of the ask; a minute turns a missing card into a failure
    await waitFor(() => chat.latest(task), MINUTE, 'the task on chat'); // deadline: a channel delivers within seconds of the ask; a minute turns a missing card into a failure

    const first = await lastPos(w);
    phone.answer(paseo, task, 'done');
    const failed = await rerunAfter(w, task, first);
    expect(failed.finished.data.outcome, `${CHECK} doesn't pass with no done.txt: ${said([failed.finished])}`).not.toBe('passed');
    expect((await inboxRow(w, task))?.status, `the task is still open in Needs you once ${CHECK} failed: ${JSON.stringify(await inboxRow(w, task))}`).not.toBe('closed');
    expect(answered, 'the agent stays blocked while the check fails').toBeUndefined();
    await waitFor(() => live(paseo.latest(task)), MINUTE, 'the phone still offering "I did it" on the open task') // deadline: the open task's card is already there; a minute turns a closed card into a failure
      .catch((e: Error) => { throw Error(`${e.message}: ${describeItem(paseo.latest(task))}`); });

    writeFileSync(join(w.repo, 'done.txt'), 'done\n');
    const second = await lastPos(w);
    phone.answer(paseo, task, 'done');
    const passed = await rerunAfter(w, task, second);
    expect(passed.finished.data.outcome, `${CHECK} passes now that done.txt is there: ${said([passed.finished])}`).toBe('passed');
    await waitFor(async () => closed(chat.latest(task)) && (await inboxRow(w, task))?.status === 'closed', MINUTE, 'the task closed on chat and in Needs you on the passing re-run') // deadline: closing follows the passing run within seconds; a minute turns a task left open into a failure
      .catch(async (e: Error) => { throw Error(`${e.message}: chat ${describeItem(chat.latest(task))}; Needs you ${JSON.stringify(await inboxRow(w, task))}`); });
    expect((await asked).answer, 'the agent\'s deep_ask got "I did it" once the check passed').toBe('done');
  }, 480_000);
});
