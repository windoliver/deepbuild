import { afterAll, expect, test } from 'vitest';
import { callTool, cleanup, listTools, ulid, type Line, type World } from '../26/helpers.ts';
import { handleOf, refusalOf, runsStarted, sessionOfThisProcess, trustedWorld, type SocketSession } from './helpers.ts';

const AC3 = '#4446.1c9e4a2b';
const AC4 = '#4446.e15f9cb7';

let shared: Promise<World & { own: SocketSession; claim: string }> | undefined;
const world = () => (shared ??= (async () => {
  const w = await trustedWorld();
  const own = await sessionOfThisProcess(w);
  const made = await own.call('deep_claim', { task_ref: `task:${ulid()}`, attempt: 1, commit: w.wt.commit, scope: 'session' });
  if (!made.result) throw Error(`BLOCKED: deep_claim with every field given was refused on the hub's socket: ${JSON.stringify(made)}`);
  return { ...w, own, claim: handleOf(made.result) };
})());

afterAll(async () => {
  if (shared) (await shared).own.close();
  await cleanup();
}, 30_000);

const isObj = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);

function nextProblem(refusal: Line, tools: readonly string[]): string | null {
  const next = refusal.next;
  if (!isObj(next)) return 'carries no next object';
  if (typeof next.tool === 'string') {
    if (!tools.includes(next.tool)) return `next names ${next.tool}, a tool deep mcp doesn't list`;
    return isObj(next.example_args) ? null : 'next names a tool with no example_args object';
  }
  if (next.code_page === `deep://codes/${String(refusal.code)}`) return null;
  return `next is neither { tool, example_args } nor { code_page: "deep://codes/${String(refusal.code)}" }`;
}

test(`${AC3} every refusal an agent meets carries a non-empty remediation and a structured next it can follow`, async () => {
  const w = await world();
  const tools = (await listTools(w.agent)).map((t) => t.name);
  const refusals: [string, Line][] = [];
  const unknown = await w.own.call('deep_shell', { check: 'unit', claim: w.claim });
  refusals.push([`mcp.call of deep_shell → ${JSON.stringify(unknown).slice(0, 600)}`, isObj(unknown.error) ? unknown.error : {}]);
  const calls: [string, Line][] = [
    ['deep_run', { check: 'unti', claim: null }],
    ['deep_run', { check: 'unit', claim: 'claim:01K74FKZVK8Q2X5R7M3N9P4T6W' }],
    ['deep_claim', { commit: 'HEAD' }],
    ['deep_open_item', {}],
    ['deep_evidence', { path: 'no-such-screenshot.png' }],
  ];
  for (const [tool, args] of calls) {
    const refusal = refusalOf(await callTool(w.agent, tool, args), `${tool}(${JSON.stringify(args)})`);
    refusals.push([`${tool}(${JSON.stringify(args)}) → ${JSON.stringify(refusal).slice(0, 600)}`, refusal]);
  }
  const problems: string[] = [];
  for (const [said, refusal] of refusals) {
    if (typeof refusal.remediation !== 'string' || !refusal.remediation.trim()) problems.push(`${said}: no remediation`);
    const wrong = nextProblem(refusal, tools);
    if (wrong) problems.push(`${said}: ${wrong}`);
    else if (typeof refusal.next.code_page === 'string') {
      const { reply } = await w.agent.request('resources/read', { uri: refusal.next.code_page });
      if (!reply.result) problems.push(`${said}: its code page doesn't read: ${JSON.stringify(reply).slice(0, 300)}`);
    }
  }
  expect(problems, 'every refusal is actionable').toEqual([]);
}, 300_000);

test(`${AC4} an unknown tool name called with a deep_run's arguments is refused not_found, by deep mcp and on the hub's socket, and starts no run`, async () => {
  const w = await world();
  const before = (await runsStarted(w)).length;
  for (const tool of ['deep_shell', 'deep_rnu', 'run_check']) {
    const o = await callTool(w.agent, tool, { check: 'unit', claim: null });
    expect(o.isError, `deep mcp refuses ${tool}: ${JSON.stringify(o.reply).slice(0, 600)}`).toBe(true);
    const reply = await w.own.call(tool, { check: 'unit', claim: w.claim });
    expect(reply.error?.code, `mcp.call of ${tool} on the hub's socket, bound to its session, is refused as not_found: ${JSON.stringify(reply).slice(0, 600)}`).toBe('not_found');
  }
  expect((await runsStarted(w)).slice(before).map((e) => `${e.data.check} for ${e.data.claim}`), 'no unknown tool started a run').toEqual([]);
}, 300_000);
