import { afterAll, beforeAll, expect, test } from 'vitest';
import { join } from 'node:path';
import {
  agentItem, buildDeepHook, callerItem, checkMatches, claudePayload, cleanup, commandItem, factsListing, hook, inTurns, lateHub,
  lateOutcome, makeHome, pathItem, patchItem, probeUniverse, rulesWithoutMembers, spooledAgent,
} from './helpers.ts';

const LISTS_EVERY_DIFFERENCE = '#1893.079e5e51';

beforeAll(async () => {
  await buildDeepHook();
}, 900_000);
afterAll(cleanup);

async function toolInputsDeepHookKnows(): Promise<Set<string>> {
  const { home, root, work } = makeHome();
  rulesWithoutMembers(root);
  const probe = join(work, 'probe');
  const { tools, pathFields, commandFields } = probeUniverse();
  const known = new Set<string>();
  const asks: (() => Promise<void>)[] = [];
  for (const tool of tools) {
    for (const f of pathFields) {
      const call = { tool_name: tool, tool_input: { [f]: join(probe, f, 'file.txt') }, cwd: work };
      asks.push(async () => { if (await checkMatches(home, `read:${probe}/*`, call)) known.add(pathItem(tool, `tool_input.${f}`, true)); });
      asks.push(async () => { if (await checkMatches(home, `write:${probe}/*`, call)) known.add(pathItem(tool, `tool_input.${f}`, false)); });
    }
    for (const f of commandFields) {
      asks.push(async () => { if (await checkMatches(home, 'run:probe1893', { tool_name: tool, tool_input: { [f]: 'probe1893 --probe' }, cwd: work })) known.add(commandItem(tool, `tool_input.${f}`)); });
      const patch = `*** Begin Patch\n*** Add File: ${join(probe, 'patched.txt')}\n+probe\n*** End Patch\n`;
      asks.push(async () => { if (await checkMatches(home, `write:${probe}/patched.txt`, { tool_name: tool, tool_input: { [f]: patch }, cwd: work })) known.add(patchItem(tool, `tool_input.${f}`)); });
    }
  }
  await inTurns(asks, 16, (ask) => ask());
  return known;
}

async function agentsAndCallersDeepHookKnows(): Promise<Set<string>> {
  const { home, root, work } = makeHome();
  rulesWithoutMembers(root);
  await lateHub(root);
  const { agents, variables } = probeUniverse();
  const known = new Set<string>();
  const runs: { agent: string; variable?: string }[] = [];
  for (const agent of agents) {
    runs.push({ agent });
    for (const variable of variables) runs.push({ agent, variable });
  }
  await inTurns(runs, 8, async ({ agent, variable }) => {
    const body = claudePayload(home, work, 'Bash', { command: variable ? 'ls' : 'cargo build' });
    const r = await hook(home, work, agent, body, variable ? { [variable]: '1' } : {});
    if (!variable) {
      const late = lateOutcome(r);
      if (late) known.add(agentItem(agent, late));
      return;
    }
    const sent = spooledAgent(root, body.tool_use_id as string);
    if (sent === undefined) throw Error(`BLOCKED: deep-hook ${agent} PreToolUse with ${variable} set spooled no request to read its agent from (exit ${r.code}, stderr ${JSON.stringify(r.stderr.slice(0, 400))})`);
    if (sent !== agent) known.add(callerItem(sent, agent, variable));
  });
  return known;
}

test(`${LISTS_EVERY_DIFFERENCE} every agent, caller and path-carrying tool input deep-hook knows is one the facts list, and every one the facts list is one deep-hook knows`, async () => {
  const deepHook = new Set([...(await toolInputsDeepHookKnows()), ...(await agentsAndCallersDeepHookKnows())]);
  const facts = factsListing();
  const agreed = [pathItem('Read', 'tool_input.file_path', true), pathItem('Edit', 'tool_input.file_path', false), pathItem('NotebookEdit', 'tool_input.notebook_path', false), pathItem('read', 'tool_input.path', true), commandItem('Bash', 'tool_input.command'), patchItem('apply_patch', 'tool_input.command')];
  for (const item of agreed) {
    expect(deepHook.has(item), `deep-hook's listing lacks ${item}, which it and the facts agree on, so the listing read nothing`).toBe(true);
    expect(facts.has(item), `the facts' listing lacks ${item}, which they and deep-hook agree on, so the listing read nothing`).toBe(true);
  }
  const differences = [
    ...[...deepHook].filter((item) => !facts.has(item)).sort().map((item) => `deep-hook knows it and the facts don't list it: ${item}`),
    ...[...facts].filter((item) => !deepHook.has(item)).sort().map((item) => `the facts list it and deep-hook doesn't know it: ${item}`),
  ];
  expect(differences, `deep-hook and the facts differ in ${differences.length}:\n${differences.join('\n')}`).toEqual([]);
}, 900_000);
