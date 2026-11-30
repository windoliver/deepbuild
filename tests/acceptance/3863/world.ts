import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { openRecord, ulid, type Event, type RecordStore } from '@deepbuild/record';
import { openLeases, type Caller, type Lease, type LeaseKind, type LeaseResult, type LeaseTable, type Resource } from '@deepbuild/leases';

export const PLUGIN = 'test-paths';
export const PATHS: LeaseKind = { name: 'test.path', match: 'glob', cap: 1000, cooldown: 0, cost: 0 };
export const path = (key: string): Resource => ({ host: 'local', kind: PATHS.name, key });
export const holder = (): Caller => ({ holder: `session:${ulid(Date.now())}` });
export const json = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));

export interface World {
  record: RecordStore;
  table: LeaseTable;
  acquired(): Promise<Event[]>;
  close(): Promise<void>;
}

export async function openWorld(): Promise<World> {
  const dir = mkdtempSync(join(tmpdir(), 'dl3863-'));
  const now = (): number => Date.now();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const table = await openLeases({ record, now });
  await table.declare(PLUGIN, PATHS);
  const acquired = async (): Promise<Event[]> => {
    const all: Event[] = [];
    for (let after = 0; ;) {
      const page = await record.read({ after, limit: 1000 });
      all.push(...page);
      if (page.length < 1000) break;
      after = page[page.length - 1]!.log_pos;
    }
    return all.filter((e) => e.kind === 'lease.acquired');
  };
  return {
    record, table, acquired,
    close: async () => {
      await record.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function granted(result: LeaseResult, what: string): Lease {
  expect(result.status, `${what}: expected a grant, got ${json(result)}`).toBe('granted');
  if (result.status !== 'granted') throw Error('unreachable');
  return result.lease;
}

export function refusedAsHeld(result: LeaseResult, blocker: Lease, what: string): void {
  expect(result.status, `${what}: expected a refusal naming ${blocker.id}, got ${json(result)}`).toBe('refused');
  if (result.status !== 'refused') throw Error('unreachable');
  expect(result.reason, `${what}: refused as held`).toBe('held');
  expect(result.holders.map((l) => l.id), `${what}: the refusal names the first holder's lease`).toContain(blocker.id);
  expect(result.holders.map((l) => l.holder), `${what}: the refusal names the first holder`).toContain(blocker.holder);
}
