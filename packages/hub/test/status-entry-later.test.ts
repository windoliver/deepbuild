import { spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, recorded, reply, send, session, withHub } from './hub.js';

const procs: ChildProcess[] = [];
afterAll(() => { for (const p of procs) p.kill('SIGTERM'); });

function claudeStandIn(): ChildProcess {
  const claude = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  procs.push(claude);
  return claude;
}

async function typedWithEntryAfterItsHook(root: string, id: string, s: ReturnType<typeof session>, ppid: number): Promise<void> {
  const sock = join(root, 'hub.sock');
  await send(sock, hookLine(ulid(Date.now()), 'SessionStart', s.payload('SessionStart', { source: 'startup' }), { ppid }));
  await reply(sock, hookLine(ulid(Date.now()), 'UserPromptSubmit', s.payload('UserPromptSubmit', { prompt: 'Fix the header test.', prompt_id: 'p-task' }), { ppid }));
  appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', promptId: 'p-task', sessionId: id, message: { role: 'user', content: 'Fix the header test.' }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human', uuid: 'task-1' })}\n`);
  expect(await recorded(root, id, 'user.ask', 1)).toBe(1);
}

function askOrigins(root: string, id: string): string[] {
  const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
  try {
    return (db.prepare("SELECT json_extract(data, '$.from') AS f FROM events WHERE kind = 'user.ask' AND session_id = ? AND json_extract(data, '$.text') = 'all done?'").all(id) as { f: string }[]).map((r) => r.f);
  } finally { db.close(); }
}

describe('a Claude Code status question whose transcript entry is written only after its prompt hook', () => {
  it('typed by you is answered from the record, blocking the prompt, and recorded as yours', async () => {
    const claude = claudeStandIn();
    const id = '8d5e6f7a-1263-4222-8333-444455556666';
    await withHub(async (root, home) => {
      const s = session(home, id);
      const sock = join(root, 'hub.sock');
      await typedWithEntryAfterItsHook(root, id, s, claude.pid!);
      const answer = await reply(sock, hookLine(ulid(Date.now()), 'UserPromptSubmit', s.payload('UserPromptSubmit', { prompt: 'all done?', prompt_id: 'p-typed' }), { ppid: claude.pid }));
      expect(answer.stdout, 'the question is answered in the model\'s place').toContain('"decision":"block"');
      expect(await recorded(root, id, 'user.ask', 2)).toBe(2);
      expect(askOrigins(root, id)).toEqual(['person']);
    });
  }, 60_000);

  it('fired by a scheduled task goes on to the model and is never recorded as yours', async () => {
    const claude = claudeStandIn();
    const id = '9e6f7a8b-1263-4222-8333-444455556666';
    await withHub(async (root, home) => {
      const s = session(home, id);
      const entry = (line: object) => appendFileSync(s.transcript, `${JSON.stringify(line)}\n`);
      const sock = join(root, 'hub.sock');
      await typedWithEntryAfterItsHook(root, id, s, claude.pid!);
      entry({ type: 'system', subtype: 'scheduled_task_fire', content: 'Running scheduled task', isMeta: false, sessionId: id, uuid: 'fire-1' });
      entry({ type: 'queue-operation', operation: 'enqueue', sessionId: id, content: 'all done?' });
      entry({ type: 'queue-operation', operation: 'dequeue', sessionId: id });
      const answer = await reply(sock, hookLine(ulid(Date.now()), 'UserPromptSubmit', s.payload('UserPromptSubmit', { prompt: 'all done?', prompt_id: 'p-tick' }), { ppid: claude.pid }));
      entry({ type: 'user', promptId: 'p-tick', sessionId: id, message: { role: 'user', content: 'all done?' }, isMeta: true, parentUuid: 'fire-1', uuid: 'tick-1', turnOrigin: 'scheduled' });
      expect(answer.stdout, 'the scheduled question reaches the model unchanged').not.toContain('"decision":"block"');
      expect(await recorded(root, id, 'user.ask', 2)).toBe(2);
      expect(askOrigins(root, id)).toEqual(['scheduled']);
    });
  }, 60_000);

  it('unplaced in a session whose earlier prompt had its entry before its hook, that hook replayed from the spool, goes on to the model and is never recorded as yours', async () => {
    const claude = claudeStandIn();
    const id = 'af7a8b9c-1263-4222-8333-444455556666';
    await withHub(async (root, home) => {
      const s = session(home, id);
      const sock = join(root, 'hub.sock');
      await send(sock, hookLine(ulid(Date.now()), 'SessionStart', s.payload('SessionStart', { source: 'startup' }), { ppid: claude.pid }));
      appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', promptId: 'p-first', sessionId: id, timestamp: new Date().toISOString(), message: { role: 'user', content: 'Fix the header test.' }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human', uuid: 'first-1' })}\n`);
      await new Promise((r) => setTimeout(r, 20));
      mkdirSync(join(root, 'spool'), { recursive: true });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), hookLine(ulid(Date.now()), 'UserPromptSubmit', s.payload('UserPromptSubmit', { prompt: 'Fix the header test.', prompt_id: 'p-first' }), { ppid: claude.pid }));
      const answer = await reply(sock, hookLine(ulid(Date.now()), 'UserPromptSubmit', s.payload('UserPromptSubmit', { prompt: 'all done?', prompt_id: 'p-unplaced' }), { ppid: claude.pid }));
      expect(answer.stdout, 'the unplaced question reaches the model unchanged').not.toContain('"decision":"block"');
      expect(await recorded(root, id, 'user.ask', 2)).toBe(2);
      expect(askOrigins(root, id)).not.toContain('person');
    });
  }, 60_000);
});
