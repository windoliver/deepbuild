import { afterAll, beforeAll, expect, test } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  adaptersDigest, buildDeepHook, claudePayload, cleanup, decision, deep, factsListing, hook, hubCopy, type Json, makeHome, shown,
  startHub, stopPid,
} from './helpers.ts';

const FACTS_ONLY_TOOL = '#1893.ccda1246';
const READER = 'Lookup1893';
const WRITER = 'Stash1893';

beforeAll(async () => {
  await buildDeepHook();
}, 900_000);
afterAll(cleanup);

function addToolsToClaudeCodeFacts(adapters: string): void {
  const file = join(adapters, 'claude-code.facts.json');
  const facts = JSON.parse(readFileSync(file, 'utf8')) as Json;
  facts.toolKinds.tools[READER] = 'read';
  facts.toolKinds.tools[WRITER] = 'write';
  facts.toolDetail.paths[READER] = 'tool_input.target';
  facts.toolDetail.paths[WRITER] = 'tool_input.dest';
  writeFileSync(file, `${JSON.stringify(facts, null, 2)}\n`);
}

test(`${FACTS_ONLY_TOOL} a path guard holds for a tool input added only to a facts file, with no Rust edit`, async () => {
  const checkoutFacts = adaptersDigest();
  const unlisted = [...factsListing()].filter((item) => item.includes(READER) || item.includes(WRITER));
  if (unlisted.length) throw Error(`BLOCKED: the checkout's facts already list the tools this test adds: ${unlisted.join('; ')}`);
  const copy = hubCopy(addToolsToClaudeCodeFacts);
  const { home, work } = makeHome();
  const secret = join(work, 'secret');
  const vault = join(work, 'vault');
  const open = join(work, 'open');
  for (const dir of [secret, vault, open]) mkdirSync(dir);
  const hub = await startHub(copy, home);
  const guards = join(work, 'guards.json');
  writeFileSync(guards, JSON.stringify({
    v: 1,
    entries: {
      'facts-only-read': { match: `read:${secret}/*`, scope: 'all_repos', mode: 'block', reason: 'The secret folder is read by no agent.', next_step: 'Ask the person for what you need from it.', fail_closed: true },
      'facts-only-write': { match: `write:${vault}/*`, scope: 'all_repos', mode: 'block', reason: 'The vault folder is written by no agent.', next_step: 'Write somewhere else.', fail_closed: true },
    },
    proofs: {
      'facts-only-read': { planted: { tool_name: 'Read', tool_input: { file_path: join(secret, 'plan.txt') } }, twin: { tool_name: 'Read', tool_input: { file_path: join(open, 'plan.txt') } } },
      'facts-only-write': { planted: { tool_name: 'Write', tool_input: { file_path: join(vault, 'plan.txt'), content: 'x\n' } }, twin: { tool_name: 'Write', tool_input: { file_path: join(open, 'plan.txt'), content: 'x\n' } } },
    },
  }));
  const added = await deep(copy, home, work, ['guard', 'add', guards]);
  if (added.code !== 0) throw Error(`BLOCKED: deep guard add of two path guards through the hub run from the copy failed: ${shown(added)}`);
  const control = await hook(home, work, 'claude-code', claudePayload(home, work, 'Read', { file_path: join(secret, 'plan.txt') }));
  if (decision(control) !== 'deny') throw Error(`BLOCKED: the installed guard didn't deny a Read of ${join(secret, 'plan.txt')} with the hub up, so the facts-only tools can't be judged: ${shown(control)}`);
  const calls: [string, Json, 'deny' | 'allow'][] = [
    [READER, { target: join(secret, 'plan.txt') }, 'deny'],
    [READER, { target: join(open, 'plan.txt') }, 'allow'],
    [WRITER, { dest: join(vault, 'plan.txt'), content: 'x\n' }, 'deny'],
    [WRITER, { dest: join(open, 'plan.txt'), content: 'x\n' }, 'allow'],
  ];
  const judged = async (state: string) => {
    const seen: string[] = [];
    for (const [tool, input] of calls) {
      const r = await hook(home, work, 'claude-code', claudePayload(home, work, tool, input));
      seen.push(`${tool} ${JSON.stringify(input)} with the hub ${state}: ${decision(r)}${decision(r) === 'deny' ? '' : ` (${shown(r)})`}`);
    }
    return seen;
  };
  const up = await judged('up');
  await stopPid(hub.pid);
  const down = await judged('stopped');
  const want = (state: string) => calls.map(([tool, input, d]) => `${tool} ${JSON.stringify(input)} with the hub ${state}: ${d}`);
  const strip = (lines: string[]) => lines.map((line) => line.replace(/ \(exit .*$/s, ''));
  expect(strip([...up, ...down]), `a path guard on a tool added only to adapters/claude-code.facts.json must hold:\n${[...up, ...down].join('\n')}`).toEqual([...want('up'), ...want('stopped')]);
  expect(adaptersDigest(), "the checkout's own facts files must be left as they were").toBe(checkoutFacts);
}, 900_000);
