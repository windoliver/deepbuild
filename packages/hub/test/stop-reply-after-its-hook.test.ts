import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import net from 'node:net';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ulid } from '../src/wire.js';
import { approveChecks } from './approve-checks.js';
import { hookLine, recorded, reply, rows as rowsOf, send, session as sessionIn, withHub, type Hub } from './hub.js';

const SESSION = '5c1d2e3f-2929-4aaa-8bbb-cccc0000dddd';
const READER = '5c1d2e3f-2929-4aaa-8bbb-cccc0000eeee';
const LATER = '5c1d2e3f-2929-4aaa-8bbb-cccc0000ffff';
const FIRST_ISSUE = 6;
const LATER_ISSUES = [7, 8, 9, 10];

type Reply = { exit: number; stdout: string; stderr: string };
type Row = { id: string; kind: string; log_pos: number };
type Obj = Record<string, unknown>;
type Forge = Awaited<ReturnType<typeof forgeHoldingIssueReads>>;
type Scene = Awaited<ReturnType<typeof sessionWithItsAskJudged>>;

function bounded<T>(ms: number, what: string, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  // deadline: turns a hub that never answers into a failure naming what it waited for
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error(`${what} did not come within ${ms} ms`)), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function forgeHoldingIssueReads() {
  const held = new Map<number, { response: ServerResponse; dropped: boolean }>();
  let answering = false;
  const answer = (n: number) => {
    const read = held.get(n);
    if (read && !read.response.writableEnded) read.response.writeHead(404).end('{}');
  };
  const server = createServer((request, response) => {
    const n = Number(/\/issues\/(\d+)\?/.exec(request.url ?? '')?.[1]);
    if (!n || answering) return void response.writeHead(404).end('{}');
    const read = { response, dropped: false };
    response.on('close', () => { if (!response.writableEnded) read.dropped = true; });
    held.set(n, read);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('the stand-in forge has no address');
  return {
    url: `http://127.0.0.1:${address.port}`,
    heldRead: (n: number) => vi.waitFor(() => {
      const read = held.get(n);
      if (!read) throw Error(`the hub never asked the forge for issue ${n}`);
      return read;
    }, { timeout: 10_000, interval: 10 }),
    answer,
    answerAll: () => {
      answering = true;
      for (const n of held.keys()) answer(n);
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}

function heldHook(socket: string, line: string): { acknowledged: Promise<void>; answered: Promise<Reply> } {
  const sock = net.connect(socket);
  let got = '';
  let written = false;
  let acked!: () => void;
  const acknowledged = new Promise<void>((resolve) => { acked = resolve; });
  const answered = new Promise<Reply>((resolve, reject) => {
    sock.on('data', (d) => {
      got += d;
      const lines = got.split('\n');
      if (lines.length >= 2 && !written) {
        written = true;
        sock.write(line);
      }
      if (lines.length >= 3) acked();
      if (lines.length > 3) {
        sock.destroy();
        resolve(JSON.parse(lines[2]!) as Reply);
      }
    });
    sock.on('error', reject);
    sock.on('close', () => reject(Error(`the hub closed the stop's connection before its reply: ${got}`)));
  });
  answered.catch(() => undefined);
  return { acknowledged, answered };
}

const turnRows = (root: string): Row[] =>
  rowsOf<Row>(root, "SELECT id, kind, log_pos FROM events WHERE session_id = ? AND kind IN ('tool.after', 'agent.stop', 'claim.made') ORDER BY log_pos", SESSION);

async function sessionWithItsAskJudged(root: string, home: string, hub: Hub, forge: Forge, env: Record<string, string> = {}) {
  const { work, transcript, payload } = sessionIn(home, SESSION);
  writeFileSync(join(home, 'confirm'), 'confirmed\n');
  await hub.restart({ DEEP_HUB_TEST_CONFIRM: join(home, 'confirm'), DEEP_HUB_TEST_FORGE: forge.url, GH_TOKEN: '', ...env });
  await approveChecks(root, home, work);
  const socket = join(root, 'hub.sock');
  const line = (event: string, extra: Obj = {}, more: Obj = {}, id = ulid(Date.now())) => hookLine(id, event, payload(event, extra), { ppid: process.pid, ...more });
  const hook = (event: string, extra: Obj = {}) => send(socket, line(event, extra));
  let prompts = 0;
  const typed = async (text: string) => {
    const id = `p${++prompts}`;
    appendFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: id, sessionId: SESSION, message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`);
    await hook('UserPromptSubmit', { prompt: text, prompt_id: id });
  };
  const edit = { tool_name: 'Edit', tool_input: { file_path: join(work, 'header.test.ts'), old_string: 'a', new_string: 'b' } };
  const read = { tool_name: 'Read', tool_input: { file_path: join(work, 'header.test.ts') } };
  await hook('SessionStart', { source: 'startup' });
  return {
    socket, line, hook, typed,
    edit: () => ({ ...edit, tool_use_id: `toolu_edit_${prompts}` }),
    read: () => ({ ...read, tool_use_id: `toolu_read_${prompts}` }),
    editDone: (call: Obj) => ({ ...call, tool_response: { filePath: join(work, 'header.test.ts') } }),
    readDone: (call: Obj) => ({ ...call, tool_response: { type: 'text' } }),
  };
}

async function stopBehindTheReplayAfterTheRunningOne(root: string, home: string, forge: Forge, s: Scene, late: string[], whileItRuns: () => Promise<void> = async () => undefined): Promise<Reply> {
  const spool = join(root, 'spool');
  const file = join(spool, 'spool.jsonl');
  const issuePrompt = (session: string, n: number) => hookLine(ulid(Date.now()), 'UserPromptSubmit', { session_id: session, cwd: home, hook_event_name: 'UserPromptSubmit', prompt: `Fix https://github.com/fixture-29/widgets/issues/${n}` }, { ppid: process.pid });
  mkdirSync(spool, { recursive: true, mode: 0o700 });
  writeFileSync(file, issuePrompt(READER, FIRST_ISSUE), { mode: 0o600 });
  await send(s.socket, hookLine(ulid(Date.now()), 'PreToolUse', { session_id: READER, cwd: home, hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: join(home, 'notes.md') }, tool_use_id: 'toolu_reader' }, { ppid: process.pid }));
  const running = await forge.heldRead(FIRST_ISSUE);
  writeFileSync(file, [...LATER_ISSUES.map((n) => issuePrompt(LATER, n)), ...late].join(''), { mode: 0o600 });
  await whileItRuns();
  const stop = heldHook(s.socket, s.line('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' }, {}, ulid(Date.now() + 1)));
  await bounded(5_000, "the stop's acknowledgement", stop.acknowledged);
  expect(running.dropped, 'the replay running when the stop came is still held in its issue read once the stop is acknowledged').toBe(false);
  forge.answer(FIRST_ISSUE);
  await forge.heldRead(LATER_ISSUES[0]!);
  void stop.answered.then(forge.answerAll, () => undefined);
  return bounded(30_000, "the stop's reply", stop.answered);
}

const req = (id: string, text: string): Obj => ({ id, text, source_line: 'ask#L1', refuted_by: `a run where ${text} does not hold`, check: null, on_base: 'fails', asserts: [], depth: 'unit', oracle: 'code', near_misses: [] });
const draft = (ask: string, requirements: Obj[]) => ({ ask, requirements, deliverables: ['src/auth.ts'], budget: null });
const lockedCount = (root: string) => rowsOf<{ n: number }>(root, "SELECT count(*) AS n FROM events WHERE session_id = ? AND kind = 'definition.locked'", SESSION)[0]!.n;

describe("a stop's reply, while live order holds the stop's own hook behind the replay after the running one", () => {
  it("logs the turn's one claim after its stop when the turn's edit is already in the record", async () => {
    const forge = await forgeHoldingIssueReads();
    try {
      await withHub(async (root, home, hub) => {
        const s = await sessionWithItsAskJudged(root, home, hub, forge);
        await s.typed('Fix the header test.');
        const edit = s.edit(), read = s.read();
        await s.hook('PreToolUse', edit);
        await s.hook('PostToolUse', s.editDone(edit));
        await s.hook('PreToolUse', read);
        expect(await recorded(root, SESSION, 'tool.after', 1), 'the edit is in the record before the stop').toBe(1);
        expect(await recorded(root, SESSION, 'tool.before', 2), 'the read started before the stop').toBe(2);
        const late = s.line('PostToolUse', s.readDone(read), { late: true });
        await stopBehindTheReplayAfterTheRunningOne(root, home, forge, s, [late]);
        expect(await recorded(root, SESSION, 'agent.stop', 1), 'the stop is in the record').toBe(1);
        const rows = turnRows(root);
        const stop = rows.find((r) => r.kind === 'agent.stop')!;
        expect(rows.filter((r) => r.kind === 'claim.made').map((r) => r.log_pos > stop.log_pos), `the turn has one claim, logged after its stop: ${JSON.stringify(rows)}`).toEqual([true]);
      });
    } finally {
      await forge.close();
    }
  }, 90_000);

  it("judges the stop in its own reply when the turn's edit is still spooled behind the running replay too", async () => {
    const forge = await forgeHoldingIssueReads();
    try {
      await withHub(async (root, home, hub) => {
        const s = await sessionWithItsAskJudged(root, home, hub, forge);
        await s.typed('Fix the header test.');
        const edit = s.edit();
        await s.hook('PreToolUse', edit);
        expect(await recorded(root, SESSION, 'tool.before', 1), 'the edit started before the stop').toBe(1);
        const late = s.line('PostToolUse', s.editDone(edit), { late: true });
        const stopped = await stopBehindTheReplayAfterTheRunningOne(root, home, forge, s, [late]);
        expect(await recorded(root, SESSION, 'agent.stop', 1), 'the stop is in the record').toBe(1);
        const rows = turnRows(root);
        expect(stopped.stdout, `the stop of a turn that did work is judged in its reply, which carries its verdict line: ${JSON.stringify({ stopped, rows })}`).toMatch(/"systemMessage":"(?!DeepBuild hasn't judged this stop yet)/);
      });
    } finally {
      await forge.close();
    }
  }, 90_000);

  it('sends a stop whose turn worked no no-work send-back read from the stop before it', async () => {
    const forge = await forgeHoldingIssueReads();
    try {
      await withHub(async (root, home, hub) => {
        const first = 'support refresh tokens', second = 'add a rate limit to the login route';
        writeFileSync(join(home, 'drafts.json'), JSON.stringify({ drafts: [draft(first, [req('R1', 'a refresh token is accepted')]), draft(second, [req('R1', 'five attempts a minute')])] }));
        const s = await sessionWithItsAskJudged(root, home, hub, forge, { DEEP_HUB_TEST_DRAFTS: join(home, 'drafts.json') });
        await s.typed(first);
        await vi.waitFor(() => expect(lockedCount(root), 'the first ask is locked before its stop').toBe(1), { timeout: 30_000, interval: 100 });
        const idle = await bounded(30_000, "the no-work stop's reply", reply(s.socket, s.line('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' })));
        expect(idle.stdout, 'the turn that did no work is sent back for it, in the words a no-work send-back says').toMatch(/this stop did no work/);
        await s.typed(second);
        await vi.waitFor(() => expect(lockedCount(root), 'the second ask is locked before its stop').toBe(2), { timeout: 30_000, interval: 100 });
        const edit = s.edit(), read = s.read();
        await s.hook('PreToolUse', edit);
        await s.hook('PostToolUse', s.editDone(edit));
        await s.hook('PreToolUse', read);
        expect(await recorded(root, SESSION, 'tool.after', 1), 'the edit is in the record before the stop').toBe(1);
        const late = s.line('PostToolUse', s.readDone(read), { late: true });
        const stopped = await stopBehindTheReplayAfterTheRunningOne(root, home, forge, s, [late]);
        expect(await recorded(root, SESSION, 'agent.stop', 2), 'both stops are in the record').toBe(2);
        const rows = turnRows(root);
        expect(stopped.stdout, `the stop of a turn that edited is no no-work stop: ${JSON.stringify({ stopped, rows })}`).not.toMatch(/this stop did no work/);
      });
    } finally {
      await forge.close();
    }
  }, 120_000);

  it("tells the agent at its hold's end that its stop isn't judged yet while its hook is still behind the replay, and claims the turn once the hook is in", async () => {
    const forge = await forgeHoldingIssueReads();
    try {
      await withHub(async (root, home, hub) => {
        const s = await sessionWithItsAskJudged(root, home, hub, forge, { DEEP_HUB_TEST_STOP_HOLD_MS: '2500' });
        await s.typed('Fix the header test.');
        const edit = s.edit(), read = s.read();
        await s.hook('PreToolUse', edit);
        await s.hook('PostToolUse', s.editDone(edit));
        await s.hook('PreToolUse', read);
        expect(await recorded(root, SESSION, 'tool.after', 1), 'the edit is in the record before the stop').toBe(1);
        const late = s.line('PostToolUse', s.readDone(read), { late: true });
        const stopped = await stopBehindTheReplayAfterTheRunningOne(root, home, forge, s, [late]);
        expect(stopped.stdout, `the reply at the hold's end says the stop isn't judged yet: ${JSON.stringify(stopped)}`).toMatch(/DeepBuild hasn't judged this stop yet/);
        await vi.waitFor(() => {
          const rows = turnRows(root);
          const stop = rows.find((r) => r.kind === 'agent.stop');
          expect(stop && rows.filter((r) => r.kind === 'claim.made').map((r) => r.log_pos > stop.log_pos), `the turn's one claim is made once its stop is in the record: ${JSON.stringify(rows)}`).toEqual([true]);
        }, { timeout: 30_000, interval: 100 });
      });
    } finally {
      await forge.close();
    }
  }, 90_000);

  it("judges the stop in its reply, its one claim after it, when the stop's hook is chained behind the session's own call waiting on the running replay", async () => {
    const forge = await forgeHoldingIssueReads();
    try {
      await withHub(async (root, home, hub) => {
        const s = await sessionWithItsAskJudged(root, home, hub, forge);
        await s.typed('Fix the header test.');
        const edit = s.edit();
        await s.hook('PreToolUse', edit);
        expect(await recorded(root, SESSION, 'tool.before', 1), 'the edit started before the stop').toBe(1);
        const stopped = await stopBehindTheReplayAfterTheRunningOne(root, home, forge, s, [], async () => { await s.hook('PostToolUse', s.editDone(edit)); });
        expect(await recorded(root, SESSION, 'agent.stop', 1), 'the stop is in the record').toBe(1);
        const rows = turnRows(root);
        const stop = rows.find((r) => r.kind === 'agent.stop')!;
        expect([stopped.stdout, rows.filter((r) => r.kind === 'claim.made').map((r) => r.log_pos > stop.log_pos)], `the chained stop carries its verdict line and its turn's one claim is logged after it: ${JSON.stringify(rows)}`).toEqual([expect.stringMatching(/"systemMessage":"(?!DeepBuild hasn't judged this stop yet)/), [true]]);
      });
    } finally {
      await forge.close();
    }
  }, 90_000);
});
