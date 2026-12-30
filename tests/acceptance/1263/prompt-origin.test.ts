import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { hookLine, reply, send, session, withHub } from '../../../packages/hub/test/hub.ts';

type Row = Record<string, unknown>;
type Out = { exit: number; stdout: string; stderr: string };

const AC2 = '#1263.19b14762';
const AC4 = '#1263.592bb1e3';
const STATUS = 'all done?';
const PEER_SOCKET = 'uds:/tmp/cc-socks/41213.sock';
const FACTS = join(import.meta.dirname, '..', '..', '..', 'adapters', 'claude-code.facts.json');

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulid(): string {
  let t = Date.now();
  let time = '';
  for (let i = 0; i < 10; i++) { time = B32[t % 32]! + time; t = Math.floor(t / 32); }
  return time + [...randomBytes(16)].map((b) => B32[b % 32]!).join('');
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)); // deadline: only paces waitFor's poll, which its clock bounds
async function waitFor<T>(probe: () => T | undefined, ms = 15_000): Promise<T | undefined> {
  for (const end = Date.now() + ms; Date.now() < end;) {
    const got = probe();
    if (got !== undefined) return got;
    // deadline: paces the poll for the record, which the loop's clock bounds to ms
    await sleep(100);
  }
  return probe();
}
function query(root: string, sql: string, ...params: string[]): Row[] {
  const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
  try { return db.prepare(sql).all(...params) as Row[]; } finally { db.close(); }
}
const recordedOrigin = (root: string, hook: string): string | undefined => {
  const [row] = query(root, `SELECT json_extract(data, '$.from') AS f FROM events WHERE id = ? AND kind = 'user.ask'`, hook);
  return row ? String(row.f ?? 'null') : undefined;
};
const personAsks = (root: string, sessionId: string): number =>
  query(root, `SELECT 1 FROM events WHERE kind = 'user.ask' AND session_id = ? AND json_extract(data, '$.from') = 'person'`, sessionId).length;
const blockReason = (out: Out): string | undefined => {
  if (!out.stdout) return undefined;
  const parsed = JSON.parse(out.stdout) as Row;
  return parsed.decision === 'block' ? String(parsed.reason ?? '') : undefined;
};

function claudeCodeSession(root: string, home: string) {
  const id = randomUUID();
  const s = session(home, id);
  const socket = join(root, 'hub.sock');
  const append = (entry: Row) => appendFileSync(s.transcript, `${JSON.stringify({ ...entry, sessionId: id, timestamp: new Date().toISOString(), cwd: s.work, version: '2.1.308' })}\n`);
  const line = (hook: string, event: string, extra: Row) => hookLine(hook, event, s.payload(event, extra), { ppid: process.pid });
  return {
    id,
    started: () => send(socket, line(ulid(), 'SessionStart', { source: 'startup' })),
    prompted: async (text: string, promptId: string) => {
      const hook = ulid();
      const out = await reply(socket, line(hook, 'UserPromptSubmit', { prompt: text, prompt_id: promptId, permission_mode: 'default' }));
      return { hook, out };
    },
    queuedThenTaken: (content: string) => {
      append({ type: 'queue-operation', operation: 'enqueue', content });
      append({ type: 'queue-operation', operation: 'dequeue' });
    },
    scheduledFire: (prompt: string) => append({ type: 'system', subtype: 'scheduled_task_fire', content: 'Running scheduled task (Dec 26 9:56pm)', isMeta: false, uuid: randomUUID(), taskId: '1d147937', cron: '*/1 * * * *', prompt }),
    scheduledEntry: (text: string, promptId: string) => append({ type: 'user', uuid: randomUUID(), promptId, isMeta: true, promptSource: 'system', queueSkipSlashCommands: true, scheduledTaskId: '1d147937', turnOrigin: 'scheduled', queuePriority: 'later', queueSkipAttachments: true, message: { role: 'user', content: text } }),
    peerEntry: (wrapped: string, promptId: string) => append({ type: 'user', uuid: randomUUID(), promptId, isMeta: true, promptSource: 'system', queueSkipSlashCommands: true, queueSkipAttachments: true, turnOrigin: 'peer', origin: { kind: 'peer', from: PEER_SOCKET, hostInjected: true }, message: { role: 'user', content: `Another Claude session sent a message:\n${wrapped}` } }),
  };
}
const peerMessage = (text: string): string => `<cross-session-message from="${PEER_SOCKET}" from-name="work-12" from-mode="prompting">\n${text}\n</cross-session-message>`;

function stringsWithPaths(value: unknown, path: string[] = []): { path: string; text: string }[] {
  if (typeof value === 'string') return [{ path: path.join('.'), text: value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => stringsWithPaths(v, [...path, String(i)]));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => stringsWithPaths(v, [...path, k]));
  return [];
}

describe(`AC2 ${AC2} a status question typed in Claude Code is answered from the record and recorded as yours, an automatic one is not`, () => {
  it('a typed "all done?" whose transcript entry is not written at its prompt hook is blocked with the record\'s answer and recorded as user.ask from person', async () => {
    await withHub(async (root, home) => {
      const s = claudeCodeSession(root, home);
      expect(await s.started()).toContain('"ack"');
      const { hook, out } = await s.prompted(STATUS, `typed-${randomUUID()}`);
      expect(out.exit, out.stderr).toBe(0);
      const reason = blockReason(out);
      expect(reason, `the typed "${STATUS}" with no transcript entry yet went on to the model: ${out.stdout}`).toBeDefined();
      expect(reason, 'the answer comes from the record and names the session').toContain(`session ${s.id.slice(0, 8)}`);
      const from = await waitFor(() => recordedOrigin(root, hook));
      expect(from, `the blocked prompt "${STATUS}" is recorded as user.ask from person`).toBe('person');
    });
  }, 90_000);

  it('an "all done?" another session sent, whose automatic queue entry the transcript shows before its hook, reaches the model unchanged and is not recorded as yours', async () => {
    await withHub(async (root, home) => {
      const s = claudeCodeSession(root, home);
      expect(await s.started()).toContain('"ack"');
      const promptId = `peer-${randomUUID()}`;
      s.queuedThenTaken(peerMessage(STATUS));
      const { hook, out } = await s.prompted(STATUS, promptId);
      expect(out.exit, out.stderr).toBe(0);
      expect(blockReason(out), `the automatic prompt "${STATUS}" from another session was answered from the record`).toBeUndefined();
      s.peerEntry(peerMessage(STATUS), promptId);
      const from = await waitFor(() => { const f = recordedOrigin(root, hook); return f === undefined || f === 'null' ? undefined : f; });
      expect(from, `the automatic prompt "${STATUS}" is recorded from another session`).toBe('session');
      expect(personAsks(root, s.id), 'no prompt of this session is recorded as yours').toBe(0);
    });
  }, 90_000);
});

describe(`AC4 ${AC4} a scheduled "all done?" reaches the model unchanged and is never recorded as yours`, () => {
  it("Claude Code's facts record for 2.1.308 whether a scheduled /loop tick's transcript entry is written before or after its UserPromptSubmit hooks", () => {
    const facts = JSON.parse(readFileSync(FACTS, 'utf8')) as unknown;
    const named = stringsWithPaths(facts).filter(({ path, text }) => {
      const where = `${path} ${text}`;
      return /scheduled|\/loop/i.test(where) && /UserPromptSubmit/.test(where) && /\b(before|after)\b/i.test(text) && /2\.1\.308/.test(where) && /entry|entries/i.test(where);
    });
    expect(named.map((n) => n.path), 'a fact on a /loop tick\'s transcript entry and its UserPromptSubmit hooks, for 2.1.308').not.toEqual([]);
  });

  it('a scheduled "all done?" whose transcript entry is written after its prompt hook returns reaches the model unchanged and is recorded as scheduled', async () => {
    await withHub(async (root, home) => {
      const s = claudeCodeSession(root, home);
      expect(await s.started()).toContain('"ack"');
      const promptId = `tick-${randomUUID()}`;
      s.queuedThenTaken(STATUS);
      s.scheduledFire(STATUS);
      const { hook, out } = await s.prompted(STATUS, promptId);
      expect(out.exit, out.stderr).toBe(0);
      expect(blockReason(out), `the scheduled prompt "${STATUS}" (prompt_id ${promptId}) was answered from the record, read as yours`).toBeUndefined();
      s.scheduledEntry(STATUS, promptId);
      const from = await waitFor(() => { const f = recordedOrigin(root, hook); return f === undefined || f === 'null' ? undefined : f; });
      expect(from, `the scheduled prompt "${STATUS}" (prompt_id ${promptId}) is recorded as scheduled, never as yours`).toBe('scheduled');
      expect(personAsks(root, s.id), `the scheduled prompt "${STATUS}" is never recorded as yours`).toBe(0);
    });
  }, 90_000);

  it('a scheduled "all done?" whose transcript entry is written before its prompt hook reaches the model unchanged and is recorded as scheduled', async () => {
    await withHub(async (root, home) => {
      const s = claudeCodeSession(root, home);
      expect(await s.started()).toContain('"ack"');
      const promptId = `tick-${randomUUID()}`;
      s.queuedThenTaken(STATUS);
      s.scheduledFire(STATUS);
      s.scheduledEntry(STATUS, promptId);
      const { hook, out } = await s.prompted(STATUS, promptId);
      expect(out.exit, out.stderr).toBe(0);
      expect(blockReason(out), `the scheduled prompt "${STATUS}" (prompt_id ${promptId}) was answered from the record, read as yours`).toBeUndefined();
      const from = await waitFor(() => { const f = recordedOrigin(root, hook); return f === undefined || f === 'null' ? undefined : f; });
      expect(from, `the scheduled prompt "${STATUS}" (prompt_id ${promptId}) is recorded as scheduled, never as yours`).toBe('scheduled');
      expect(personAsks(root, s.id), `the scheduled prompt "${STATUS}" is never recorded as yours`).toBe(0);
    });
  }, 90_000);
});
