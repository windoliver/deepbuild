// The lease table's rule beyond #237's acceptance suite: its state is a function of the record. A table opened
// again on the log keeps each lease with the run whose processes hold it open, so a holder that ends while its
// run's process still runs keeps the lease until the supervisor's proof; and a lease the supervisor recorded for
// a run is in the same table, so a session's lease on its key is refused until the supervisor releases it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openRecord, ulid, type Connection, type RecordStore } from '@deepbuild/record';
import { openLeases } from '../src/index.js';

const T0 = Date.UTC(2026, 9, 24, 12, 0, 0);
const now = (): number => T0;
const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const port = { host: 'local', kind: 'port', key: '3000' };
const PORT = { name: 'port', match: 'exact', cap: 1000, cooldown: 0, cost: 0 };

let dir: string;
let record: RecordStore;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-leases-'));
  record = await openRecord({ path: join(dir, 'record.db'), now });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});
const append = (connection: Connection, kind: string, subject: string, data: Record<string, unknown>) =>
  record.append(connection, { v: 1, id: ulid(T0), kind, subject, ts: T0, data: data as never });
const endSession = (holder: string) =>
  append({ writer: 'hook', actor: 'you', scope: 'you', session: holder.slice('session:'.length), agent: 'claude-code' }, 'session.end', holder, { reason: 'prompt_input_exit' });

describe('a table opened again on the log', () => {
  it('keeps a lease open while a process of its run runs, and releases it on the proof', async () => {
    const run = `run:${ulid(T0)}`;
    const holder = `session:${ulid(T0)}`;
    await append(core, 'process.tracked', run, { run, pid: 4242, start: 'Sat Oct 24 12:00:00 2026', pgid: 4242, cwd: dir, token: null });
    const first = await openLeases({ record, now });
    await first.declare('env-local', PORT);
    expect((await first.lease({ holder, run }, port, 'exclusive')).status).toBe('granted');

    const again = await openLeases({ record, now });
    await again.declare('env-local', PORT);
    await endSession(holder);
    await again.tick();
    expect((await again.leases()).map((v) => v.lease.holder), 'still held while pid 4242 of its run runs').toEqual([holder]);
    const ended = await append(core, 'process.ended', run, { run, pid: 4242 });
    await again.tick();
    expect(await again.leases()).toEqual([]);
    const [released] = (await record.read({ after: ended.log_pos })).filter((e) => e.kind === 'lease.released');
    expect((released?.data as { proof?: string[] }).proof).toHaveLength(2);
  });

  it('ends only the lease a release names, when its holder holds another on the same key', async () => {
    const table = await openLeases({ record, now });
    await table.declare('env-local', PORT);
    const a = await table.lease({ holder: 'ext:acme/x' }, port, 'exclusive');
    const b = await table.lease({ holder: 'ext:acme/x' }, port, 'exclusive');
    if (a.status !== 'granted' || b.status !== 'granted') throw Error('both are granted to one holder');
    await table.release(b.lease.id, []);
    expect((await table.leases()).map((v) => v.lease.id), 'the other lease is still held').toEqual([a.lease.id]);
    const again = await openLeases({ record, now });
    expect((await again.leases()).map((v) => v.lease.id), 'and so it reads from the log').toEqual([a.lease.id]);
  });

  it("refuses one holder's run an exclusive key another of its runs holds, and grants it to the same run", async () => {
    const table = await openLeases({ record, now });
    await table.declare('env-local', PORT);
    const [a, b] = [`run:${ulid(T0)}`, `run:${ulid(T0 + 1)}`];
    expect((await table.lease({ holder: 'ext:acme/x', run: a }, port, 'exclusive')).status).toBe('granted');
    const refused = await table.lease({ holder: 'ext:acme/x', run: b }, port, 'exclusive');
    expect(refused.status === 'refused' && refused.message, 'a process of the other run may still use it').toMatch(/held by ext:acme\/x/);
    expect((await table.lease({ holder: 'ext:acme/x', run: a }, port, 'exclusive')).status).toBe('granted');
  });

  it("ends a package's lease once every process of its run is proven gone, citing the proof; the supervisor's own waits for it", async () => {
    const run = `run:${ulid(T0)}`;
    await append(core, 'process.tracked', run, { run, pid: 4242, start: 'Sat Oct 24 12:00:00 2026', pgid: 4242, cwd: dir, token: null });
    await append(core, 'lease.acquired', run, { resource: { ...port, key: '3001' }, holder: 'core', mode: 'exclusive', expires: T0 + 60_000 });
    const table = await openLeases({ record, now });
    await table.declare('env-local', PORT);
    expect((await table.lease({ holder: 'ext:acme/x', run }, port, 'exclusive')).status).toBe('granted');
    await table.tick();
    expect((await table.leases()).map((v) => v.lease.holder), 'both held while pid 4242 runs').toEqual(['core', 'ext:acme/x']);
    const ended = await append(core, 'process.ended', run, { run, pid: 4242 });
    await table.tick();
    expect((await table.leases()).map((v) => v.lease.holder), 'the supervisor releases its own').toEqual(['core']);
    const after = await record.read({ after: ended.log_pos - 1 });
    expect(after.filter((e) => e.kind === 'lease.released').map((e) => (e.data as { proof: string[] }).proof)).toEqual([[after[0]!.id]]);
  });

  it('ends a lease once when its holder releases it while a tick ends it too', async () => {
    const run = `run:${ulid(T0)}`;
    await append(core, 'process.tracked', run, { run, pid: 4242, start: 'Sat Oct 24 12:00:00 2026', pgid: 4242, cwd: dir, token: null });
    const ended = await append(core, 'process.ended', run, { run, pid: 4242 });
    let t = T0;
    const table = await openLeases({ record, now: () => t, lease_ms: 1000 });
    await table.declare('env-local', PORT);
    const granted = await table.lease({ holder: 'ext:acme/x', run }, port, 'exclusive');
    if (granted.status !== 'granted') throw Error('granted');
    t = T0 + 2000;
    await Promise.all([table.tick(), table.release(granted.lease.id, [])]);
    expect((await record.read({ after: ended.log_pos })).filter((e) => e.kind === 'lease.released'), 'one lease.released').toHaveLength(1);
  });

  it('records nothing of a lease after its release, when a tick reaches it while the release is appended', async () => {
    let t = T0;
    const table = await openLeases({ record, now: () => t, lease_ms: 1000 });
    await table.declare('env-local', PORT);
    const granted = await table.lease({ holder: 'ext:acme/x' }, port, 'exclusive');
    if (granted.status !== 'granted') throw Error('granted');
    t = T0 + 2000;
    await Promise.all([table.release(granted.lease.id, []), table.tick()]);
    const kinds = (await record.read({ after: 0 })).filter((e) => e.subject === granted.lease.id).map((e) => e.kind);
    expect(kinds, 'the lease ends with its release').toEqual(['lease.acquired', 'lease.released']);
  });

  it('holds a lease the supervisor recorded for a run, until the supervisor releases it', async () => {
    const run = `run:${ulid(T0)}`;
    const lease = { resource: port, holder: 'core', mode: 'exclusive', expires: T0 + 60_000 };
    await append(core, 'lease.acquired', run, lease);
    const table = await openLeases({ record, now });
    await table.declare('env-local', PORT);
    const refused = await table.lease({ holder: `session:${ulid(T0)}` }, port, 'exclusive');
    expect(refused.status === 'refused' && refused.message).toMatch(/held by core/);
    await append(core, 'lease.released', run, lease);
    expect((await table.lease({ holder: `session:${ulid(T0)}` }, port, 'exclusive')).status).toBe('granted');
  });

  it("ends a session's lease on the session.end its agent's hook wrote, which names the session by its raw ID alone", async () => {
    const table = await openLeases({ record, now });
    await table.declare('env-local', PORT);
    expect((await table.lease({ holder: 'session:3f2a9c1e' }, port, 'exclusive')).status).toBe('granted');
    await record.append({ writer: 'hook', actor: 'you', scope: 'you', session: '3f2a-9c1e', agent: 'claude-code' }, { v: 1, id: ulid(T0), kind: 'session.end', ts: T0, data: { reason: 'prompt_input_exit' } });
    await table.tick();
    expect(await table.leases()).toEqual([]);
  });

  it('keeps the lease of a session that started again after its end', async () => {
    const hook: Connection = { writer: 'hook', actor: 'you', scope: 'you', session: '3f2a-9c1e', agent: 'claude-code' };
    await record.append(hook, { v: 1, id: ulid(T0), kind: 'session.end', ts: T0, data: { reason: 'prompt_input_exit' } });
    await record.append(hook, { v: 1, id: ulid(T0), kind: 'session.start', ts: T0, data: { agent: 'claude-code', worktree: dir, branch: null, thread: 't1' } });
    const table = await openLeases({ record, now });
    await table.declare('env-local', PORT);
    expect((await table.lease({ holder: 'session:3f2a9c1e' }, port, 'exclusive')).status).toBe('granted');
    await table.tick();
    expect((await table.leases()).map((v) => v.lease.holder)).toEqual(['session:3f2a9c1e']);
  });
});

describe('a release and a grant race what the record has not yet read', () => {
  it("refuses a session's release of a run lease while the run's process is starting and not yet tracked, and releases it once its process is proven gone", async () => {
    const table = await openLeases({ record, now });
    await table.declare('env-local', PORT);
    const run = `run:${ulid(T0)}`;
    const granted = await table.lease({ holder: `session:${ulid(T0)}`, run }, port, 'exclusive');
    if (granted.status !== 'granted') throw Error('the lease is granted');
    await append(core, 'process.starting', run, { run, cwd: dir });
    await expect(table.release(granted.lease.id, [])).rejects.toThrow(/starting/);
    expect((await table.leases()).map((v) => v.lease.id)).toEqual([granted.lease.id]);
    await append(core, 'process.tracked', run, { run, pid: 4243, start: 'Sat Oct 24 12:00:00 2026', pgid: 4243, cwd: dir, token: null });
    await expect(table.release(granted.lease.id, [])).rejects.toThrow(/4243/);
    await append(core, 'process.ended', run, { run, pid: 4243 });
    expect(await table.release(granted.lease.id, [])).toBe(T0);
    expect(await table.leases()).toEqual([]);
  });

  it("releases a session's run lease whose run's start was cleaned up before any process was tracked", async () => {
    const table = await openLeases({ record, now });
    await table.declare('env-local', PORT);
    const run = `run:${ulid(T0)}`;
    const granted = await table.lease({ holder: `session:${ulid(T0)}`, run }, port, 'exclusive');
    if (granted.status !== 'granted') throw Error('the lease is granted');
    await append(core, 'process.starting', run, { run, cwd: dir });
    await append(core, 'run.cleaned', run, { run, outcome: 'clean', left: [], stopped: [] });
    expect(await table.release(granted.lease.id, [])).toBe(T0);
  });

  it('grants one exclusive holder when two tables on one record ask across a slow free check', async () => {
    const opened = [await openLeases({ record, now }), await openLeases({ record, now })];
    const answers: ((free: boolean) => void)[] = [];
    for (const table of opened) await table.declare('env-local', PORT, () => new Promise<boolean>((resolve) => { answers.push(resolve); }));
    const asked = opened.map((table, i) => table.lease({ holder: `session:${ulid(T0 + i)}` }, port, 'exclusive'));
    while (answers.length < 2) await new Promise((r) => setImmediate(r));
    answers[0]!(true);
    const first = await asked[0]!;
    answers[1]!(true);
    const second = await asked[1]!;
    expect([first.status, second.status]).toEqual(['granted', 'refused']);
    expect((await record.table('leases')).rows.filter((r) => r.state === 'held')).toHaveLength(1);
  });

  it("tells a table's caller refused when the record refused its grant to another table's that came first", async () => {
    const opened = [await openLeases({ record, now }), await openLeases({ record, now })];
    let answer: (free: boolean) => void = () => undefined;
    const free = new Promise<boolean>((resolve) => { answer = resolve; });
    for (const table of opened) await table.declare('env-local', PORT, () => free);
    const asked = opened.map((table, i) => table.lease({ holder: `session:${ulid(T0 + i)}` }, port, 'exclusive'));
    answer(true);
    const results = await Promise.all(asked);
    expect(results.map((r) => r.status).sort()).toEqual(['granted', 'refused']);
    const held = (await record.table('leases')).rows.filter((r) => r.state === 'held');
    expect(held.map((r) => r.holder)).toEqual(results.flatMap((r) => (r.status === 'granted' ? [r.lease.holder] : [])));
    expect((await Promise.all(opened.map((t) => t.leases()))).map((views) => views.map((v) => v.lease.holder))).toEqual([held.map((r) => r.holder), held.map((r) => r.holder)]);
  });

  it('grants one exclusive holder when one table is asked twice across a slow free check', async () => {
    const table = await openLeases({ record, now });
    const answers: ((free: boolean) => void)[] = [];
    await table.declare('env-local', PORT, () => new Promise<boolean>((resolve) => { answers.push(resolve); }));
    const asked = [0, 1].map((i) => table.lease({ holder: `session:${ulid(T0 + i)}` }, port, 'exclusive'));
    while (answers.length < 2) await new Promise((r) => setImmediate(r));
    answers[1]!(true);
    answers[0]!(true);
    const statuses = (await Promise.all(asked)).map((r) => r.status).sort();
    expect(statuses).toEqual(['granted', 'refused']);
  });
});
