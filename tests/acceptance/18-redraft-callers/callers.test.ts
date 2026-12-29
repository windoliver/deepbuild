import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  agentOf, allEvents, cleanup, control, corpusSet, eventsOf, freshCwd, makeHome, needBuilds, rebase, sessionRows, shown, StandIn, startHub, stopHub, writeUserSettings,
  type Conn, type Ev, type Hub, type Line,
} from './helpers.ts';

type Other = 'cursor' | 'grok';
interface Caller { key: string; agent: Other; by: 'environment' | 'payload'; id: string; cwd: string; home: string }

const CURSOR_VERSION = '1.7.2';
const allowed = (agent: Other): string[] => [agent, 'unknown'];

function envOf(c: Caller, event: string): Record<string, string> {
  if (c.by !== 'environment') return {};
  return c.agent === 'cursor'
    ? { CURSOR_VERSION, CURSOR_PROJECT_DIR: c.cwd, CLAUDE_PROJECT_DIR: c.cwd }
    : { GROK_HOOK_EVENT: event, GROK_SESSION_ID: c.id };
}

function payloadOf(c: Caller, event: string, extra: Line): Line {
  const base: Line = { session_id: c.id, hook_event_name: event, cwd: c.cwd, permission_mode: 'default' };
  if (c.by === 'payload' && c.agent === 'cursor') Object.assign(base, { cursor_version: CURSOR_VERSION, conversation_id: c.id, generation_id: randomUUID(), workspace_roots: [c.cwd], model: 'default', user_email: null, transcript_path: null });
  if (c.by === 'payload' && c.agent === 'grok') base.transcript_path = join(c.home, '.grok', 'sessions', `${c.id}.jsonl`);
  return { ...base, ...extra };
}

async function play(c: Caller, agent: StandIn): Promise<void> {
  const call = { tool_name: 'Bash', tool_input: { command: 'npm test' }, tool_use_id: `toolu_${randomBytes(12).toString('hex')}` };
  const turn: [string, Line][] = [
    ['SessionStart', { source: 'startup' }],
    ['UserPromptSubmit', { prompt: 'Run the tests and fix what fails.' }],
    ['PreToolUse', call],
    ['PermissionRequest', { ...call, permission_suggestions: [] }],
    ['PostToolUse', { ...call, tool_response: { stdout: 'ok', stderr: '', interrupted: false } }],
    ['Stop', { stop_hook_active: false, last_assistant_message: 'Done: the tests pass.' }],
  ];
  for (const [event, extra] of turn) await agent.hook(event, payloadOf(c, event, extra), envOf(c, event));
}

let home = '';
let hub: Hub | undefined;
let conn: Conn | undefined;
const agents: StandIn[] = [];
const callers: Caller[] = [];
let control18 = { id: '' };
let events: Ev[] = [];
let rows: Line[] = [];

beforeAll(async () => {
  needBuilds();
  home = makeHome();
  writeUserSettings(home);
  hub = await startHub({ home }, 60_000);
  conn = await control(hub);

  const claude = rebase(corpusSet('tools'), home, freshCwd('claude-work'));
  control18 = { id: claude.id };
  const cc = StandIn.start(home, claude.cwd, 'Claude Code');
  agents.push(cc);
  const before: Record<number, number[]> = { 1: [0], 2: [1], 3: [2], 4: [3] };
  for (let i = 0; i <= 4; i++) {
    const lines = (before[i] ?? []).map((at) => claude.lines[at]!);
    if (lines.length) await cc.append(claude.transcript, lines);
    await cc.hook(String(claude.payloads[i]!.hook_event_name), claude.payloads[i]!);
  }
  await cc.append(claude.transcript, [claude.lines[4]!, claude.lines[5]!]);

  for (const [key, agent, by] of [['cursor-env', 'cursor', 'environment'], ['cursor-payload', 'cursor', 'payload'], ['grok-env', 'grok', 'environment'], ['grok-payload', 'grok', 'payload']] as const) {
    const c: Caller = { key, agent, by, id: randomUUID(), cwd: freshCwd(key), home };
    callers.push(c);
    const standIn = StandIn.start(home, c.cwd, key, by === 'environment' && agent === 'cursor' ? envOf(c, 'SessionStart') : {});
    agents.push(standIn);
    await play(c, standIn);
  }

  const end = claude.payloads.find((p) => p.hook_event_name === 'SessionEnd')!;
  await cc.hook('SessionEnd', end);
  for (const [i, c] of callers.entries()) await agents[i + 1]!.hook('SessionEnd', payloadOf(c, 'SessionEnd', { reason: 'other' }), envOf(c, 'SessionEnd'));

  events = await allEvents(conn);
  rows = await sessionRows(conn);
}, 240_000);

afterAll(async () => {
  for (const a of agents) await a.stop();
  conn?.close();
  if (hub) await stopHub(hub);
  await cleanup();
});

function judge(key: string): void {
  const c = callers.find((x) => x.key === key)!;
  const mine = eventsOf(events, c.id);
  const hooks = mine.filter((e) => e.writer === 'hook');
  expect(hooks.length, `${c.key}: the hub recorded none of this ${c.agent} session's hooks, sent through deep-hook from Claude Code's user settings file: ${shown(mine)}`).toBeGreaterThan(0);
  const asClaude = mine.filter((e) => agentOf(e) === 'claude-code' || (e.kind === 'session.start' && e.data.agent === 'claude-code'));
  expect(asClaude.map((e) => `${e.kind} (${e.writer})`), `${c.key}: a ${c.agent} session's events recorded under claude-code: ${shown(asClaude)}`).toEqual([]);
  const unnamed = hooks.filter((e) => !allowed(c.agent).includes(String(agentOf(e))) || (e.kind === 'session.start' && !allowed(c.agent).includes(String(e.data.agent))));
  expect(unnamed.map((e) => `${e.kind}: agent ${String(agentOf(e))}`), `${c.key}: hook events not under ${c.agent} or unknown: ${shown(unnamed)}`).toEqual([]);
  const claudeClaimsAndAsks = mine.filter((e) => (e.kind.startsWith('claim.') || e.kind.startsWith('ask.')) && (agentOf(e) === 'claude-code' || e.data.agent === 'claude-code'));
  expect(claudeClaimsAndAsks.map((e) => e.kind), `${c.key}: a ${c.agent} session's claims or asks recorded as Claude Code's: ${shown(claudeClaimsAndAsks)}`).toEqual([]);
  const row = rows.filter((r) => r.id === c.id);
  expect(row.map((r) => String(r.agent)), `${c.key}: its sessions.read row must be one row under ${c.agent} or unknown: ${JSON.stringify(row).slice(0, 2000)}`).toHaveLength(1);
  expect(allowed(c.agent), `${c.key}: its sessions.read row is under another agent: ${JSON.stringify(row).slice(0, 2000)}`).toContain(String(row[0]!.agent));
}

describe('callers that run Claude Code hooks', () => {
  test('#18.e660707f: a Cursor CLI session named by its hook environment is recorded as cursor or unknown, never as a Claude Code session, claim or ask', () => {
    judge('cursor-env');
  });
  test('#18.e660707f: a Cursor CLI session named only by its payload\'s cursor_version is recorded as cursor or unknown, never as a Claude Code session, claim or ask', () => {
    judge('cursor-payload');
  });
  test('#18.e660707f: a Grok session named by its hook environment is recorded as grok or unknown, never as a Claude Code session, claim or ask', () => {
    judge('grok-env');
  });
  test('#18.e660707f: a Grok session named only by its transcript under ~/.grok is recorded as grok or unknown, never as a Claude Code session, claim or ask', () => {
    judge('grok-payload');
  });
  test('#18.e660707f: a Claude Code session through the same settings entries is recorded as Claude Code', () => {
    const mine = eventsOf(events, control18.id);
    expect(mine.some((e) => e.writer === 'hook' && agentOf(e) === 'claude-code'), `the Claude Code session's hooks are not under claude-code: ${shown(mine)}`).toBe(true);
    expect(mine.filter((e) => e.kind === 'session.start').map((e) => e.data.agent), `its start: ${shown(mine)}`).toContain('claude-code');
    expect(rows.filter((r) => r.id === control18.id).map((r) => r.agent), `its sessions.read row: ${JSON.stringify(rows).slice(0, 2000)}`).toEqual(['claude-code']);
  });
});
