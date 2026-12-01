import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { openLeases, type Caller, type Lease, type LeaseKind, type LeaseResult, type LeaseTable, type Resource } from '@deepbuild/leases';

export const PLUGIN = 'test-paths';
export const PATHS: LeaseKind = { name: 'test.path', match: 'glob', cap: 1000, cooldown: 0, cost: 0 };
export const path = (key: string): Resource => ({ host: 'local', kind: PATHS.name, key });
export const FIRST: Caller = { holder: 'ext:acme/first' };
export const SECOND: Caller = { holder: 'ext:acme/second' };
export const REFUSED_PROOF = ['not-a-ulid'];
export const json = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));

export interface World {
  record: RecordStore;
  table: LeaseTable;
  reopen(): Promise<LeaseTable>;
  close(): Promise<void>;
}

export async function openWorld(): Promise<World> {
  const dir = mkdtempSync(join(tmpdir(), 'dl3862-'));
  const now = (): number => Date.now();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const reopen = async (): Promise<LeaseTable> => {
    const table = await openLeases({ record, now });
    await table.declare(PLUGIN, PATHS);
    return table;
  };
  const table = await reopen();
  return {
    record, table, reopen,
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
  expect(result.holders.map((l) => l.id), `${what}: the refusal names the held lease`).toContain(blocker.id);
}
