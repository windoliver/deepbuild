import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { openRecord, ulid, type Connection, type EventInput, type RecordStore } from '@deepbuild/record';
import { openLeases, type Lease, type LeaseKind, type LeaseResult, type LeaseTable, type Resource } from '@deepbuild/leases';

export const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
export const PLUGIN = 'acme';
export const PORT: LeaseKind = { name: 'test.port', match: 'exact', cap: 100, cooldown: 0, cost: 0 };
export const SCREEN: LeaseKind = { name: 'test.screen', match: 'exact', cap: 100, cooldown: 0, cost: 0 };
export const DAY = 86_400_000;

export const json = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));

export interface World {
  record: RecordStore;
  dir: string;
  openTable(free?: (key: string) => Promise<boolean>): Promise<LeaseTable>;
  close(): Promise<void>;
}

export async function openWorld(): Promise<World> {
  const dir = mkdtempSync(join(tmpdir(), 'ac4414-'));
  const now = (): number => Date.now();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const openTable = async (free?: (key: string) => Promise<boolean>): Promise<LeaseTable> => {
    const table = await openLeases({ record, now, cores: 10, memory: 64 * 2 ** 30 });
    await table.declare(PLUGIN, PORT, free);
    await table.declare(PLUGIN, SCREEN);
    return table;
  };
  return {
    record, dir, openTable,
    close: async () => {
      await record.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export async function appendAsCore(record: RecordStore, kind: string, v: number, data: Record<string, unknown>, subject?: (id: string) => string): Promise<string> {
  const ts = Date.now();
  const id = ulid(ts);
  await record.append(CORE, { v, id, kind, ts, ...(subject ? { subject: subject(id) } : {}), data: data as EventInput['data'] });
  return id;
}

export const appendLeaseAcquired = (record: RecordStore, holder: string, resource: Resource, mode: 'exclusive' | 'shared'): Promise<string> =>
  appendAsCore(record, 'lease.acquired', 3, { resource, holder, mode, expires: Date.now() + DAY }, (id) => `lease:${id}`);

export async function eventsOfKind(record: RecordStore, kind: string): Promise<{ id: string; subject: string | null; data: Record<string, unknown> }[]> {
  const rows = (await record.raw('SELECT id, subject, data FROM events WHERE kind = ? ORDER BY log_pos', [kind])) as { id: string; subject: string | null; data: string }[];
  return rows.map((r) => ({ id: r.id, subject: r.subject, data: JSON.parse(r.data) as Record<string, unknown> }));
}

export async function heldLeaseRows(record: RecordStore, of?: Resource): Promise<string[]> {
  const { rows } = await record.table('leases');
  return rows
    .filter((r) => r.state === 'held' && (!of || (r.host === of.host && r.kind === of.kind && r.key === of.key)))
    .map((r) => `${String(r.host)} ${String(r.kind)} ${String(r.key)} ${String(r.holder)} ${String(r.mode)}`)
    .sort();
}

export function granted(result: LeaseResult, what: string): Lease {
  expect(result.status, `${what}: expected a grant, got ${json(result)}`).toBe('granted');
  if (result.status !== 'granted') throw Error('unreachable');
  return result.lease;
}
