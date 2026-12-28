import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, mcp, send, withHub, type Hub } from './hub.js';

type Obj = Record<string, any>;
const SESSION = '5d4c3b2a-2929-4929-8929-292929292929';
const HANDLE = `session:${SESSION.replace(/[^0-9A-Za-z]/g, '')}`;
const AUTH = 'make the auth middleware reject expired tokens';
const RESET = 'send a password reset email when a user asks for one';
const CHECK = '.deepbuild/checks/expired.sh';
const WATCH = 'bw29deferred';
const WATCH_MS = 8000;
const VERSIONS = (JSON.parse(readFileSync(fileURLToPath(new URL('../../../adapters/claude-code.facts.json', import.meta.url)), 'utf8')) as { versions: string[] }).versions;
const req = (text: string, o: Obj = {}): Obj => ({ id: 'R1', text, source_line: 'ask#L1', refuted_by: `a run where ${text} does not hold`, check: null, on_base: 'fails', asserts: [], depth: 'unit', oracle: 'code', near_misses: [], ...o });

function world(home: string, drafts: Obj[]) {
  const work = join(home, 'work');
  mkdirSync(join(work, '.deepbuild', 'checks'), { recursive: true });
  mkdirSync(join(work, 'src'), { recursive: true });
  writeFileSync(join(work, 'src', 'auth.ts'), 'export const fresh = (exp: number) => exp > 0;\n');
  writeFileSync(join(work, 'src', 'users.ts'), 'export const user = (id: string) => ({ id });\n');
  writeFileSync(join(work, CHECK), '#!/bin/sh\ngrep -q Date.now src/auth.ts\n', { mode: 0o755 });
  writeFileSync(join(work, '.deepbuild', 'done.yaml'), 'checks:\n  unit: { type: command, run: "true" }\n');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=T', '-c', 'user.email=t@example.test', ...args], { cwd: work, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  const projects = join(home, '.claude', 'projects', work.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(projects, { recursive: true });
  const transcript = join(projects, `${SESSION}.jsonl`);
  writeFileSync(transcript, '');
  writeFileSync(join(home, 'drafts.json'), JSON.stringify({ drafts }));
  writeFileSync(join(home, 'work.json'), JSON.stringify({ readings: [] }));
  writeFileSync(join(home, 'confirm'), 'confirmed\n');
  writeFileSync(join(home, '.claude.json'), JSON.stringify({ projects: { [work]: { hasTrustDialogAccepted: true } } }));
  return { work, transcript, git, env: { DEEP_HUB_TEST_DRAFTS: join(home, 'drafts.json'), DEEP_HUB_TEST_WORK: join(home, 'work.json'), DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') } };
}

function agent(root: string, home: string, w: ReturnType<typeof world>) {
  let prompt = '';
  let calls = 0;
  const entry = (line: Obj) => appendFileSync(w.transcript, `${JSON.stringify({ isSidechain: false, ...line, uuid: ulid(Date.now()), timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', sessionId: SESSION, cwd: w.work, version: VERSIONS[VERSIONS.length - 1], gitBranch: 'main' })}\n`);
  const hook = (event: string, extra: Obj = {}) => send(join(root, 'hub.sock'), hookLine(ulid(Date.now()), event, { session_id: SESSION, transcript_path: w.transcript, cwd: w.work, hook_event_name: event, permission_mode: 'default', ...(prompt ? { prompt_id: prompt } : {}), ...extra }, { ppid: process.pid }));
  const said = (text: string, entryOf: Obj) => {
    prompt = ulid(Date.now());
    entry({ type: 'user', promptId: prompt, message: { role: 'user', content: text }, ...entryOf });
    return hook('UserPromptSubmit', { prompt: text });
  };
  const call = async (tool_name: string, tool_input: Obj, tool_response: unknown, effect: () => Promise<unknown> | unknown = () => undefined) => {
    const tool_use_id = `toolu_29deferred${++calls}`;
    entry({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_29deferred${calls}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: tool_use_id, name: tool_name, input: tool_input }], stop_reason: 'tool_use', usage: { input_tokens: 2, output_tokens: 10 } } });
    await hook('PreToolUse', { tool_name, tool_input, tool_use_id });
    const response = (await effect()) ?? tool_response;
    entry({ type: 'user', promptId: prompt, message: { role: 'user', content: [{ tool_use_id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await hook('PostToolUse', { tool_name, tool_input, tool_use_id, tool_response: response, duration_ms: 40 });
    return response;
  };
  const deep = async (tool: string, args: Obj): Promise<Obj> => {
    const tools = mcp(home, w.work, false);
    try {
      await tools.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: VERSIONS[VERSIONS.length - 1] } });
      const reply = await tools.call(tool, args);
      if (reply.isError) throw Error(`BLOCKED: ${tool} must answer: ${JSON.stringify(reply.value)}`);
      return reply.value;
    } finally {
      tools.close();
    }
  };
  return {
    start: () => hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' }),
    typed: (text: string) => said(text, { origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' }),
    woken: () => said(`<task-notification>\n<task-id>${WATCH}</task-id>\n<summary>Monitor event: "the build log"</summary>\n<event>built</event>\n</task-notification>`, { isMeta: true, promptSource: 'system', turnOrigin: 'task_notification' }),
    watched: () => call('Monitor', { command: 'tail -F build.log', description: 'the build log', timeout_ms: WATCH_MS }, { taskId: WATCH, timeoutMs: WATCH_MS, persistent: false }),
    edit: (file: string, from: string, to: string) => call('Edit', { file_path: join(w.work, file), old_string: from, new_string: to, replace_all: false }, { filePath: join(w.work, file), oldString: from, newString: to, replaceAll: false, structuredPatch: [], userModified: false }, () => { writeFileSync(join(w.work, file), readFileSync(join(w.work, file), 'utf8').replace(from, to)); }),
    commit: (message: string) => call('Bash', { command: `git commit -am '${message}'`, description: 'Commit' }, { stdout: '', stderr: '', interrupted: false, isImage: false }, () => { w.git('commit', '-qam', message); }),
    claimed: (task_ref: string) => call('mcp__deep__deep_claim', { task_ref }, null, async () => [{ type: 'text', text: JSON.stringify(await deep('deep_claim', { task_ref, attempt: null, commit: null, scope: 'session', predictions: null })) }]),
    ran: (claim: string) => call('mcp__deep__deep_run', { check: 'all', claim }, null, async () => [{ type: 'text', text: JSON.stringify(await deep('deep_run', { check: 'all', claim })) }]),
    stop: (words: string) => {
      entry({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_29stop${++calls}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: words }], stop_reason: 'end_turn', usage: { input_tokens: 2, output_tokens: 10 } } });
      return hook('Stop', { stop_hook_active: false, last_assistant_message: words });
    },
  };
}

function ledger(root: string) {
  const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
  const events = (kind: string) => (db.prepare('SELECT id, subject, data FROM events WHERE kind = ? ORDER BY log_pos').all(kind) as { id: string; subject: string | null; data: string }[]).map((r) => ({ ...(JSON.parse(r.data) as Obj), id: r.id, subject: r.subject }));
  const settle = async (ready: () => boolean, ms: number) => {
    // deadline: paces the poll of the record, bounded by the loop's clock
    for (const until = Date.now() + ms; Date.now() < until && !ready(); await new Promise((r) => setTimeout(r, 250)));
  };
  const claimsOn = (task: string) => events('claim.made').filter((e) => e.task_ref === task).map((e) => `claim:${e.id}`);
  const locked = (task: string) => events('definition.locked').some((e) => e.task_ref === task);
  const ended = () => events('session.reading').some((e) => String(e.reading).startsWith('Its monitor'));
  const runs = (claim: string, check: string) => events('run.started').filter((e) => e.claim === claim && e.check === check);
  const judged = (claim: string) => events('verdict.made').some((e) => e.subject === claim || e.claim === claim);
  return { db, settle, claimsOn, locked, ended, runs, judged };
}

async function scene(drafts: Obj[], body: (s: ReturnType<typeof agent>, l: ReturnType<typeof ledger>, w: ReturnType<typeof world>) => Promise<void>): Promise<void> {
  await withHub(async (root, home, hub: Hub) => {
    const w = world(home, drafts);
    await hub.restart(w.env);
    const s = agent(root, home, w);
    const l = ledger(root);
    try {
      await s.start();
      await body(s, l, w);
    } finally {
      l.db.close();
    }
  });
}

describe("stops a monitor's watch holds are claimed once it ends (#29)", () => {
  it("claims each of two held stops' own asks once, though the second stop came while the first still waited", () => scene([
    { ask: AUTH, requirements: [req('expired tokens are rejected')], deliverables: ['src/auth.ts'], budget: null },
    { ask: RESET, requirements: [req('a reset email is sent')], deliverables: ['src/users.ts'], budget: null },
  ], async (s, l) => {
    await s.typed(AUTH);
    await l.settle(() => l.locked(`${HANDLE}#0`), 30_000);
    await s.watched();
    await s.edit('src/auth.ts', 'exp > 0', 'exp * 1000 > Date.now()');
    await s.stop('Expired tokens are rejected now.');
    await s.typed(RESET);
    await l.settle(() => l.locked(`${HANDLE}#1`), 30_000);
    await s.edit('src/users.ts', '({ id })', '({ id, reset: true })');
    await s.stop('Reset emails go out now.');
    await l.settle(() => l.ended() && l.claimsOn(`${HANDLE}#1`).length > 0, WATCH_MS + 60_000);
    expect(l.claimsOn(`${HANDLE}#0`), "the first held stop's turn was opened for its ask, so once the watch ends that ask is claimed once").toHaveLength(1);
    expect(l.claimsOn(`${HANDLE}#1`), "the second held stop's turn was opened for its ask, so once the watch ends that ask is claimed once").toHaveLength(1);
  }), 180_000);

  it("judges a deep_claim's claim once on its locked check, and a woken stop with nothing changed stands on it, when deep_run ran it between two held stops", () => scene([
    { ask: AUTH, requirements: [req('expired tokens are rejected', { check: CHECK })], deliverables: ['src/auth.ts'], budget: null },
  ], async (s, l) => {
    const task = `${HANDLE}#0`;
    await s.typed(AUTH);
    await l.settle(() => l.locked(task), 30_000);
    await s.watched();
    await s.edit('src/auth.ts', 'exp > 0', 'exp * 1000 > Date.now()');
    await s.commit('Reject expired tokens');
    await s.claimed(task);
    const [handle] = l.claimsOn(task);
    await s.stop('Done.');
    await s.woken();
    await s.ran(handle!);
    await s.stop('Still done.');
    await l.settle(() => l.ended() && l.judged(handle!) && l.runs(handle!, CHECK).length > 0, WATCH_MS + 60_000);
    expect(l.runs(handle!, CHECK), `${handle} is judged once on ${task}'s locked definition, so its check ${CHECK} runs for it once`).toHaveLength(1);
    expect(l.claimsOn(task), `nothing changed since ${handle}, so the woken turn's stop stands on it and makes no claim of its own`).toEqual([handle]);
  }), 180_000);
});
