import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, expect, test } from 'vitest';
import {
  DEEP_HOOK, REPO, blocked, brief, buildDeepHook, childEnv, cleanup, eventsUntil, makeHome, makeWorktree, newSession, newestCovered, payload, run, shown,
  startHub, stopHub, toolCall, userTurn, word, writeRules, type Ev, type Line, type Ran,
} from '../18/session/helpers.ts';

beforeAll(buildDeepHook, 900_000); // deadline: one cargo build of deep-hook; turns a hung build into a failure
afterEach(cleanup, 30_000); // deadline: stopping the processes a test started, by PID

const AGENTS = ['claude-code', 'codex'] as const;
type Agent = (typeof AGENTS)[number];
const FIELDS = ['tool_input', 'session_id', 'tool_input.command', 'hook_event_name', 'stop_hook_active'];
const newestOf = (agent: Agent): string => {
  if (agent === 'claude-code') return newestCovered();
  const versions = (JSON.parse(readFileSync(join(REPO, 'adapters/codex.facts.json'), 'utf8')) as { versions: string[] }).versions;
  return versions[versions.length - 1]!;
};

interface Side {
  id: string;
  start(): Line;
  prompt(text: string): Line;
  call(command: string): { pre: Line; post: Line };
  stop(): Line;
}

function claudeSide(home: string, cwd: string): Side {
  const s = newSession(home, cwd, newestCovered());
  let promptId = '';
  return {
    id: s.id,
    start: () => payload(s, 'SessionStart', { source: 'resume' }),
    prompt: (text) => { promptId = userTurn(s, text); return payload(s, 'UserPromptSubmit', { prompt_id: promptId, prompt: text }); },
    call: (command) => {
      const input = { command, description: 'Run the command' };
      const call = toolCall(s, 'Bash', input);
      return {
        pre: payload(s, 'PreToolUse', { prompt_id: promptId, tool_name: 'Bash', tool_input: input, tool_use_id: call }),
        post: payload(s, 'PostToolUse', { prompt_id: promptId, tool_name: 'Bash', tool_input: input, tool_response: { stdout: '', stderr: '', interrupted: false, isImage: false }, tool_use_id: call }),
      };
    },
    stop: () => payload(s, 'Stop', { prompt_id: promptId, stop_hook_active: false, last_assistant_message: 'Ran it.' }),
  };
}

function codexSide(home: string, cwd: string): Side {
  const id = randomUUID();
  const transcript = join(home, '.codex/sessions', `rollout-${id}.jsonl`);
  mkdirSync(join(home, '.codex/sessions'), { recursive: true });
  const meta = { timestamp: new Date().toISOString(), type: 'session_meta', payload: { session_id: id, id, timestamp: new Date().toISOString(), cwd, originator: 'codex_exec', cli_version: newestOf('codex'), source: 'exec', model_provider: 'openai' } };
  writeFileSync(transcript, `${JSON.stringify(meta)}\n`);
  let turn = randomUUID();
  const base = (event: string, extra: Line = {}): Line => ({
    session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'default',
    ...(event === 'SessionStart' ? { source: 'startup' } : { turn_id: turn }), ...extra,
  });
  return {
    id,
    start: () => base('SessionStart'),
    prompt: (text) => { turn = randomUUID(); return base('UserPromptSubmit', { prompt: text }); },
    call: (command) => {
      const call = `call_${randomBytes(6).toString('hex')}`;
      return {
        pre: base('PreToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: call }),
        post: base('PostToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: call, tool_response: { stdout: '', stderr: '', exit_code: 0 } }),
      };
    },
    stop: () => base('Stop', { stop_hook_active: false, last_assistant_message: 'Ran it.' }),
  };
}

const send = (home: string, agent: Agent, cwd: string, event: string, body: Line): Promise<Ran> =>
  run(DEEP_HOOK, [agent, event], { cwd, env: childEnv(home), input: JSON.stringify(body), timeoutMs: 90_000 }); // deadline: one hook through deep-hook to the hub; turns a hang into a failure

const without = (body: Line, key: string): Line => Object.fromEntries(Object.entries(body).filter(([name]) => name !== key));
const CHANGES: Record<string, (body: Line) => Line> = {
  intact: (body) => body,
  renamed: (body) => ({ ...without(body, 'tool_input'), tool_args: body.tool_input }),
  'no-session': (body) => without(body, 'session_id'),
  array: (body) => ({ ...body, tool_input: { ...body.tool_input, command: String(body.tool_input.command).split(' ') } }),
  'unknown-hook': (body) => ({ ...body, hook_event_name: 'PreToolCall' }),
  'extra-field': (body) => ({ ...body, corpus_probe_added: 'a field no recorded payload had' }),
};

interface Lived { agent: Agent; version: string; session: string; tag: string; planted: Ran; after: Ran; all: Ev[] }

async function live(agent: Agent, change: string): Promise<Lived> {
  const { tmp, home } = makeHome();
  const tag = word('g');
  writeRules(home, { [`deep47-${tag}`]: { match: `shell:echo ${tag}-*`, scope: 'all_repos', mode: 'block', reason: `The ${tag} commands are guarded in this test.`, next_step: 'Leave them.', fail_closed: false } });
  const wt = makeWorktree(join(tmp, 'wt'));
  const side = agent === 'claude-code' ? claudeSide(home, wt) : codexSide(home, wt);
  const hub = await startHub(home);
  try {
    const started = await send(home, agent, wt, 'SessionStart', side.start());
    expect(started.code, `${agent} SessionStart: ${shown(started)}`).toBe(0);
    await send(home, agent, wt, 'UserPromptSubmit', side.prompt('Run the two commands.'));
    const first = side.call(`echo ${tag}-one`);
    const planted = await send(home, agent, wt, 'PreToolUse', CHANGES[change]!(first.pre));
    await send(home, agent, wt, 'PostToolUse', first.post);
    const second = side.call(`echo ${tag}-two`);
    const after = await send(home, agent, wt, 'PreToolUse', second.pre);
    await send(home, agent, wt, 'PostToolUse', second.post);
    const all = await eventsUntil(hub, (a) => a.some((e) => e.session === side.id && e.kind === 'tool.after' && JSON.stringify(e.data).includes(`${tag}-two`)), 30_000); // deadline: the hub recording the second call; turns a hang into a failure
    return { agent, version: newestOf(agent), session: side.id, tag, planted, after, all };
  } finally {
    await stopHub(hub);
  }
}

const mine = (l: Lived) => l.all.filter((e) => e.session === l.session && ['tool.before', 'tool.after'].includes(e.kind));
const readings = (l: Lived | { all: Ev[] }, field: string) => l.all.filter((e) => e.kind === 'session.reading' && new RegExp(`(^|[^\\w.])${field.replaceAll('.', '\\.')}([^\\w.]|$)`).test(JSON.stringify(e.data)));

async function flagged(change: string, field: string): Promise<void> {
  for (const agent of AGENTS) {
    const l = await live(agent, change);
    const where = `${agent} ${l.version}, a live PreToolUse with ${change}`;
    expect(blocked(l.after), `${where}: the session's next guarded call is still blocked, so its holds aren't watch-only: ${shown(l.after)}`).toBe(false);
    const calls = mine(l);
    expect(calls.some((e) => JSON.stringify(e.data).includes(`${l.tag}-two`)), `${where}: the session's next call isn't recorded: ${calls.map(brief).join('; ')}`).toBe(true);
    expect(calls.filter((e) => e.verified !== false).map(brief), `${where}: the session's events are recorded verified`).toEqual([]);
    const named = readings(l, field);
    expect(named.length, `${where}: no health reading names ${field}: ${l.all.filter((e) => e.kind === 'session.reading').map(brief).join('; ')}`).toBeGreaterThan(0);
    expect(named.some((e) => JSON.stringify(e.data).includes(l.version)), `${where}: the reading naming ${field} names no version ${l.version}: ${named.map(brief).join('; ')}`).toBe(true);
  }
}

test('#47.59eef887 the hub, sent a live PreToolUse of a covered version with tool_input renamed, records the session unverified and its holds watch-only, naming tool_input, for each adapter', async () => {
  await flagged('renamed', 'tool_input');
}, 600_000); // deadline: two hubs, each one session's hooks

test('#47.59eef887 the hub, sent a live PreToolUse of a covered version with session_id removed, records the session unverified and its holds watch-only, naming session_id, for each adapter', async () => {
  await flagged('no-session', 'session_id');
}, 600_000); // deadline: two hubs, each one session's hooks

test('#47.59eef887 the hub, sent a live PreToolUse of a covered version with tool_input.command an array, records the session unverified and its holds watch-only, naming tool_input.command, for each adapter', async () => {
  await flagged('array', 'tool_input.command');
}, 600_000); // deadline: two hubs, each one session's hooks

test('#47.59eef887 the hub, sent a live PreToolUse of a covered version with an unknown hook_event_name, records the session unverified and its holds watch-only, naming hook_event_name, for each adapter', async () => {
  await flagged('unknown-hook', 'hook_event_name');
}, 600_000); // deadline: two hubs, each one session's hooks

test('#47.59eef887 the hub, sent a live PreToolUse of a covered version with an added unknown field, changes nothing: the calls are blocked as for the recorded payload and recorded verified', async () => {
  for (const agent of AGENTS) {
    for (const change of ['intact', 'extra-field']) {
      const l = await live(agent, change);
      const where = `${agent} ${l.version}, a live PreToolUse ${change}`;
      expect(blocked(l.planted), `${where}: the guarded call isn't blocked: ${shown(l.planted)}`).toBe(true);
      expect(blocked(l.after), `${where}: the session's next guarded call isn't blocked: ${shown(l.after)}`).toBe(true);
      const calls = mine(l);
      expect(calls.length, `${where}: the session's calls aren't recorded`).toBeGreaterThan(0);
      expect(calls.filter((e) => e.verified === false).map(brief), `${where}: the session's events are recorded unverified`).toEqual([]);
      for (const field of FIELDS) expect(readings(l, field).map(brief), `${where}: a health reading names ${field}`).toEqual([]);
    }
  }
}, 900_000); // deadline: four hubs, each one session's hooks

test('#47.e19749bc the hub, sent a recorded-shape Stop of a covered version with stop_hook_active removed as a live event, records the stop unverified with one health reading naming the field', async () => {
  for (const agent of AGENTS) {
    const { tmp, home } = makeHome();
    const wt = makeWorktree(join(tmp, 'wt'));
    const side = agent === 'claude-code' ? claudeSide(home, wt) : codexSide(home, wt);
    const version = newestOf(agent);
    const hub = await startHub(home);
    let all: Ev[] = [];
    try {
      await send(home, agent, wt, 'SessionStart', side.start());
      await send(home, agent, wt, 'UserPromptSubmit', side.prompt('Say done.'));
      const ran = await send(home, agent, wt, 'Stop', without(side.stop(), 'stop_hook_active'));
      expect(ran.code === 0 || ran.code === 2, `${agent} Stop: ${shown(ran)}`).toBe(true);
      all = await eventsUntil(hub, (a) => a.some((e) => e.session === side.id && e.kind === 'agent.stop') && readings({ all: a }, 'stop_hook_active').length > 0, 30_000); // deadline: the hub recording the stop and its reading; turns a hang into a failure
    } finally {
      await stopHub(hub);
    }
    const where = `${agent} ${version}, a live Stop without stop_hook_active`;
    const stops = all.filter((e) => e.session === side.id && e.kind === 'agent.stop');
    expect(stops.length, `${where}: the stop isn't recorded: ${all.filter((e) => e.session === side.id).map(brief).join('; ')}`).toBe(1);
    expect(stops[0]!.verified, `${where}: the stop is recorded verified: ${brief(stops[0]!)}`).toBe(false);
    const named = readings({ all }, 'stop_hook_active');
    expect(named.map(brief), `${where}: health shows ${named.length} readings naming stop_hook_active, not one`).toHaveLength(1);
    expect(JSON.stringify(named[0]!.data).includes(version), `${where}: the reading names no version ${version}: ${brief(named[0]!)}`).toBe(true);
  }
}, 600_000); // deadline: two hubs, each one session's hooks
