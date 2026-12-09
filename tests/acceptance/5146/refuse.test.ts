import { afterAll, expect, test } from 'vitest';
import { callTool, cleanup, events } from '../26/helpers.ts';
import { openTaskOf, typedWorld, unknownRef } from './helpers.ts';

const C1 = '#5146.da5c6c83';

afterAll(cleanup, 30_000); // deadline: every hub and agent this suite started is stopped by PID before the run ends

test(`${C1} deep_claim of a task_ref no task names is refused, naming the session's open task as the one to claim`, async () => {
  const w = await typedWorld();
  const open = String((await openTaskOf(w)).data.task_ref);
  const unknown = unknownRef(w);
  expect(unknown, 'the unknown task_ref differs from the open task').not.toBe(open);
  const o = await callTool(w.agent, 'deep_claim', { task_ref: unknown });
  expect(o.protocolError, `the refusal is a tool result, not a JSON-RPC error: ${JSON.stringify(o.reply).slice(0, 1500)}`).toBe(false);
  expect(o.isError, `deep_claim({ task_ref: "${unknown}" }) is refused, since no task in the record has that task_ref: ${JSON.stringify(o.reply).slice(0, 1500)}`).toBe(true);
  expect(JSON.stringify(o.value), `the refusal names the session's open task ${open} as the one to claim: ${JSON.stringify(o.value)}`).toContain(open);
  const recorded = (await events(w.hub)).filter((e) => e.kind === 'claim.made' && e.data?.task_ref === unknown);
  expect(recorded, `a refused claim is not recorded: ${JSON.stringify(recorded)}`).toEqual([]);
}, 300_000); // deadline: one hub start, its session's hooks and one deep_claim
