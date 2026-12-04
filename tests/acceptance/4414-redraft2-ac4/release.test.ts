import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openRecord, ulid, type Connection, type RecordStore } from '@deepbuild/record';
import { openLeases, type LeaseTable } from '@deepbuild/leases';

const TAG = '#4414.afeeed1f';
const T0 = Date.UTC(2026, 11, 3, 12, 0, 0);
const now = (): number => T0;
const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const slot = { host: 'local', kind: 'cpu.slot', key: 'gate' };
const START = 'Thu Dec  3 12:00:00 2026';

let dir: string;
let record: RecordStore;
let seq = 0;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-4414-ac4-'));
  record = await openRecord({ path: join(dir, 'record.db'), now });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

const append = (kind: string, v: number, run: string, data: Record<string, unknown>) =>
  record.append(core, { v, id: ulid(T0 + ++seq), kind, subject: run, ts: T0, data: data as never });
const starting = (run: string) => append('process.starting', 1, run, { run, cwd: dir });
const tracked = (run: string, pid: number) => append('process.tracked', 1, run, { run, pid, start: START, pgid: pid, cwd: dir, token: null });
const ended = (run: string, pid: number) => append('process.ended', 2, run, { run, pid, used: { memory_peak_mb: null, cpu_s: null } });

const open = (): Promise<LeaseTable> => openLeases({ record, now, cores: 8 });

async function runLease(table: LeaseTable, run: string): Promise<string> {
  const holder = `session:${ulid(T0 + ++seq)}`;
  const r = await table.lease({ holder, run }, slot, 'exclusive');
  if (r.status !== 'granted') throw Error(`the run's lease is granted: ${JSON.stringify(r)}`);
  return r.lease.id;
}

async function attempt(table: LeaseTable, id: string): Promise<{ ended: number | undefined; error?: string }> {
  try {
    return { ended: await table.release(id, []) };
  } catch (error) {
    return { ended: undefined, error: String(error) };
  }
}

const released = async (id: string): Promise<boolean> =>
  (await record.read({ after: 0, kinds: ['lease.released'] })).some((e) => e.subject === id);

const heldIds = async (table: LeaseTable): Promise<string[]> => (await table.leases()).map((v) => v.lease.id);

describe('release() of a run lease waits for the proof of its processes', () => {
  it(`${TAG} refuses release between process.starting and process.tracked, and the lease stays held`, async () => {
    const run = `run:${ulid(T0 + ++seq)}`;
    const table = await open();
    const id = await runLease(table, run);
    await starting(run);
    const outcome = await attempt(table, id);
    expect(outcome.ended, `release before process.tracked ended the lease at ${String(outcome.ended)}: its process may be starting`).toBeUndefined();
    expect(await released(id), 'the record holds no lease.released for it').toBe(false);
    expect(await heldIds(table), 'the table still holds it').toContain(id);
    expect(await heldIds(await open()), 'a table folded fresh from the record still holds it').toContain(id);
  });

  it(`${TAG} refuses release while a tracked process of the run runs, and releases it after process.ended`, async () => {
    const run = `run:${ulid(T0 + ++seq)}`;
    const table = await open();
    const id = await runLease(table, run);
    await starting(run);
    await tracked(run, 4242);
    const refused = await attempt(table, id);
    expect(refused.ended, 'release while pid 4242 of the run runs is refused').toBeUndefined();
    expect(await released(id), 'the record holds no lease.released while it runs').toBe(false);
    expect(await heldIds(table), 'the table still holds it').toContain(id);
    expect(await heldIds(await open()), 'a table folded fresh from the record still holds it').toContain(id);
    await ended(run, 4242);
    const done = await attempt(table, id);
    expect(done.error, 'release after process.ended is not refused').toBeUndefined();
    expect(done.ended, 'release after process.ended ends the lease at the table clock').toBe(T0);
    expect(await released(id), 'the record holds its lease.released').toBe(true);
    expect(await heldIds(table), 'the table no longer holds it').not.toContain(id);
    expect(await heldIds(await open()), 'nor does a table folded fresh from the record').not.toContain(id);
  });

  it(`${TAG} ends the lease of a run with no process event at all`, async () => {
    const run = `run:${ulid(T0 + ++seq)}`;
    const table = await open();
    const id = await runLease(table, run);
    const done = await attempt(table, id);
    expect(done.error, 'release of a run with no recorded process is not refused').toBeUndefined();
    expect(done.ended, 'release ends the lease at the table clock').toBe(T0);
    expect(await released(id), 'the record holds its lease.released').toBe(true);
    expect(await heldIds(table), 'the table no longer holds it').not.toContain(id);
    expect(await heldIds(await open()), 'nor does a table folded fresh from the record').not.toContain(id);
  });
});
