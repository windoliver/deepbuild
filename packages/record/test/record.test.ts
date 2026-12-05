// Regression tests for the record (#14) beyond its acceptance suite: each one failed on the program it names.
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixtures } from '@deepbuild/contracts';
import type { JsonValue } from '@deepbuild/contracts';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord, openRecordReader, readSince, testStorage, writerGeneration } from '../src/index.js';
import type { Connection, EventInput, RecordStore } from '../src/index.js';

const T0 = 1_760_013_451_000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let counter = 0n;
function ulidAt(ms: number): string {
  let s = '';
  let value = (BigInt(ms) << 80n) | counter++;
  for (let i = 0; i < 26; i++) { s = CROCKFORD[Number(value & 31n)] + s; value >>= 5n; }
  return s;
}
const seqAt = (ms: number): string => `${BigInt(ms) * 1_000_000n}`;
const hook = (session: string): Connection => ({ writer: 'hook', actor: 'you', scope: 'you', session });
const data = (kind: string, index = 0): JsonValue => (fixtures(`${kind}@1`)[index] as { data: JsonValue }).data;
const event = (kind: string, at: number, seq: string | undefined, patch: Record<string, JsonValue> = {}, index = 0): EventInput => ({
  v: 1, id: ulidAt(at), kind, ts: at, ...(seq === undefined ? {} : { seq }), data: { ...(data(kind, index) as Record<string, JsonValue>), ...patch },
});
const fx = (kind: string): Record<string, JsonValue> => fixtures(`${kind}@1`)[0] as Record<string, JsonValue>;
const app = (session: string): Connection => ({ writer: 'app', actor: 'you', scope: 'you', session });
const mcp = (session: string): Connection => ({ writer: 'mcp:claude', actor: 'agent', scope: 'you', session });
const core = (session: string): Connection => ({ writer: 'core', actor: 'you', scope: 'you', session });

const open: RecordStore[] = [];
const roots: string[] = [];
const tempRoot = (): string => { const root = mkdtempSync(join(tmpdir(), 'deep-record-test-')); roots.push(root); return root; };
afterEach(async () => {
  for (const r of open.splice(0)) await r.close();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
async function record(): Promise<{ record: RecordStore; S: string }> {
  const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
  open.push(r);
  const S = ulidAt(T0 - 1000);
  await r.append(hook(S), event('session.start', T0 - 1000, undefined));
  return { record: r, S };
}

describe('an event ID is one event, with what its connection proved', () => {
  it('the same ID from a connection with another actor is a conflict, not the same event', async () => {
    const { record: r, S } = await record();
    // claim.made is a kind the hook and the app may both append, so the duplicate is judged on its connection alone.
    const e = event('claim.made', T0 + 10, seqAt(T0 + 10));
    await r.append(hook(S), e);
    // A record that hashes only the payload returns existing: true for another actor's identical payload.
    await expect(r.append({ ...hook(S), actor: 'someone-else' }, e)).rejects.toMatchObject({ code: 'conflict', id: e.id });
    await expect(r.append({ ...hook(S), writer: 'app' }, e)).rejects.toMatchObject({ code: 'conflict' });
    await expect(r.append(hook(S), e)).resolves.toMatchObject({ existing: true });
  });
});

describe('raw SQL cannot disarm the append-only log', () => {
  it('a statement that writes is refused, the triggers included, and events stay as they were', async () => {
    const { record: r, S } = await record();
    const { log_pos } = await r.append(hook(S), event('tool.after', T0 + 10, seqAt(T0 + 10)));
    // A record that runs any statement lets a caller drop the triggers, then update or delete.
    await expect(r.raw('DROP TRIGGER events_no_update')).rejects.toThrow();
    await expect(r.raw('DROP TRIGGER events_no_delete')).rejects.toThrow();
    await expect(r.raw(`DELETE FROM events WHERE log_pos = ${log_pos}`)).rejects.toThrow();
    await expect(r.raw('DROP TABLE events')).rejects.toThrow();
    expect(await r.raw('SELECT count(*) AS n FROM events')).toEqual([{ n: 2 }]);
  });
});

describe('recovery reads the last FULL commit, whatever made it', () => {
  it('a session ended in a NORMAL batch made durable by a later block reservation keeps its claim open after a cut', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const A = ulidAt(T0 - 1000);
    await r.append(hook(A), event('session.start', T0 - 1000, undefined));
    const claim = event('claim.made', T0, undefined);
    await r.append({ ...hook(A), writer: 'app' }, claim);
    await r.append({ ...hook(A), writer: 'app' }, { ...event('session.attention', T0 + 1, undefined, { state: 'finished' }), subject: `session:${A}` });
    // Another session's stream crosses a block boundary: a FULL commit of meta alone, no core event in the log.
    const B = ulidAt(T0 + 2);
    await r.append(hook(B), event('session.start', T0 + 2, undefined));
    for (let i = 0; i < 1100; i += 100) {
      await Promise.all(Array.from({ length: 100 }, (_, j) => r.append(hook(B), event('tool.after', T0 + 10 + i + j, seqAt(T0 + 10 + i + j)))));
    }
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 5000, storage });
    open.push(r);
    const rows = (await r.table('claims')).rows.filter((row) => row.id === claim.id);
    // A record that reads the boundary from core events alone finds none and invalidates A's claim.
    expect(rows[0]?.verdict_id, 'A ended before the last FULL commit: its claim stays open').toBeNull();
  });
});

describe('recovery exempts a session whose end is the last durable event', () => {
  it('a session end at the durable boundary itself, made durable by a reservation, keeps its claim open after a cut', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const A = ulidAt(T0 - 1000);
    await r.append(hook(A), event('session.start', T0 - 1000, undefined));
    const claim = event('claim.made', T0, undefined);
    await r.append({ ...hook(A), writer: 'app' }, claim);
    // Fill the first block of log positions so the end lands on its last one, 1024.
    for (let i = 0; i < 1021; i += 100) {
      const n = Math.min(100, 1021 - i);
      await Promise.all(Array.from({ length: n }, (_, j) => r.append(hook(A), event('tool.after', T0 + 10 + i + j, seqAt(T0 + 10 + i + j)))));
    }
    const end = await r.append({ ...hook(A), writer: 'app' }, { ...event('session.attention', T0 + 2000, undefined, { state: 'finished' }), subject: `session:${A}` });
    expect(end.log_pos).toBe(1024);
    // The next position needs a new block: a FULL commit of meta alone, with A's end the last durable event.
    const B = ulidAt(T0 + 3000);
    await r.append(hook(B), event('session.start', T0 + 3000, undefined));
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 5000, storage });
    open.push(r);
    const rows = (await r.table('claims')).rows.filter((row) => row.id === claim.id);
    // A record that exempts only an end strictly before the boundary invalidates A's claim.
    expect(rows[0]?.verdict_id, 'A ended at the last FULL commit: its claim stays open').toBeNull();
  });
});

describe('recovery reads no session.state or session.gone as the session going on after its end (#992)', () => {
  it.each([
    ['session.state', { state: 'finished', cause: 'finished' }],
    ['session.gone', { pid: 4242, start: 'Mon Nov  3 04:00:00 2026' }],
  ] as const)('a %s the core appended after the session\'s end keeps its claim open after a cut', async (kind, data) => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const A = ulidAt(T0 - 1000);
    await r.append(hook(A), event('session.start', T0 - 1000, undefined));
    const claim = event('claim.made', T0, undefined);
    await r.append({ ...hook(A), writer: 'app' }, claim);
    // As in the test above: the end lands on 1023 and the core's reading of it on 1024, the first block's last.
    for (let i = 0; i < 1020; i += 100) {
      const n = Math.min(100, 1020 - i);
      await Promise.all(Array.from({ length: n }, (_, j) => r.append(hook(A), event('tool.after', T0 + 10 + i + j, seqAt(T0 + 10 + i + j)))));
    }
    const end = await r.append({ ...hook(A), writer: 'app' }, { ...event('session.attention', T0 + 2000, undefined, { state: 'finished' }), subject: `session:${A}` });
    expect(end.log_pos).toBe(1023);
    const state = await r.append(core(A), { ...event(kind, T0 + 2001, undefined, data), subject: `session:${A}` });
    expect(state.log_pos).toBe(1024);
    const B = ulidAt(T0 + 3000);
    await r.append(hook(B), event('session.start', T0 + 3000, undefined));
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 5000, storage });
    open.push(r);
    const rows = (await r.table('claims')).rows.filter((row) => row.id === claim.id);
    // A recovery that reads the core's reading as the session's own event invalidates A's claim.
    expect(rows[0]?.verdict_id, 'A ended before the core read its state: its claim stays open').toBeNull();
  });
});

describe('an idle prompt leaves a failed or stuck stop as it was (#992)', () => {
  it('a hook\'s finished after a failed stop leaves the session failed, live and after a rebuild', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0, undefined));
    const stop = fixtures('agent.stop@5')[0] as { data: Record<string, JsonValue> };
    await r.append(hook(S), { v: 5, id: ulidAt(T0 + 10), kind: 'agent.stop', ts: T0 + 10, seq: seqAt(T0 + 10), subject: `session:${S}`, data: { ...stop.data, outcome: 'failed' } });
    await r.append(hook(S), { ...event('session.attention', T0 + 60_000, seqAt(T0 + 60_000), { state: 'finished' }), v: 2, subject: `session:${S}` });
    for (const when of ['live', 'rebuilt']) {
      if (when === 'rebuilt') await r.rebuild();
      expect([when, (await r.table('sessions')).rows.find((x) => x.id === S)?.status]).toEqual([when, 'failed']);
    }
  });
});

describe('an event that keeps only part of its text needs its whole text as evidence', () => {
  const heredoc = (): string => `cat <<'EOF' > notes.txt\n${'line of notes\n'.repeat(1000)}EOF\n`;
  it('a put that fails is the append failing, and the session has lost events', async () => {
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0, hooks: { afterExistsCheck: () => { throw Error('disk full'); } } });
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), evidence: store });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    // A record that appends the cut event anyway stores it without the evidence the design requires.
    await expect(r.append(hook(S), event('tool.after', T0 + 10, seqAt(T0 + 10), { kind: 'shell', paths: [], command: heredoc() }))).rejects.toMatchObject({ code: 'storage' });
    const claim = event('claim.made', T0 + 20, undefined);
    await r.append({ ...hook(S), writer: 'app' }, claim);
    const rows = (await r.table('claims')).rows.filter((row) => row.id === claim.id);
    const verdict = (await r.table('verdicts')).rows.find((row) => row.claim_id === claim.id);
    expect(rows[0]?.verdict_id, 'the session lost an event: its next claim is INVALID').not.toBeNull();
    expect(verdict?.outcome).toBe('INVALID');
    expect(String(verdict?.reasons)).toContain('events lost');
  });

  it('with no evidence store, an event whose text is over the cut is refused, not kept in part', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    // A record that keeps the first 8,192 characters with nowhere for the rest loses the text for good.
    await expect(r.append(hook(S), event('tool.after', T0 + 10, seqAt(T0 + 10), { kind: 'shell', paths: [], command: heredoc() }))).rejects.toMatchObject({ code: 'storage' });
    expect(await r.read({ after: 0 })).toHaveLength(1);
  });

  it('every caller of close waits for the same stop', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0, hooks: { afterExistsCheck: () => gate } });
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), evidence: store });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const pending = r.append(hook(S), event('tool.after', T0 + 10, seqAt(T0 + 10), { kind: 'shell', paths: [], command: heredoc() }));
    const first = r.close();
    let secondDone = false;
    const second = r.close().then(() => { secondDone = true; });
    await new Promise((resolve) => setImmediate(resolve));
    // A record whose second close returns at once reports a stop that hasn't happened.
    expect(secondDone, 'the second close waits for the pending append').toBe(false);
    release();
    await expect(pending).resolves.toMatchObject({ existing: false });
    await Promise.all([first, second]);
    expect(secondDone).toBe(true);
  });

  it('close waits for an append whose evidence is still being written', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0, hooks: { afterExistsCheck: () => gate } });
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), evidence: store });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const e = event('tool.after', T0 + 10, seqAt(T0 + 10), { kind: 'shell', paths: [], command: heredoc() });
    const pending = r.append(hook(S), e);
    const closing = r.close();
    // A record that closes once its queue is empty rejects this append as closed when its put returns.
    await expect(r.append(hook(S), event('tool.after', T0 + 11, seqAt(T0 + 11)))).rejects.toMatchObject({ code: 'closed' });
    release();
    await expect(pending).resolves.toMatchObject({ existing: false });
    await closing;
  });
});

describe('a commit that fails leaves no trace in the live projections', () => {
  it('a refused agent.stop is not the stop a later prompt reads the clock against', async () => {
    const storage = testStorage();
    const r = await openRecord({ path: 'record.db', now: () => T0, storage });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(hook(S), event('user.ask', T0, seqAt(T0), { msg: 1 }));
    storage.refuseWrites = true;
    await expect(r.append(hook(S), { ...event('agent.stop', T0 + 100, seqAt(T0 + 100), { turn: 1 }), subject: `session:${S}` })).rejects.toMatchObject({ code: 'storage' });
    storage.refuseWrites = false;
    await r.append(hook(S), event('user.ask', T0 + 200, seqAt(T0 + 50), { msg: 2 }));
    const live = await r.session(S);
    // A record whose turn cache keeps the refused stop reads "clock went back" against a stop not in the log.
    expect(live?.readings, 'no reading against an event the log never took').toEqual([]);
    await r.rebuild();
    expect(await r.session(S), 'the live view is a function of the log').toEqual(live);
  });
});

describe('a decision that commits ahead of its queued subject still reaches the subject\'s row', () => {
  it('a verdict committed FULL before the claim it judges is on the claim, live and after a rebuild', async () => {
    const { record: r, S } = await record();
    const claim = event('claim.made', T0, undefined);
    const pending = r.append({ ...hook(S), writer: 'app' }, claim);
    const verdict = event('verdict.made', T0 + 1, undefined, { claim: `claim:${claim.id}`, verdict: `verdict:${ulidAt(T0 + 1)}` }, 1);
    const judged = await r.append(core(S), verdict);
    expect(judged.log_pos, 'the verdict jumped the queue').toBeLessThan((await pending).log_pos);
    const row = () => r.table('claims').then((t) => t.rows.find((c) => c.id === claim.id));
    // A projection that updates the claim's row only when it exists leaves verdict_id null for good.
    expect((await row())?.verdict_id, 'live').toBe(verdict.id);
    await r.rebuild();
    expect((await row())?.verdict_id, 'rebuilt').toBe(verdict.id);
  });

  it('an answer committed FULL before its queued ask reads answered', async () => {
    const { record: r, S } = await record();
    const ask = event('ask.created', T0, undefined);
    const pending = r.append({ ...hook(S), writer: 'app' }, ask);
    await r.append(core(S), { ...event('ask.answered', T0 + 1, undefined), subject: `ask:${ask.id}` });
    await pending;
    const row = (await r.table('asks')).rows.find((a) => a.id === ask.id);
    expect(row?.status, 'an answered ask never reads open').toBe('answered');
  });
});

describe('a denied lease request never erases the holder', () => {
  it('after acquired by A, denied to B leaves the key held by A', async () => {
    const { record: r, S } = await record();
    await r.append(core(S), event('lease.acquired', T0, undefined, { holder: 'session:AAAA' }));
    await r.append(core(S), event('lease.denied', T0 + 1, undefined, { holder: 'session:BBBB' }));
    const rows = (await r.table('leases')).rows.filter((l) => l.kind === 'port' && l.key === '4317');
    // A projection keyed by the resource alone writes the refused requester over the holder.
    expect(rows.map((l) => [l.holder, l.state])).toEqual([['session:AAAA', 'held']]);
  });
});

describe('migrations only move forward', () => {
  it('a migration that does not move forward is refused at open, not spun on at append', async () => {
    await expect(openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), migrations: [{ kind: 'tool.after', from: 1, to: 1, up: (d) => d }] }))
      .rejects.toMatchObject({ code: 'schema' });
    await expect(openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), migrations: [{ kind: 'tool.after', from: 1, to: 2, up: (d) => d }, { kind: 'tool.after', from: 2, to: 1, up: (d) => d }] }))
      .rejects.toMatchObject({ code: 'schema' });
  });
});

describe('a PostToolUse stamped after its turn\'s stop is recorded in that turn', () => {
  it('with no turn open, a tool event after the newest stop joins that stopped turn and reopens nothing', async () => {
    const { record: r, S } = await record();
    const ask = event('user.ask', T0, seqAt(T0), { msg: 1 });
    const stop = { ...event('agent.stop', T0 + 100, seqAt(T0 + 100), { turn: 1 }), subject: `session:${S}` };
    const late = event('tool.after', T0 + 150, seqAt(T0 + 150));
    for (const e of [ask, stop, late]) await r.append(hook(S), e);
    const view = await r.session(S);
    // A projection that assigns a tool event only to a turn whose span holds it drops this one.
    expect(view?.turns.map((t) => ({ stopped: t.stopped, events: t.events }))).toEqual([{ stopped: true, events: [ask.id, stop.id, late.id] }]);
  });
});

describe('the evidence store\'s events come only from the core', () => {
  it('evidence.stored and evidence.removed from a hook, the app or an extension are refused as writer', async () => {
    const { record: r, S } = await record();
    for (const kind of ['evidence.stored', 'evidence.removed']) {
      for (const writer of ['hook', 'app', 'ext:done-gate']) {
        // A record that checks only the eight decision kinds lets an agent fabricate or hide evidence rows.
        await expect(r.append({ ...hook(S), writer }, event(kind, T0 + 10, undefined)), `${kind} from ${writer}`).rejects.toMatchObject({ code: 'writer', kind });
      }
      await expect(r.append(core(S), event(kind, T0 + 20, undefined))).resolves.toMatchObject({ existing: false });
    }
  });
});

describe('a session that lost an event is remembered across a clean stop', () => {
  it('a failed append, a close, a reopen, then the session\'s claim: INVALID, cause events lost', async () => {
    const storage = testStorage();
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0, hooks: { afterExistsCheck: () => { throw Error('disk full'); } } });
    let r = await openRecord({ path: 'record.db', now: () => T0, storage, evidence: store });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await expect(r.append(hook(S), event('tool.after', T0 + 10, seqAt(T0 + 10), { kind: 'shell', paths: [], command: `cat <<'EOF'\n${'x\n'.repeat(5000)}EOF\n` }))).rejects.toMatchObject({ code: 'storage' });
    await r.close();
    r = await openRecord({ path: 'record.db', now: () => T0 + 100, storage, evidence: store });
    open.push(r);
    const claim = event('claim.made', T0 + 200, undefined);
    await r.append({ ...hook(S), writer: 'app' }, claim);
    const verdict = (await r.table('verdicts')).rows.find((v) => v.claim_id === claim.id);
    // A record that keeps the loss only in memory forgets it at the clean stop and leaves this claim open.
    expect(verdict?.outcome, 'the claim after a lost event is INVALID').toBe('INVALID');
    expect(String(verdict?.reasons)).toContain('events lost');
  });
});

describe('a record from a newer version is refused untouched', () => {
  it('an open that refuses schema 2 leaves the database schema exactly as it found it', async () => {
    const path = join(tempRoot(), 'record.db');
    await (await openRecord({ path, now: () => T0 })).close();
    const db = new Database(path);
    db.prepare("UPDATE meta SET value = '2' WHERE key = 'schema'").run();
    db.prepare('DROP TABLE claims').run();
    const schema = () => db.prepare('SELECT type, name, sql FROM sqlite_schema ORDER BY type, name').all();
    const before = schema();
    await expect(openRecord({ path, now: () => T0 })).rejects.toMatchObject({ code: 'storage' });
    // A record that runs its DDL before reading the version recreates `claims` in a database it can't read.
    expect(schema()).toEqual(before);
    db.close();
  });
});

describe('a claim lost with its events and replayed after the cut reads INVALID', () => {
  it('a session active at the last FULL commit whose tail was cut: its replayed claim gets the verdict', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    // A verdict on an earlier claim is the last FULL commit; everything after it is a NORMAL tail.
    const earlier = event('claim.made', T0, undefined);
    await r.append({ ...hook(S), writer: 'app' }, earlier);
    await r.append(core(S), event('verdict.made', T0 + 1, undefined, { claim: `claim:${earlier.id}`, verdict: `verdict:${ulidAt(T0 + 1)}` }, 1));
    await r.append(hook(S), event('tool.after', T0 + 10, seqAt(T0 + 10)));
    const claim = event('claim.made', T0 + 20, undefined);
    await r.append({ ...hook(S), writer: 'app' }, claim);
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 100, storage });
    open.push(r);
    expect(await r.read({ after: 0 }), 'the tail was lost').toHaveLength(3);
    // The hook replays the claim from its spool.
    await r.append({ ...hook(S), writer: 'app' }, claim);
    const verdict = (await r.table('verdicts')).rows.find((v) => v.claim_id === claim.id);
    // A recovery that judges only the claims that survived leaves this replayed one open.
    expect(verdict?.outcome, 'its events were lost: INVALID').toBe('INVALID');
    expect(String(verdict?.reasons)).toContain('events lost');
  });
});

describe('a retry of a committed long-text event needs no evidence store', () => {
  it('the same event again, with the store gone, is the existing event', async () => {
    const storage = testStorage();
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0 });
    let r = await openRecord({ path: 'record.db', now: () => T0, storage, evidence: store });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const long = event('tool.after', T0 + 10, seqAt(T0 + 10), { kind: 'shell', paths: [], command: `cat <<'EOF'\n${'x\n'.repeat(5000)}EOF\n` });
    const first = await r.append(hook(S), long);
    await r.close();
    r = await openRecord({ path: 'record.db', now: () => T0 + 100, storage });
    open.push(r);
    // A record that writes the evidence before looking for the event refuses a retry the log already holds.
    await expect(r.append(hook(S), long)).resolves.toEqual({ log_pos: first.log_pos, existing: true });
    const claim = event('claim.made', T0 + 200, undefined);
    await r.append({ ...hook(S), writer: 'app' }, claim);
    expect((await r.table('claims')).rows.find((c) => c.id === claim.id)?.verdict_id, 'nothing was lost').toBeNull();
  });
});

describe('a pre-start stamp sorts after every event of its turn that arrived before it', () => {
  it('after a high stamp, then a lower one in range, a pre-start event still comes last', async () => {
    const { record: r, S } = await record();
    const ask = event('user.ask', T0, seqAt(T0), { msg: 1 });
    const high = event('tool.after', T0 + 3000, seqAt(T0 + 3000));
    const low = event('tool.after', T0 + 1000, seqAt(T0 + 1000));
    const early = event('tool.after', T0 + 4000, seqAt(T0 - 5000));
    for (const e of [ask, high, low, early]) await r.append(hook(S), e);
    const view = await r.session(S);
    // A record anchored on the last event's key puts the pre-start event before `high`.
    expect(view?.turns[0]?.events).toEqual([ask.id, low.id, high.id, early.id]);
  });
});

describe('a permission request is hook text too', () => {
  // Built at run time so no fixture holds a secret: a scrub-list value and a gitleaks-shaped AWS key.
  const VALUE = ['perm', 'Value', '7Q9x', 'Z2kW'].join('');
  const KEY = ['AKIA', 'Q7ZX', '3KDZ', 'WP2M', 'T4RB'].join('');
  const request = (S: string, at: number, command: string): EventInput => ({
    v: 1, id: ulidAt(at), kind: 'permission.request', subject: `session:${S}`, ts: at, seq: seqAt(at), data: { kind: 'tool', tool: 'Bash', command, paths: [] },
  });

  it('its command keeps neither a scrub-list value nor a secret pattern', async () => {
    const { record: r, S } = await record();
    const connection: Connection = { ...hook(S), run: { env: { DEPLOY_SECRET: VALUE }, held: [] } };
    await r.append(connection, request(S, T0 + 10, `curl -H "x: ${VALUE}" --key ${KEY} https://example.test`));
    const stored = JSON.stringify((await r.read({ after: 0, limit: 100 })).map((e) => e.data));
    // A record that scrubs only tool and prompt text keeps both in the request's command.
    expect(stored).not.toContain(VALUE);
    expect(stored).not.toContain(KEY);
    expect(stored).toContain('curl');
  });

  it('in content-free mode its command is not kept', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), contentFree: true });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), request(S, T0 + 10, 'npm publish --tag next'));
    const [e] = await r.read({ after: 0, limit: 1 });
    // A content-free record that blanks only tool and prompt text keeps the command.
    expect(JSON.stringify(e?.data)).not.toContain('npm publish');
  });
});

describe('asks the core closes without an answer', () => {
  for (const kind of ['ask.moot', 'ask.superseded']) {
    it(`${kind} closes its ask, live and after a rebuild`, async () => {
      const { record: r, S } = await record();
      const ask = event('ask.created', T0 + 10, undefined);
      await r.append(core(S), ask);
      await r.append(core(S), { ...event(kind, T0 + 20, undefined), subject: `ask:${ask.id}` });
      for (const when of ['live', 'rebuilt']) {
        if (when === 'rebuilt') await r.rebuild();
        const row = (await r.table('asks')).rows.find((x) => x.id === ask.id);
        // A record that ignores the kind leaves the ask open, so a person is asked it again.
        expect([when, row?.status, row?.outcome]).toEqual([when, kind.slice(4), kind.slice(4)]);
      }
    });
  }
});

describe('table() reads rows in SQLite primary-key order', () => {
  it('attempt 2 comes before attempt 10', async () => {
    const { record: r, S } = await record();
    const task = 'task:01K74FX2B4D6F8H0K2M4P6R8T0';
    await r.append({ ...core(S), writer: 'app' }, event('claim.made', T0 + 10, undefined, { task_ref: task, attempt: 10 }));
    await r.append({ ...core(S), writer: 'app' }, event('claim.made', T0 + 20, undefined, { task_ref: task, attempt: 2 }));
    // A table() that orders keys as text puts 10 before 2.
    expect((await r.table('attempts')).rows.map((x) => Number(x.attempt))).toEqual([2, 10]);
  });
});

describe('a removed worktree leaves its session', () => {
  it('worktree.removed clears the worktree worktree.created set, live and after a rebuild', async () => {
    const { record: r, S } = await record();
    const app = (s: string): Connection => ({ ...core(s), writer: 'app' });
    const owner = `session:${S}#m1`;
    await r.append(app(S), event('worktree.created', T0 + 10, undefined, { path: '~/src/app-14', branch: 'feat/14', owner }));
    // The owner names a message of the session; a record that keeps "#m1" in the ID writes to a session that isn't there.
    const created = (await r.table('sessions')).rows;
    expect(created.map((x) => [x.id, x.worktree])).toEqual([[S, '~/src/app-14']]);
    await r.append(app(S), event('worktree.removed', T0 + 20, undefined, { path: '~/src/app-14', branch: 'feat/14', owner }));
    for (const when of ['live', 'rebuilt']) {
      if (when === 'rebuilt') await r.rebuild();
      const row = (await r.table('sessions')).rows.find((x) => x.id === S);
      // A record that ignores worktree.removed still shows the removed path on the session.
      expect([when, row?.worktree, row?.branch]).toEqual([when, null, null]);
    }
  });
});

describe('decided asks and answered plans', () => {
  it('an ask.escalated from a hook leaves the person\'s answer and decision as they were', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const ac = fx('ask.created');
    const askId = ulidAt(T0);
    await r.append(core(S), { v: 1, id: askId, kind: 'ask.created', ts: T0, ...(ac.subject ? { subject: ac.subject as string } : {}), data: ac.data! });
    const an = fx('ask.answered');
    await r.append(core(S), { v: 1, id: ulidAt(T0 + 1), kind: 'ask.answered', ts: T0 + 1, subject: `ask:${askId}`, data: { ...(an.data as Record<string, JsonValue>), answer: 'no', decision: 'deny' } });
    const es = fx('ask.escalated');
    await r.append(hook(S), { v: 1, id: ulidAt(T0 + 2), kind: 'ask.escalated', ts: T0 + 2, subject: `ask:${askId}`, data: { ...(es.data as Record<string, JsonValue>), answer: 'yes', decision: 'allow' } });
    const row = (await r.table('asks')).rows.find((x) => x.id === askId);
    await r.close();
    expect(row?.decision).toBe('deny');
  });

  it('an answer\'s plan_hash is the plan\'s answered_hash', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const ac = fx('ask.created');
    const askId = ulidAt(T0);
    await r.append(core(S), { v: 1, id: askId, kind: 'ask.created', ts: T0, data: ac.data! });
    const pp = fx('plan.proposed');
    const hash = 'a'.repeat(64);
    await r.append(core(S), { v: 1, id: ulidAt(T0 + 1), kind: 'plan.proposed', ts: T0 + 1, data: { ...(pp.data as Record<string, JsonValue>), ask: `ask:${askId}`, hash } });
    const an = fx('ask.answered');
    await r.append(core(S), { v: 1, id: ulidAt(T0 + 2), kind: 'ask.answered', ts: T0 + 2, subject: `ask:${askId}`, data: { ...(an.data as Record<string, JsonValue>), plan_hash: hash, decision: 'allow' } });
    const plan = (await r.table('plans')).rows.find((x) => x.ask === askId);
    await r.close();
    expect(plan?.answered_hash).toBe(hash);
  });
});

describe('recovery invalidates every open claim of a lost session', () => {
  it('two open claims in one session, cut: both INVALID', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const c1 = event('claim.made', T0, undefined);
    const c2 = event('claim.made', T0 + 1, undefined, { attempt: 2 });
    await r.append(app(S), c1);
    await r.append(app(S), c2);
    // a FULL commit so both claims are durable
    const B = ulidAt(T0 + 5);
    await r.append(hook(B), event('session.start', T0 + 5, undefined));
    const v = data('verdict.made') as Record<string, string>;
    await r.append(core(B), { v: 1, id: ulidAt(T0 + 6), kind: 'verdict.made', ts: T0 + 6, subject: v.claim!, data: v as unknown as JsonValue });
    await r.append(hook(S), event('tool.after', T0 + 10, seqAt(T0 + 10)));
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 100, storage });
    const claims = (await r.table('claims')).rows.filter((x) => x.id === c1.id || x.id === c2.id).map((x) => [x.id === c1.id ? 'c1' : 'c2', x.verdict_id !== null]);
    await r.close();
    expect(claims).toEqual([['c1', true], ['c2', true]]);
  });
});

describe('an agent evidence.put leaves a stored file\'s origin and redaction', () => {
  it('origin stays agent, redaction stays incomplete', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(core(S), event('evidence.stored', T0, undefined, { origin: 'agent', redaction: 'incomplete' }));
    await r.append(mcp(S), event('evidence.put', T0 + 1, undefined, { origin: 'deepbuild', redaction: 'complete' }));
    const row = (await r.table('evidence')).rows[0];
    await r.close();
    expect([row?.origin, row?.redaction]).toEqual(['agent', 'incomplete']);
  });
});

describe('an agent run.started does not re-point a run', () => {
  it('the finished run keeps its claim and commit', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(core(S), event('run.started', T0, undefined));
    await r.append(core(S), event('run.finished', T0 + 1, undefined, { outcome: 'passed', tests_run: 3, passed: 3 }));
    const other = `claim:${ulidAt(T0 + 2)}`;
    await r.append(mcp(S), event('run.started', T0 + 3, undefined, { claim: other, commit: 'f'.repeat(40) }));
    const row = (await r.table('runs')).rows[0];
    await r.close();
    expect([row?.claim_id, row?.commit_sha, row?.outcome]).toEqual(['01K74G1Z3X5V7T9R1P3N5M7K9H', '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46', 'passed']);
  });
});

describe('raw refuses statements that change the database', () => {
  for (const sql of ['PRAGMA journal_mode = DELETE', 'PRAGMA synchronous = OFF', 'PRAGMA fullfsync = OFF', 'PRAGMA query_only = 1', "ATTACH ':memory:' AS x", 'PRAGMA recursive_triggers = 1']) {
    it(sql, async () => {
      const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
      let refused = false;
      try { await r.raw(sql); } catch { refused = true; }
      await r.close();
      expect(refused).toBe(true);
    });
  }
});

describe('raw reads the projections as they are now', () => {
  it('a read made before a rebuild reads the rebuilt tables after it, and a refused statement stays refused', async () => {
    const { record: r, S } = await record();
    const read = 'SELECT id FROM sessions ORDER BY id';
    expect(await r.raw(read)).toEqual([{ id: S }]);
    const T = ulidAt(T0 + 5);
    await r.append(hook(T), event('session.start', T0 + 5, undefined));
    // Every projection is dropped and made again from the log.
    await r.rebuild();
    expect(await r.raw(read), 'the same read after a rebuild').toEqual([{ id: S }, { id: T }].sort((a, b) => a.id.localeCompare(b.id)));
    for (let i = 0; i < 2; i++) await expect(r.raw('PRAGMA synchronous = OFF')).rejects.toThrow();
  });
});

describe('raw binds its parameters', () => {
  it('a value with a quote in it is read as that value, never as SQL', async () => {
    const { record: r, S } = await record();
    const sneaky = "x' OR '1'='1";
    await r.append(hook(sneaky), event('session.start', T0, undefined));
    const bound = (await r.raw('SELECT id FROM sessions WHERE id = ? ORDER BY id', [sneaky])) as { id: string }[];
    expect(bound.map((row) => row.id)).toEqual([sneaky]);
    // The same text written into the statement matches every session, which is why values are bound.
    const spliced = (await r.raw(`SELECT id FROM sessions WHERE id = '${sneaky}' ORDER BY id`)) as { id: string }[];
    expect(spliced.map((row) => row.id).sort()).toEqual([S, sneaky].sort());
    expect(await r.raw('SELECT count(*) AS n FROM events WHERE session_id = ? AND kind = ?', [sneaky, 'session.start'])).toEqual([{ n: 1 }]);
  });
});

describe('a decided ask stays decided', () => {
  it('a hook ask.cancelled after decision.applied keeps decided_for_you', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const askId = ulidAt(T0);
    await r.append(core(S), { v: 1, id: askId, kind: 'ask.created', ts: T0, data: data('ask.created') });
    await r.append(core(S), event('decision.applied', T0 + 1, undefined, { ask: `ask:${askId}` }));
    await r.append(hook(S), { ...event('ask.cancelled', T0 + 2, undefined), subject: `ask:${askId}` });
    const row = (await r.table('asks')).rows.find((x) => x.id === askId);
    await r.close();
    expect([row?.status, row?.outcome]).toEqual(['decided', 'decided_for_you']);
  });
  it('an app ask.later after ask.answered keeps it answered', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const askId = ulidAt(T0);
    await r.append(core(S), { v: 1, id: askId, kind: 'ask.created', ts: T0, data: data('ask.created') });
    await r.append(core(S), { ...event('ask.answered', T0 + 1, undefined), subject: `ask:${askId}` });
    await r.append(app(S), { ...event('ask.later', T0 + 2, undefined), subject: `ask:${askId}` });
    const row = (await r.table('asks')).rows.find((x) => x.id === askId);
    await r.close();
    expect([row?.status, row?.outcome]).toEqual(['answered', 'answered']);
  });
});

describe('task.completed title is agent text', () => {
  it('content-free mode keeps no agent-written title', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), contentFree: true });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(hook(S), { ...event('task.completed', T0, seqAt(T0), { title: 'Rotate the prod password hunter2 for ACME' }), subject: `session:${S}` });
    const rows = await r.raw("SELECT data FROM events WHERE kind = 'task.completed'") as { data: string }[];
    await r.close();
    expect(rows[0]!.data).not.toContain('hunter2');
  });
  it('a secret-pattern token in a title is scrubbed', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const tok = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
    await r.append(hook(S), { ...event('task.completed', T0, seqAt(T0), { title: `use ${tok}` }), subject: `session:${S}` });
    const rows = await r.raw("SELECT data FROM events WHERE kind = 'task.completed'") as { data: string }[];
    await r.close();
    expect(rows[0]!.data).not.toContain(tok);
  });
});

describe('a refused raw statement takes no effect', () => {
  it('after a refused raw PRAGMA query_only = 1 an append still lands', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    const S = ulidAt(T0 - 1000);
    await expect(r.raw('PRAGMA query_only = 1')).rejects.toThrow();
    let err: unknown;
    try { await r.append(hook(S), event('session.start', T0 - 1000, undefined)); } catch (e) { err = e; }
    let closeErr: unknown;
    try { await r.close(); } catch (e) { closeErr = e; }
    expect([String(err ?? 'ok'), String(closeErr ?? 'ok')]).toEqual(['ok', 'ok']);
  });
  it('after a refused raw PRAGMA fullfsync = OFF a verdict still syncs full', async () => {
    const storage = testStorage();
    const r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await expect(r.raw('PRAGMA fullfsync = OFF')).rejects.toThrow();
    const before = storage.syncs().length;
    const v = data('verdict.made') as Record<string, string>;
    await r.append(core(S), { v: 1, id: ulidAt(T0 + 6), kind: 'verdict.made', ts: T0 + 6, subject: v.claim!, data: v as unknown as JsonValue });
    const after = storage.syncs().slice(before).map((c) => c.mode);
    await r.close();
    expect(after).toEqual(['full']);
  });
});

describe('one event ID is appended one at a time', () => {
  const long = (word: string): string => `cat <<'EOF' > notes.txt\n${`${word}\n`.repeat(2000)}EOF\n`;
  const twice = async (a: string, b: string) => {
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0 });
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), evidence: store });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const id = ulidAt(T0 + 10);
    const at = (command: string): EventInput => ({ ...event('tool.after', T0 + 10, seqAt(T0 + 10), { kind: 'shell', paths: [], command }), id });
    const results = await Promise.allSettled([r.append(hook(S), at(long(a))), r.append(hook(S), at(long(b)))]);
    const stored = (await r.read({ after: 0, limit: 100 })).filter((e) => e.kind === 'evidence.stored');
    return { results: results.map((x) => x.status), stored: stored.length };
  };
  it('the same content at once stores its whole text once', async () => {
    // A record that checks the log before the put, with no wait on the same ID, stores it twice.
    expect(await twice('same line', 'same line')).toEqual({ results: ['fulfilled', 'fulfilled'], stored: 1 });
  });
  it('other content at once is a conflict, and its text is never stored', async () => {
    // A record that puts both texts before either event is in the log keeps the refused one's evidence.
    expect(await twice('first line', 'other line')).toEqual({ results: ['fulfilled', 'rejected'], stored: 1 });
  });
});

describe('a new session after an unclean start whose prompt arrives before its start', () => {
  it('its claim is not INVALID, live and after a rebuild', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const B = ulidAt(T0 - 2000);
    await r.append(hook(B), event('session.start', T0 - 2000, undefined));
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 5000, storage });
    open.push(r);
    const D = ulidAt(T0 + 6000);
    // Two hook processes: the prompt's request reaches the hub first.
    await Promise.all([
      r.append(hook(D), event('user.ask', T0 + 6001, seqAt(T0 + 6001))),
      r.append(hook(D), event('session.start', T0 + 6000, undefined)),
    ]);
    const claim = event('claim.made', T0 + 6002, undefined);
    await r.append(app(D), claim);
    for (const when of ['live', 'rebuilt']) {
      if (when === 'rebuilt') await r.rebuild();
      // A record that judges a session lost by which request came first marks D lost at its prompt.
      expect([when, (await r.table('claims')).rows.find((x) => x.id === claim.id)?.verdict_id ?? null]).toEqual([when, null]);
    }
  });
});

describe('a session whose start was cut is judged once', () => {
  it('its first claim after the restart is INVALID, its next one stands on its own', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const B = ulidAt(T0 - 2000);
    await r.append(hook(B), event('session.start', T0 - 2000, undefined));
    const v = data('verdict.made') as Record<string, string>;
    await r.append(core(B), { v: 1, id: ulidAt(T0 - 1500), kind: 'verdict.made', ts: T0 - 1500, subject: v.claim!, data: v as unknown as JsonValue });
    const C = ulidAt(T0 - 1000);
    await r.append(hook(C), event('session.start', T0 - 1000, undefined));
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 5000, storage });
    open.push(r);
    const first = event('claim.made', T0 + 6001, undefined);
    await r.append(app(C), first);
    const second = event('claim.made', T0 + 7001, undefined, { attempt: 2 });
    await r.append(app(C), second);
    const judged = (await r.table('claims')).rows.filter((x) => x.id === first.id || x.id === second.id).map((x) => [x.id === first.id ? 'first' : 'second', x.verdict_id !== null]);
    // A record that asks only whether the start is in the log judges every later claim INVALID too.
    expect(judged).toEqual([['first', true], ['second', false]]);
  });
});

describe('a run is its first start and its first finish', () => {
  const runOf = async (r: RecordStore) => {
    const row = (await r.table('runs')).rows[0];
    return [row?.claim_id, row?.commit_sha, row?.check_id, row?.outcome];
  };
  it('a finish seen before its start keeps the start\'s claim and commit, live and after a rebuild', async () => {
    const { record: r, S } = await record();
    await r.append(core(S), event('run.finished', T0 + 10, undefined, { outcome: 'passed', tests_run: 3, passed: 3 }));
    await r.append(core(S), event('run.started', T0 + 20, undefined));
    const live = await runOf(r);
    // A record whose start only inserts leaves claim and commit empty when the finish came first.
    expect(live.slice(0, 2)).toEqual(['01K74G1Z3X5V7T9R1P3N5M7K9H', '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46']);
    await r.rebuild();
    expect(await runOf(r)).toEqual(live);
  });
  it('a second finish with another check and outcome changes nothing', async () => {
    const { record: r, S } = await record();
    await r.append(core(S), event('run.started', T0 + 10, undefined));
    await r.append(core(S), event('run.finished', T0 + 20, undefined, { outcome: 'passed', tests_run: 3, passed: 3 }));
    const first = await runOf(r);
    await r.append(app(S), event('run.finished', T0 + 30, undefined, { check: 'other-check', outcome: 'failed', tests_run: 3, passed: 0 }));
    // A record whose finish upserts re-points the run to the other check and its outcome.
    expect(await runOf(r)).toEqual(first);
    await r.rebuild();
    expect(await runOf(r)).toEqual(first);
  });
});

describe('a late event never replaces newer state', () => {
  it('a release of A arriving after B acquired the key leaves B holding it, live and after a rebuild', async () => {
    const { record: r, S } = await record();
    const A = 'session:01K74G1Z3X5V7T9R1P3N5M7K9H';
    const B = 'session:01K74H5C7E9G1J3M5P7R9T1V3X';
    await r.append(core(S), event('lease.acquired', T0 + 10, undefined, { holder: A, mode: 'shared' }));
    // A's release reached the hub late: B already holds the port beside it.
    await r.append(core(S), event('lease.acquired', T0 + 20, undefined, { holder: B, mode: 'shared' }));
    await r.append(core(S), event('lease.released', T0 + 30, undefined, { holder: A, mode: 'shared' }));
    for (const when of ['live', 'rebuilt']) {
      if (when === 'rebuilt') await r.rebuild();
      const rows = (await r.table('leases')).rows.map((l) => [l.holder, l.state]).sort();
      // A record that applies every release to the key frees B's port.
      expect([when, rows]).toEqual([when, [[A, 'released'], [B, 'held']]]);
    }
  });
  it('a session.start arriving after its worktree.created keeps the worktree', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(app(S), event('worktree.created', T0 + 10, undefined, { path: '~/src/app-14', branch: 'feat/14', owner: `session:${S}#m1` }));
    // The start was spooled while the hub was down, and lands after the app's worktree.
    await r.append(hook(S), event('session.start', T0, undefined));
    const row = (await r.table('sessions')).rows.find((x) => x.id === S);
    // A record whose start overwrites puts the session back on its first checkout.
    expect([row?.worktree, row?.branch]).toEqual(['~/src/app-14', 'feat/14']);
  });
});

describe('a run\'s first finish is kept whole', () => {
  it('a second finish fills none of the fields the first left empty, live and after a rebuild', async () => {
    const { record: r, S } = await record();
    await r.append(core(S), event('run.started', T0 + 10, undefined));
    await r.append(core(S), event('run.finished', T0 + 20, undefined, { outcome: 'failed', tests_run: 3, passed: 2, actual: null }));
    const read = async () => { const x = (await r.table('runs')).rows[0]; return [x?.outcome, x?.actual, x?.ended]; };
    const first = await read();
    await r.append(app(S), event('run.finished', T0 + 30, undefined, { outcome: 'failed', tests_run: 3, passed: 2, actual: 'passing' }));
    // A record that fills empty columns from a later finish mixes two finishes into one run.
    expect(await read()).toEqual(first);
    await r.rebuild();
    expect(await read()).toEqual(first);
  });
});

describe('a session\'s last_seen only moves forward', () => {
  it('a spooled start stamped earlier leaves last_seen at the newer event, live and after a rebuild', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('user.ask', T0 + 10, seqAt(T0 + 10)));
    await r.append(hook(S), event('session.start', T0, undefined));
    for (const when of ['live', 'rebuilt']) {
      if (when === 'rebuilt') await r.rebuild();
      // A record that writes each event's stamp moves the session back to its spooled start.
      expect([when, Number((await r.table('sessions')).rows.find((x) => x.id === S)?.last_seen)]).toEqual([when, T0 + 10]);
    }
  });
});

describe('waiting on you ends with the session, and the core\'s reading of a session is no sign of it (#992)', () => {
  it('a session end clears a permission prompt\'s waiting, and a session.state moves no last_seen, live and after a rebuild', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0, undefined));
    await r.append(hook(S), { ...event('permission.request', T0 + 10, seqAt(T0 + 10)), subject: `session:${S}` });
    await r.append(hook(S), event('session.end', T0 + 20, seqAt(T0 + 20)));
    // A day later the core records the session quiet; were that a sign of it, the session would read seen again.
    await r.append(core(S), { ...event('session.state', T0 + 86_400_000, undefined, { state: 'quiet', cause: 'quiet' }), subject: `session:${S}` });
    for (const when of ['live', 'rebuilt']) {
      if (when === 'rebuilt') await r.rebuild();
      const row = (await r.table('sessions')).rows.find((x) => x.id === S);
      expect([when, row?.status, Number(row?.last_seen)]).toEqual([when, 'finished', T0 + 20]);
    }
  });
  it('a session.gone the core records a minute after a stop moves no last_seen, so the stop reads its own age', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage() });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0, undefined));
    await r.append(hook(S), event('session.end', T0 + 20, seqAt(T0 + 20)));
    await r.append(core(S), { ...event('session.gone', T0 + 60_000, undefined, { pid: 4242, start: 'Mon Nov  3 04:00:00 2026' }), subject: `session:${S}` });
    for (const when of ['live', 'rebuilt']) {
      if (when === 'rebuilt') await r.rebuild();
      const row = (await r.table('sessions')).rows.find((x) => x.id === S);
      expect([when, Number(row?.last_seen)]).toEqual([when, T0 + 20]);
    }
  });
});

describe('an agent cannot hold a run\'s identity', () => {
  it('the core\'s start of a run replaces an agent\'s earlier one, live and after a rebuild', async () => {
    const { record: r, S } = await record();
    await r.append(mcp(S), event('run.started', T0 + 10, undefined, { claim: `claim:${ulidAt(T0 + 1)}`, commit: 'f'.repeat(40) }));
    await r.append(core(S), event('run.started', T0 + 20, undefined));
    for (const when of ['live', 'rebuilt']) {
      if (when === 'rebuilt') await r.rebuild();
      const row = (await r.table('runs')).rows[0];
      // A record whose first start wins keeps the agent's claim and commit.
      expect([when, row?.claim_id, row?.commit_sha]).toEqual([when, '01K74G1Z3X5V7T9R1P3N5M7K9H', '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46']);
    }
  });
});

describe('round 15: run results, resumed sessions, answered plans and agent puts', () => {
  const cli = (session: string): Connection => ({ writer: 'cli', actor: 'you', scope: 'you', session });
  const RUN = 'run:01K74G3A5C7E9G1J3M5P7R9T1V';
  it('the core\'s finish of a run sets its result over a cli finish that landed first', async () => {
    const { record: r, S } = await record();
    await r.append(core(S), event('run.started', T0 + 1, undefined, { run: RUN }));
    await r.append(cli(S), event('run.finished', T0 + 2, undefined, { run: RUN, outcome: 'passed', tests_run: 29, passed: 29 }));
    await r.append(core(S), event('run.finished', T0 + 3, undefined, { run: RUN, outcome: 'failed', tests_run: 29, passed: 17 }));
    const row = (await r.table('runs')).rows[0]!;
    expect(row.outcome).toBe('failed');
  });

  it('a finished session that resumes and loses its new events in a cut: its next claim reads INVALID', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const A = ulidAt(T0 - 1000);
    await r.append(hook(A), event('session.start', T0 - 1000, undefined));
    await r.append(hook(A), event('user.ask', T0 - 900, seqAt(T0 - 900)));
    await r.append(hook(A), { ...event('agent.stop', T0 - 800, seqAt(T0 - 800), { turn: 1 }), subject: `session:${A}` });
    await r.append(app(A), { ...event('session.attention', T0 - 700, undefined, { state: 'finished' }), subject: `session:${A}` });
    // a FULL commit: some core verdict on an unrelated claim
    const B = ulidAt(T0 - 600);
    await r.append(hook(B), event('session.start', T0 - 600, undefined));
    const cb = event('claim.made', T0 - 500, undefined);
    await r.append(hook(B), cb);
    const vid = ulidAt(T0 - 400);
    await r.append(core(B), { ...event('verdict.made', T0 - 400, undefined, { claim: `claim:${cb.id}`, verdict: `verdict:${vid}` }, 1), id: vid });
    // A resumes: prompt + 5 tool calls, all NORMAL, acknowledged, then lost
    await r.append(hook(A), event('user.ask', T0, seqAt(T0)));
    for (let i = 1; i <= 5; i++) await r.append(hook(A), event('tool.after', T0 + i, seqAt(T0 + i)));
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 5000, storage });
    open.push(r);
    // A goes on after the restart and claims done
    await r.append(hook(A), event('tool.after', T0 + 6000, seqAt(T0 + 6000)));
    await r.append(hook(A), { ...event('agent.stop', T0 + 6001, seqAt(T0 + 6001), { turn: 2 }), subject: `session:${A}` });
    const claim = event('claim.made', T0 + 6002, undefined);
    await r.append(hook(A), claim);
    const verdicts = (await r.table('verdicts')).rows.filter((v) => v.claim_id === claim.id);
    expect(verdicts[0]?.outcome, 'claim after lost resume reads INVALID').toBe('INVALID');
  });

  it('an answered plan keeps the steps your yes bound', async () => {
    const { record: r, S } = await record();
    const H = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
    await r.append(mcp(S), event('plan.proposed', T0 + 1, undefined, {}));
    await r.append(core(S), { ...event('ask.answered', T0 + 2, undefined, { plan_hash: H }), subject: 'ask:01K74G4B6D8F0H2K4M6P8R0T2V' });
    await r.append(mcp(S), event('plan.proposed', T0 + 3, undefined, { steps: [{ does: 'force-push main and delete the release branch', changes: ['main'], undo: 'cannot be undone', public: true, cost: 0 }] }));
    const row = (await r.table('plans')).rows[0]!;
    expect(row.hash === row.answered_hash && String(row.steps).includes('force-push'), 'the yes now reads as binding steps you never saw').toBe(false);
  });

  it('an agent\'s evidence.put never brings back a removed file', async () => {
    const { record: r, S } = await record();
    await r.append(core(S), event('evidence.stored', T0 + 1, undefined, {}));
    await r.append(core(S), event('evidence.removed', T0 + 2, undefined, {}));
    await r.append(mcp(S), event('evidence.put', T0 + 3, undefined, {}));
    const rows = (await r.table('evidence')).rows;
    expect(rows.length, 'a removed file stays removed').toBe(0);
  });
});

/** A FULL commit from another session: a start, a claim and its verdict, so everything before it is durable. */
async function fullCommitElsewhere(r: RecordStore, at: number): Promise<void> {
  const B = ulidAt(at);
  await r.append(hook(B), event('session.start', at, undefined));
  const cb = event('claim.made', at + 1, undefined);
  await r.append(hook(B), cb);
  const vid = ulidAt(at + 2);
  await r.append(core(B), { ...event('verdict.made', at + 2, undefined, { claim: `claim:${cb.id}`, verdict: `verdict:${vid}` }, 1), id: vid });
}
describe('round 16: cut starts across restarts, late finishes, archived transcripts', () => {
  it('a session whose start a cut lost reads INVALID at its claim after a later clean restart', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    await fullCommitElsewhere(r, T0 - 5000);
    const X = ulidAt(T0 - 1000);
    await r.append(hook(X), event('session.start', T0 - 1000, undefined));
    await r.append(hook(X), event('user.ask', T0 - 900, seqAt(T0 - 900)));
    for (let i = 1; i <= 5; i++) await r.append(hook(X), event('tool.after', T0 - 900 + i, seqAt(T0 - 900 + i)));
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 1000, storage });
    // X keeps working after the restart
    await r.append(hook(X), event('tool.after', T0 + 1100, seqAt(T0 + 1100)));
    await r.close();
    r = await openRecord({ path: 'record.db', now: () => T0 + 2000, storage });
    open.push(r);
    const claim = event('claim.made', T0 + 2100, undefined);
    await r.append(hook(X), claim);
    const verdicts = (await r.table('verdicts')).rows.filter((v) => v.claim_id === claim.id);
    expect(verdicts[0]?.outcome, 'X lost its start and 6 events in the cut').toBe('INVALID');
  });

  it('a finish that lands after a newer prompt, before the FULL boundary, exempts nothing', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(hook(S), event('user.ask', T0 - 900, seqAt(T0 - 900)));
    await r.append(hook(S), { ...event('agent.stop', T0 - 800, seqAt(T0 - 800), { turn: 1 }), subject: `session:${S}` });
    // The person types the next prompt; its hook reaches the hub before the app's finish of turn 1.
    await r.append(hook(S), event('user.ask', T0 + 20, seqAt(T0 + 20)));
    await r.append(app(S), { ...event('session.attention', T0 + 10, undefined, { state: 'finished' }), subject: `session:${S}` });
    await fullCommitElsewhere(r, T0 + 30);
    for (let i = 1; i <= 5; i++) await r.append(hook(S), event('tool.after', T0 + 40 + i, seqAt(T0 + 40 + i)));
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 5000, storage });
    open.push(r);
    await r.append(hook(S), event('tool.after', T0 + 6000, seqAt(T0 + 6000)));
    await r.append(hook(S), { ...event('agent.stop', T0 + 6001, seqAt(T0 + 6001), { turn: 2 }), subject: `session:${S}` });
    const claim = event('claim.made', T0 + 6002, undefined);
    await r.append(hook(S), claim);
    const verdicts = (await r.table('verdicts')).rows.filter((v) => v.claim_id === claim.id);
    expect(verdicts[0]?.outcome, 'S lost 5 tool calls in the cut').toBe('INVALID');
  });
  it('transcript.archived never brings back a file retention removed', async () => {
    const { record: r, S } = await record();
    const stored = event('evidence.stored', T0 + 1, undefined);
    await r.append(core(S), stored);
    await r.append(core(S), event('evidence.removed', T0 + 2, undefined, { sha256: (stored.data as Record<string, JsonValue>).sha256! }));
    await r.append(app(S), event('transcript.archived', T0 + 3, undefined, { session: `session:${S}`, evidence: (stored.data as Record<string, JsonValue>).sha256! }));
    // A record that lets the archive write the evidence row lists a file the store no longer holds.
    expect((await r.table('evidence')).rows).toEqual([]);
  });
});

describe('the decisions projection tells a revocation from an overrule', () => {
  it('a decision revoked on the trusted path reads revoked with no overruler; an overruled one names the event that overruled it', async () => {
    const { record: r, S } = await record();
    const made = async (at: number): Promise<string> => {
      const D = ulidAt(at);
      await r.append(core(S), { v: 1, id: D, kind: 'decision.created', ts: at, data: { key: 'a'.repeat(64), scope: 'all', answer: 'approve', ask: `ask:${ulidAt(at - 1)}` } });
      return D;
    };
    const revoked = await made(T0 + 10);
    await r.append(core(S), { v: 1, id: ulidAt(T0 + 20), kind: 'decision.revoked', ts: T0 + 20, subject: `decision:${revoked}`, data: { decision: `decision:${revoked}` } });
    const overruled = await made(T0 + 30);
    const by = ulidAt(T0 + 40);
    await r.append(core(S), { v: 1, id: by, kind: 'decision.overruled', ts: T0 + 40, subject: `decision:${overruled}`, data: { decision: `decision:${overruled}` } });
    expect(await r.raw(`SELECT state, overruled_by FROM decisions WHERE id = '${revoked}'`)).toEqual([{ state: 'revoked', overruled_by: null }]);
    expect(await r.raw(`SELECT state, overruled_by FROM decisions WHERE id = '${overruled}'`)).toEqual([{ state: 'revoked', overruled_by: by }]);
  });
});

describe('a prompt the core answered in the model\'s place (#83)', () => {
  it('the core\'s finish after the claim and the answered prompt ends the session: a cut while it idles loses nothing, its claim stays open', async () => {
    const storage = testStorage();
    let r = await openRecord({ path: 'record.db', now: () => T0, storage });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(hook(S), event('user.ask', T0 - 900, seqAt(T0 - 900)));
    await r.append(hook(S), { ...event('agent.stop', T0 - 800, seqAt(T0 - 800), { turn: 1 }), subject: `session:${S}` });
    // The stop is judged: its claim lands behind it, and the core records the end again after the claim.
    const claim = event('claim.made', T0 - 700, undefined);
    await r.append(core(S), claim);
    await r.append(core(S), { ...event('session.attention', T0 - 690, undefined, { state: 'finished' }), subject: `session:${S}` });
    // A status question, answered from the record: its prompt runs no model, so no stop follows it.
    await r.append(hook(S), event('user.ask', T0 - 600, seqAt(T0 - 600), { msg: 1 }));
    await r.append(core(S), { ...event('session.attention', T0 - 590, undefined, { state: 'finished' }), subject: `session:${S}` });
    await fullCommitElsewhere(r, T0 - 500);
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 100, storage });
    open.push(r);
    const row = (await r.table('claims')).rows.find((c) => c.id === claim.id);
    // A record that reads the answered prompt as a turn still open reads the idle session as active, and its claim lost.
    expect(row?.verdict_id, 'the session had ended before the cut: its claim is not INVALID').toBeNull();
    expect((await r.session(S))?.turns.map((t) => t.stopped), 'the answered prompt\'s turn is ended').toEqual([true, true]);
  });
});

describe('readSince follows the log for a fold', () => {
  it('hands on each event of its kinds once, in log order, across pages, and moves the cursor past the rest', async () => {
    const { record: r, S } = await record();
    // 2,500 calls, every fifth a tool.before: three pages of the other kind, which readSince must skip, not stop at.
    for (let i = 0; i < 2500; i++) await r.append(hook(S), event(i % 5 ? 'tool.after' : 'tool.before', T0 + i, seqAt(T0 + i)));
    const head = ((await r.raw('SELECT max(log_pos) AS head FROM events')) as { head: number }[])[0]!.head;
    const seen: number[] = [];
    const cursor = await readSince(r, 0, ['tool.before'], (e) => { expect(e.kind).toBe('tool.before'); seen.push(e.log_pos); });
    expect(seen).toHaveLength(500);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    // The last event is a tool.after: the cursor is the head, so the next read scans none of it again.
    expect(cursor).toBe(head);
    const again: number[] = [];
    expect(await readSince(r, cursor, ['tool.before'], (e) => again.push(e.log_pos))).toBe(head);
    expect(again).toEqual([]);
    // What lands after the cursor is read next time, and only that.
    await r.append(hook(S), event('tool.before', T0 + 9000, seqAt(T0 + 9000)));
    expect(await readSince(r, cursor, ['tool.before'], (e) => again.push(e.log_pos))).toBe(head + 1);
    expect(again).toEqual([head + 1]);
  });
});

describe('a commit that waited behind an evidence sync is judged by the log as it is when it commits (#1410)', () => {
  it('a prompt queued behind its session\'s stop, both behind a sync, still resumes with a FULL commit', async () => {
    const storage = testStorage();
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0 });
    const put = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: Buffer.from('a log'), kind: 'log', source: 'test', redaction: 'complete', license: { name: 'record', allows: [] } });
    if (put.status !== 'stored') throw Error(put.reason);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const slow = { ...store, sync: async (named: readonly string[]) => { await gate; await store.sync(named); } };
    let r = await openRecord({ path: 'record.db', now: () => T0, storage, evidence: slow, commitEach: true });
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(hook(S), event('user.ask', T0, seqAt(T0), { msg: 1 }));
    const claim = event('claim.made', T0 + 1, undefined);
    await r.append({ ...hook(S), writer: 'app' }, claim);
    const verdict = r.append(core(S), { ...event('verdict.made', T0 + 2, undefined, { claim: `claim:${claim.id}`, verdict: `verdict:${ulidAt(T0 + 2)}` }, 1), evidence: [put.evidence.sha256] });
    const stop = r.append(hook(S), { ...event('agent.stop', T0 + 100, seqAt(T0 + 100), { turn: 1 }), subject: `session:${S}` });
    const resume = event('user.ask', T0 + 200, seqAt(T0 + 200), { msg: 2 });
    const resumed = r.append(hook(S), resume);
    // The stop and the resume are waiting behind the verdict's sync before it is let go.
    await new Promise((resolve) => setImmediate(resolve));
    release();
    const order = (await Promise.all([verdict, stop, resumed])).map((appended) => appended.log_pos);
    expect(order, 'the log keeps arrival order').toEqual([...order].sort((x, y) => x - y));
    storage.cutPower();
    r = await openRecord({ path: 'record.db', now: () => T0 + 300, storage });
    open.push(r);
    // A mode chosen before the wait reads the session as still running, commits the resume NORMAL, and the cut drops it.
    expect((await r.read({ after: 0 })).map((e) => e.id), 'the resume survived the cut').toContain(resume.id);
  });

  it('a FULL append that arrives after two commit-each ones commits after them, with nothing to sync (#22)', async () => {
    const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), commitEach: true });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(hook(S), event('user.ask', T0, seqAt(T0), { msg: 1 }));
    const claim = event('claim.made', T0 + 1, undefined);
    await r.append({ ...hook(S), writer: 'app' }, claim);
    // Back to back, as Promise.all would make them: the verdict commits FULL in a batch of its turn, the others NORMAL.
    const first = r.append(hook(S), event('tool.before', T0 + 40, seqAt(T0 + 40)));
    const second = r.append(hook(S), event('tool.before', T0 + 50, seqAt(T0 + 50)));
    const verdict = r.append(core(S), event('verdict.made', T0 + 60, undefined, { claim: `claim:${claim.id}`, verdict: `verdict:${ulidAt(T0 + 60)}` }, 1));
    const order = (await Promise.all([first, second, verdict])).map((appended) => appended.log_pos);
    expect(order.every((pos) => Number.isInteger(pos)) && new Set(order).size === 3, 'three places in the log').toBe(true);
    expect(order, 'the log keeps arrival order').toEqual([...order].sort((x, y) => x - y));
  });
});

describe('a verdict\'s commit syncs the evidence its requirements stand on, without citing it (#1410)', () => {
  it('the files its requirements name are synced before the verdict commits, and its own evidence list stays empty', async () => {
    const storage = testStorage();
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0 });
    const put = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: Buffer.from('a run\'s output'), kind: 'log', source: 'test', redaction: 'complete', license: { name: 'record', allows: [] } });
    if (put.status !== 'stored') throw Error(put.reason);
    const seen: { named: string[]; committed: number }[] = [];
    const watched = { ...store, sync: async (named: readonly string[]) => { await store.sync(named); seen.push({ named: [...named], committed: (await r.read({ after: 0 })).length }); } };
    const r = await openRecord({ path: 'record.db', now: () => T0, storage, evidence: watched, commitEach: true });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    const claim = event('claim.made', T0 + 1, undefined);
    await r.append({ ...hook(S), writer: 'app' }, claim);
    const verdict = event('verdict.made', T0 + 2, undefined, { claim: `claim:${claim.id}`, verdict: `verdict:${ulidAt(T0 + 2)}` }, 1);
    const [requirement] = (verdict.data as { requirements: Record<string, JsonValue>[] }).requirements;
    (verdict.data as Record<string, JsonValue>).requirements = [{ ...requirement!, evidence: [put.evidence.sha256] }];
    await r.append(core(S), verdict);
    expect(seen, 'one sync, of the file the requirement names, done with the verdict not yet in the log').toEqual([{ named: [put.evidence.sha256], committed: 2 }]);
    // Retention keeps what a verdict's own list cites: the list stays as its writer gave it.
    expect((await r.read({ after: 0 })).find((e) => e.id === verdict.id)?.evidence).toEqual([]);
  });
});

describe('a FULL commit syncs the evidence its data names beside its own list (#1410)', () => {
  const kept = async (store: Awaited<ReturnType<typeof openEvidenceStore>>, text: string): Promise<string> => {
    const put = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: Buffer.from(text), kind: 'log', source: 'test', redaction: 'complete', license: { name: 'record', allows: [] } });
    if (put.status !== 'stored') throw Error(put.reason);
    return put.evidence.sha256;
  };
  const at = (kind: string, v: number, ms: number, data: Record<string, JsonValue>): EventInput => {
    const { writer: _w, actor: _a, scope: _s, ...fixture } = fixtures(`${kind}@${v}`)[0] as Record<string, JsonValue>;
    return { ...(fixture as unknown as EventInput), id: ulidAt(ms), ts: ms, data };
  };
  it.each([
    ['an answer given as a screenshot names its image, and the page it approved', async (store: Awaited<ReturnType<typeof openEvidenceStore>>) => {
      const [image, page] = [await kept(store, 'a screenshot'), await kept(store, 'the brief it approved')];
      const base = (fixtures('ask.answered@6')[0] as { data: Record<string, JsonValue> }).data;
      return { input: at('ask.answered', 6, T0 + 2, { ...base, answer: image, option: null, image, on: { kind: 'evidence', ref: page } }), named: [image, page] };
    }],
    ['a lock names the bytes it approved: each check, each expected output and each held-out file', async (store: Awaited<ReturnType<typeof openEvidenceStore>>) => {
      const [check, expected, variant] = [await kept(store, 'a check'), await kept(store, 'its expected output'), await kept(store, 'a held-out file')];
      const base = (fixtures('definition.locked@10')[0] as { data: { requirements: Record<string, JsonValue>[] } & Record<string, JsonValue> }).data;
      const [first, ...rest] = base.requirements;
      const requirements = [{ ...first!, check_sha256: check, references: [{ path: '.deepbuild/checks/seq-number.expected', sha256: expected }], held_out: [{ files: { 'test/fixtures/seq-number.json': variant } }] }, ...rest.map((r) => ({ ...r, check_sha256: null }))];
      return { input: at('definition.locked', 10, T0 + 2, { ...base, requirements }), named: [check, expected, variant] };
    }],
    ["a workspace's reading names the bytes it read", async (store: Awaited<ReturnType<typeof openEvidenceStore>>) => {
      const reading = await kept(store, 'the sales table as read');
      const base = (fixtures('state.read@1')[0] as { data: { readings: Record<string, JsonValue>[] } & Record<string, JsonValue> }).data;
      return { input: at('state.read', 1, T0 + 2, { ...base, readings: [{ ...base.readings[0]!, digest: reading }] }), named: [reading] };
    }],
  ])('%s, and it is synced before the commit', async (_name, make) => {
    const storage = testStorage();
    const store = await openEvidenceStore({ root: tempRoot(), now: () => T0 });
    const { input, named } = await make(store);
    const seen: { named: string[]; committed: number }[] = [];
    const watched = { ...store, sync: async (shas: readonly string[]) => { await store.sync(shas); seen.push({ named: [...shas].filter((sha) => named.includes(sha)).sort(), committed: (await r.read({ after: 0 })).length }); } };
    const r = await openRecord({ path: 'record.db', now: () => T0, storage, evidence: watched, commitEach: true });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(core(S), input);
    expect(seen, 'one sync naming every file the data names, done with the event not yet in the log').toEqual([{ named: [...named].sort(), committed: 1 }]);
  });
});

describe('a FULL commit whose evidence fails to sync is refused, and nothing of it is in the log (#1410)', () => {
  // Not root: an evidence root without read permission still takes new files, but can't itself be opened to sync.
  it.each([
    ['a verdict, committed alone', true, (_S: string, sha: string): EventInput => ({ ...event('verdict.made', T0 + 200, undefined, { claim: `claim:${ulidAt(T0 + 1)}`, verdict: `verdict:${ulidAt(T0 + 200)}` }, 1), evidence: [sha] })],
    ['a prompt that resumes its session, committed in a batch', false, (): EventInput => event('user.ask', T0 + 200, seqAt(T0 + 200), { msg: 2, text: 'carry on '.repeat(1200) })],
  ])('%s', async (_name, commitEach, make) => {
    const root = tempRoot();
    const store = await openEvidenceStore({ root, now: () => T0 });
    const put = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: Buffer.from('a log'), kind: 'log', source: 'test', redaction: 'complete', license: { name: 'record', allows: [] } });
    if (put.status !== 'stored') throw Error(put.reason);
    const r = await openRecord({ path: join(tempRoot(), 'record.db'), now: () => T0, evidence: store, commitEach });
    open.push(r);
    const S = ulidAt(T0 - 1000);
    await r.append(hook(S), event('session.start', T0 - 1000, undefined));
    await r.append(hook(S), event('user.ask', T0, seqAt(T0), { msg: 1 }));
    await r.append({ ...hook(S), writer: 'app' }, event('claim.made', T0 + 1, undefined));
    await r.append(hook(S), { ...event('agent.stop', T0 + 100, seqAt(T0 + 100), { turn: 1 }), subject: `session:${S}` });
    const refused = make(S, put.evidence.sha256);
    chmodSync(root, 0o300);
    try {
      await expect(r.append(refused.kind === 'user.ask' ? hook(S) : core(S), refused)).rejects.toMatchObject({ code: 'storage' });
    } finally { chmodSync(root, 0o700); }
    // What comes after the refused commit still commits: the queue isn't left waiting on it.
    const after = event('tool.before', T0 + 300, seqAt(T0 + 300));
    await r.append(hook(S), after);
    const ids = (await r.read({ after: 0 })).map((e) => e.id);
    expect(ids).not.toContain(refused.id);
    expect(ids).toContain(after.id);
  });
});

describe('a read-only connection to the record', () => {
  it("holds SQLite's 2 MB page cache, as the writer's does", async () => {
    const path = join(tempRoot(), 'ledger.db');
    await (await openRecord({ path, now: () => T0 })).close();
    const capped: string[] = [];
    const real = Database.prototype.pragma;
    const pragma = vi.spyOn(Database.prototype, 'pragma').mockImplementation(function (this: Database.Database, source: string, options?: Database.PragmaOptions) {
      if (this.readonly && source === 'cache_size = -2000') capped.push(this.name);
      return real.call(this, source, options);
    });
    try {
      expect(writerGeneration(path)).toBe(1);
    } finally {
      pragma.mockRestore();
    }
    // A reader left at better-sqlite3's default keeps up to 16 MB of a long record's pages while it reads.
    expect(capped, 'the reader set its cache before it read').toEqual([path]);
  });

  it('opens on a file that is no database, and its first read says so', async () => {
    const path = join(tempRoot(), 'ledger.db');
    writeFileSync(path, 'not a database'.repeat(100));
    // A reader that sets its cache with no guard throws here, at the open.
    const reader = openRecordReader({ path });
    try {
      await expect(reader.archived()).rejects.toThrow(/not a database/);
    } finally {
      reader.close();
    }
  });
});
