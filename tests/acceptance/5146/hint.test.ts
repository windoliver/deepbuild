import { afterAll, expect, test } from 'vitest';
import { callTool, cleanup, eventMatching } from '../26/helpers.ts';
import { openTaskOf, typedWorld, unknownRef } from './helpers.ts';

const C1 = '#5146.bdd18012';

const named = (text: string, ref: string): boolean => new RegExp(`${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9A-Za-z])`).test(text);

afterAll(cleanup, 30_000); // deadline: every hub and agent this suite started is stopped by PID before the run ends

test(`${C1} deep_claim of a session handle no task names records the claim and its reply names the open task to claim`, async () => {
  const w = await typedWorld();
  const opened = await openTaskOf(w);
  const open = String(opened.data.task_ref);
  const unknown = unknownRef(w);
  if (open === unknown) throw Error(`BLOCKED: the typed prompt's task is ${open}, the handle this test claims as unknown`);
  const args = { task_ref: unknown, attempt: 1, commit: w.wt.commit, scope: 'session', predictions: null };
  await w.agent.stamp(w.hub, w.session, 'deep_claim', args);
  const out = await callTool(w.agent, 'deep_claim', args);
  const reply = JSON.stringify(out.reply);
  expect(out.protocolError || out.isError, `deep_claim of ${unknown} is not refused: ${reply.slice(0, 2000)}`).toBe(false);
  const made = await eventMatching(w.hub, (e) => e.kind === 'claim.made' && e.data?.task_ref === unknown, 30_000); // deadline: the claim the call made lands in the stream
  expect(made, `the record holds a claim.made for ${unknown}: ${reply.slice(0, 2000)}`).toBeDefined();
  expect(reply, `deep_claim's reply reports the recorded claim: ${reply.slice(0, 2000)}`).toContain(`claim:${String(made?.id)}`);
  expect(named(reply, unknown), `deep_claim's reply names the handle it was given, ${unknown}: ${reply.slice(0, 2000)}`).toBe(true);
  expect(named(reply, open), `deep_claim's reply names the session's open task ${open} as the one to claim: ${reply.slice(0, 2000)}`).toBe(true);
  const rest = reply.split(unknown).join(' ').split(open).join(' ');
  expect(rest, `deep_claim's reply says no task names ${unknown}: ${reply.slice(0, 2000)}`).toMatch(/\b(no|not|unknown|none)\b[^"]*\btask|n't[^"]*\btask/i);
}, 300_000); // deadline: a hub start, the session's hooks, its deep mcp and one claim
