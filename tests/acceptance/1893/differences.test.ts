import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ADAPTERS, CALLER_VARS, LIMIT_MS, buildDeepHook, cleanup, differences, factsAgents, factsFields, factsToolNames, factsTools,
  hubWrittenHome, isObj, knownCallers, knownLate, knownTools, pauseHub, type Obj,
} from './helpers.ts';

let BIN = '';
beforeAll(async () => { BIN = await buildDeepHook(); }, LIMIT_MS);
afterEach(cleanup, 60_000);

const MORE_TOOLS = ['Grep', 'grep', 'find', 'ls', 'shell', 'Glob', 'LS', 'apply_patch', 'view', 'glob', 'list', 'patch', 'read_file', 'write_file', 'edit_file', 'NotebookRead'];
const MORE_FIELDS = ['command', 'file_path', 'notebook_path', 'path', 'filePath', 'pattern', 'target'];
const HOOK_AGENTS = ['claude-code', 'codex', 'paseo', 'pi', 'opencode', 'cursor-agent'];

const DECIDED_TOOLS = [
  'Grep tool_input.path path reads plain',
  'grep tool_input.path path reads pi',
  'find tool_input.path path reads pi',
  'ls tool_input.path path reads pi',
  'shell tool_input.command command',
];
const AGREED_TOOLS = [
  'Read tool_input.file_path path reads plain',
  'Edit tool_input.file_path path writes plain',
  'MultiEdit tool_input.file_path path writes plain',
  'Write tool_input.file_path path writes plain',
  'NotebookEdit tool_input.notebook_path path writes plain',
  'read tool_input.path path reads pi',
  'edit tool_input.path path writes pi',
  'write tool_input.path path writes pi',
  'apply_patch tool_input.command patch',
  'Bash tool_input.command command',
  'bash tool_input.command command',
];
const DECIDED_AGENTS = [
  'claude-code late rewrite',
  'codex late deny',
  'grok runs claude-code when GROK_HOOK_EVENT',
  'grok runs claude-code when GROK_SESSION_ID',
  'cursor runs claude-code when CURSOR_VERSION',
  'cursor runs claude-code when CURSOR_PROJECT_DIR',
];

async function both(): Promise<{ rules: Obj; tools: [Set<string>, Set<string>]; agents: [Set<string>, Set<string>] }> {
  const { h, hub, rules } = await hubWrittenHome();
  pauseHub(hub);
  const facts = factsTools();
  const tools = [...new Set([...factsToolNames(), ...MORE_TOOLS])].sort();
  const fields = [...new Set([...factsFields(), ...MORE_FIELDS])].sort();
  const knownT = await knownTools(BIN, h, tools, fields);
  const listedA = factsAgents(rules);
  const named = Object.entries(isObj(rules.agents) ? rules.agents : {}).filter(([, said]) => !(isObj(said) && 'runs' in said)).map(([name]) => name);
  const listedRuns = new Map<string, string>();
  const vars = new Set(CALLER_VARS);
  for (const said of Object.values(isObj(rules.agents) ? rules.agents : {})) {
    if (isObj(said) && typeof said.runs === 'string' && Array.isArray(said.env)) for (const v of said.env) { vars.add(String(v)); listedRuns.set(String(v), said.runs); }
  }
  const late = await knownLate(BIN, h, [...new Set([...HOOK_AGENTS, ...named])]);
  const callers = await knownCallers(BIN, h, [...vars].sort(), (v) => listedRuns.get(v) ?? 'claude-code');
  return { rules, tools: [knownT, facts], agents: [new Set([...late, ...callers]), listedA] };
}

describe('#1893.079e5e51 every agent, caller and path-carrying tool input deep-hook knows against every one the facts list', () => {
  it('#1893.079e5e51 deep-hook, reading the rules.json the hub wrote, knows exactly the tool inputs, agents and callers the facts list; any difference is named', async () => {
    const { tools, agents } = await both();
    const found = [...differences('tool input', ...tools), ...differences('agent or caller', ...agents)];
    console.log(`deep-hook knows: ${[...tools[0], ...agents[0]].sort().join('; ')}\nthe facts list: ${[...tools[1], ...agents[1]].sort().join('; ')}`);
    expect(found, `deep-hook and the facts must list the same agents, callers and path-carrying tool inputs; they differ:\n${found.join('\n')}`).toEqual([]);
  }, LIMIT_MS);

  it('#1893.079e5e51 the facts list what the issue decided: Grep\'s and pi\'s grep, find and ls paths, paseo\'s shell command, and in adapters/hooks.facts.json the agents and callers deep-hook treats apart, which the hub writes as rules.json\'s agents', async () => {
    const facts = factsTools();
    const missingTools = [...DECIDED_TOOLS, ...AGREED_TOOLS].filter((t) => !facts.has(t));
    expect(missingTools, `the facts (adapters/*.facts.json toolKinds, toolDetail and patch) must list each of these tool inputs; missing: ${missingTools.join('; ')}`).toEqual([]);
    expect(existsSync(join(ADAPTERS, 'hooks.facts.json')), 'adapters/hooks.facts.json must list the agents and callers deep-hook treats apart').toBe(true);
    const { rules } = await hubWrittenHome();
    const listed = [...factsAgents(rules)].sort();
    expect(listed, `the hub must write rules.json's agents member from adapters/hooks.facts.json, as {<hook agent>: {"late": ...} | {"runs": ..., "env": [...]}}; it wrote ${JSON.stringify(rules.agents)}`).toEqual([...DECIDED_AGENTS].sort());
  }, LIMIT_MS);
});
