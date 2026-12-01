import '../55/env.ts';
import { randomUUID } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';
import { assistantSays, carries, payload, typedPrompt } from '../27/helpers.ts';
import { about, answer, events, said, turnEnds, turnStarts, within } from '../55/helpers.ts';
import { cleanup, idleInPaseo, stopWaiter } from '../55-redraft-ac13/world.ts';
import { AC, needRun } from './run.ts';

afterEach(cleanup, 120_000);

it(`${AC.claude} the answer to an ask of a Claude Code session the plugin relays for still goes into its running turn as a steer, and the turn runs on`, async () => {
  const { home, paseo: { host }, f, a } = await idleInPaseo();
  await stopWaiter(a);
  const turn = `dh3427-turn-${randomUUID().slice(0, 8)}`;
  const prompt = 'Now make the footer match the header.';
  typedPrompt(a.s, prompt);
  await a.claude.hook('UserPromptSubmit', payload(a.s, 'UserPromptSubmit', { prompt }));
  await turnStarts(host, f, turn, prompt);
  const from = (await events(home)).at(-1)?.log_pos ?? 0;
  await answer(home, a.handle, a.green.id);

  const sends = () => host.callsOf(f, 'send').filter((c) => carries(String(c.args?.text ?? ''), a.green));
  const sent = await within(30_000, () => sends()[0]);
  const who = `Claude Code session ${a.s.id} (paseo agent ${f.agent.id}), which deep-hook gates and whose waiter is gone`;
  expect(sent, `${AC.claude} ${who}: the plugin relays the answer to ${a.handle} into running turn ${turn}; it sent ${JSON.stringify(host.callsOf(f, 'send')).slice(0, 1500)}; plugin errors ${JSON.stringify(host.errors()).slice(0, 800)}`).toBeDefined();
  expect({ status: sent!.status, behavior: sent!.args?.options?.activeTurnBehavior ?? null, interrupt: sent!.interrupt, into: sent!.into }, `${AC.claude} ${who}: the answer to ${a.handle} goes into running turn ${turn} as a steer, never as an interrupt or into a dialog`).toEqual({ status: 'running', behavior: 'steer', interrupt: false, into: null });

  const words = `Going with ${a.green.label}, and the footer matches it.`;
  assistantSays(a.s, words);
  await a.claude.hook('Stop', payload(a.s, 'Stop', { last_assistant_message: words }));
  await host.settled(await turnEnds(host, f, turn, { words }));
  await within(5_000, async () => sends().length > 1 || (await events(home)).some((e) => e.log_pos > from && about(e, a.s.id) && e.kind === 'turn.interrupted'));
  const since = (await events(home)).filter((e) => e.log_pos > from && about(e, a.s.id));
  expect(since.filter((e) => e.kind === 'turn.interrupted').map(said), `${AC.claude} ${who}: turn ${turn} runs on after the steer; the session's record since your answer: ${since.map((e) => e.kind).join(', ')}`).toEqual([]);
  expect(sends().map((c) => c.status), `${AC.claude} ${who}: the answer to ${a.handle} goes in once`).toEqual(['running']);
  needRun(AC.claude);
}, 400_000);
