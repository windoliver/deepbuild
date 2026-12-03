import { afterAll, expect, test } from 'vitest';
import { callTool, cleanup, listTools, ulid, type Line, type World } from '../26/helpers.ts';
import { handleOf, refusalOf, runsStarted, sessionOfThisProcess, trustedWorld, type SocketSession } from '../4446/helpers.ts';

const AC3 = '#4446.1c9e4a2b';
const AC4 = '#4446.e15f9cb7';
const NEXT_URI = 'deep://next';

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
const jsonOf = (text: unknown): unknown => { try { return JSON.parse(String(text)); } catch { return undefined; } };

function nextBesideToolRefusal(reply: Line): { next?: unknown; wrong?: string } {
  const content: Line[] = Array.isArray(reply.result?.content) ? reply.result.content : [];
  const texts = content.filter((c) => c?.type === 'text').length;
  if (texts !== 1) return { wrong: `the result holds ${texts} text blocks, not the refusal's one` };
  const hints = content.filter((c) => c?.type === 'resource' && c.resource?.uri === NEXT_URI);
  if (hints.length !== 1) return { wrong: `the result holds ${hints.length} resource blocks at ${NEXT_URI} beside the refusal, not one` };
  const held = jsonOf(hints[0]!.resource.text);
  if (!isObj(held) || !('next' in held)) return { wrong: `its ${NEXT_URI} block's text is no JSON object holding next: ${String(hints[0]!.resource.text).slice(0, 300)}` };
  return { next: held.next };
}

function nextBesideSocketRefusal(reply: Line): { next?: unknown; wrong?: string } {
  if (!('next' in reply)) return { wrong: `the reply line carries no next beside its error${isObj(reply.error) && 'next' in reply.error ? ' (it sits inside the error, whose shape error@2 holds closed)' : ''}` };
  return { next: reply.next };
}

function nextProblem(next: unknown, code: unknown, tools: readonly string[]): string | null {
  if (!isObj(next)) return 'its next is no object';
  if (typeof next.tool === 'string') {
    if (!tools.includes(next.tool)) return `next names ${next.tool}, a tool deep mcp doesn't list`;
    return isObj(next.example_args) ? null : 'next names a tool with no example_args object';
  }
  if (next.code_page === `deep://codes/${String(code)}`) return null;
  return `next is neither { tool, example_args } nor { code_page: "deep://codes/${String(code)}" }`;
}

test(`${AC3} every refusal an agent meets carries a non-empty remediation and a structured next hint beside it, in a deep://next resource block of the tool result or beside the error on the hub's socket`, async () => {
  const w = await world();
  const tools = (await listTools(w.agent)).map((t) => t.name);
  const refusals: { said: string; refusal: Line; hint: { next?: unknown; wrong?: string } }[] = [];
  const unknown = await w.own.call('deep_shell', { check: 'unit', claim: w.claim });
  refusals.push({ said: `mcp.call of deep_shell → ${JSON.stringify(unknown).slice(0, 600)}`, refusal: isObj(unknown.error) ? unknown.error : {}, hint: nextBesideSocketRefusal(unknown) });
  const calls: [string, Line][] = [
    ['deep_run', { check: 'unti', claim: null }],
    ['deep_run', { check: 'unit', claim: 'claim:01K74FKZVK8Q2X5R7M3N9P4T6W' }],
    ['deep_claim', { commit: 'HEAD' }],
    ['deep_open_item', {}],
    ['deep_evidence', { path: 'no-such-screenshot.png' }],
  ];
  for (const [tool, args] of calls) {
    const o = await callTool(w.agent, tool, args);
    const refusal = refusalOf(o, `${tool}(${JSON.stringify(args)})`);
    refusals.push({ said: `${tool}(${JSON.stringify(args)}) → ${JSON.stringify(o.reply).slice(0, 800)}`, refusal, hint: nextBesideToolRefusal(o.reply) });
  }
  const problems: string[] = [];
  for (const { said, refusal, hint } of refusals) {
    if (typeof refusal.remediation !== 'string' || !refusal.remediation.trim()) problems.push(`${said}: no remediation`);
    if (hint.wrong) { problems.push(`${said}: ${hint.wrong}`); continue; }
    const wrong = nextProblem(hint.next, refusal.code, tools);
    if (wrong) { problems.push(`${said}: ${wrong}`); continue; }
    const page = (hint.next as Line).code_page;
    if (typeof page === 'string') {
      const { reply } = await w.agent.request('resources/read', { uri: page });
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
