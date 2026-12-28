import { afterAll, expect, test } from 'vitest';
import { agentWorld, callTool, cleanup, events, MINUTE, pending, type Outcome } from '../26/helpers.ts';
import { blocked, ID, RealApp } from './helpers.ts';

afterAll(cleanup, MINUTE);

const TASTE = {
  kind: 'taste',
  question: "Which header colour should the shop's home page use?",
  options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }],
  recommended: 'blue',
  steps: null, where: null, why: null, check: null, thread: null, subject: null,
};

const heardOf = (o: Outcome | undefined, failed?: string): { status?: unknown; answer?: unknown } => {
  if (!o) blocked(`the session's deep_wait failed: ${failed}`);
  return o.isError ? { status: 'error', answer: o.value } : { status: o.value?.status, answer: o.value?.answer };
};

test(`${ID} green pressed on the real app's card reaches the live session that asked, through its own deep_wait, and the hub's record holds that answer once`, async () => {
  const w = await agentWorld();
  const asked = await callTool(w.agent, 'deep_ask', TASTE);
  const handle = asked.isError ? undefined : asked.value?.ask;
  if (typeof handle !== 'string' || !/^ask:[0-9A-Za-z]+$/.test(handle)) blocked(`the live session's deep_ask gave no ask handle: ${JSON.stringify(asked.reply).slice(0, 600)}`);
  const address = `ask/${handle.slice(4)}`;

  const app = await RealApp.launch(w.home);
  await app.openArmed(address);
  const waiting = pending(callTool(w.agent, 'deep_wait', { ask: handle }));
  await app.pressTaken(address, 'card-option:green');

  const first = await waiting;
  let heard = heardOf(first.returned, first.failed);
  if (heard.status === 'waiting') {
    const again = await pending(callTool(w.agent, 'deep_wait', { ask: handle }));
    heard = heardOf(again.returned, again.failed);
  }
  const recorded = (await events(w.hub)).filter((e) => e.kind === 'ask.answered' && e.subject === handle).map((e) => e.data?.answer);

  expect(
    { heard, recorded },
    `${ID} the session that raised ${handle} hears green from its own deep mcp's deep_wait, and the hub's events.read holds one ask.answered for it, naming green; the session heard ${JSON.stringify(heard)} and the record holds ${JSON.stringify(recorded)}`,
  ).toEqual({ heard: { status: 'answered', answer: 'green' }, recorded: ['green'] });
}, 30 * MINUTE);
