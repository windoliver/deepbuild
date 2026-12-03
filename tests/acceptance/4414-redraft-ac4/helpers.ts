import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord, ulid, type Connection, type RecordStore } from '@deepbuild/record';
import { openLeases, type LeaseKind, type LeaseResult, type LeaseTable, type Resource } from '@deepbuild/leases';

export const ID = '#4414.afeeed1f';
export const PORTS: LeaseKind = { name: 'test.port', match: 'exact', cap: 1000, cooldown: 0, cost: 0 };
export const port = (key: string): Resource => ({ host: 'local', kind: PORTS.name, key });
export const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
export const SLOW_FREE_MS = 150;
export const json = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));
export const handle = (prefix: 'session' | 'run'): string => `${prefix}:${ulid(Date.now())}`;

export interface World {
  dir: string;
  record: RecordStore;
  open(free?: (key: string) => Promise<boolean>): Promise<LeaseTable>;
  close(): Promise<void>;
}

export async function openWorld(): Promise<World> {
  const dir = mkdtempSync(join(tmpdir(), 'dl4414-'));
  const now = (): number => Date.now();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  return {
    dir,
    record,
    open: async (free) => {
      const table = await openLeases({ record, now });
      await table.declare('test-ports', PORTS, free);
      return table;
    },
    close: async () => {
      await record.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const slowFree = (): ((key: string) => Promise<boolean>) => () => new Promise((resolve) => setTimeout(() => resolve(true), SLOW_FREE_MS));

export async function trackProcess(world: World, run: string, pid: number): Promise<string> {
  const id = ulid(Date.now());
  await world.record.append(CORE, {
    v: 1, id, kind: 'process.tracked', subject: run, ts: Date.now(),
    data: { run, pid, start: 'Thu Dec  3 10:00:00 2026', pgid: pid, cwd: world.dir, token: null },
  });
  return id;
}

export async function endProcess(world: World, run: string, pid: number): Promise<string> {
  const id = ulid(Date.now());
  await world.record.append(CORE, { v: 2, id, kind: 'process.ended', subject: run, ts: Date.now(), data: { run, pid } });
  return id;
}

export async function releasesOf(world: World, lease: string): Promise<number> {
  const rows = (await world.record.raw("SELECT count(*) AS n FROM events WHERE kind = 'lease.released' AND subject = ?", [lease])) as { n: number | bigint }[];
  return Number(rows[0]?.n ?? 0);
}

export async function settleRelease(call: Promise<number | undefined>): Promise<{ released: number | undefined; error?: string }> {
  try {
    return { released: await call };
  } catch (error) {
    return { released: undefined, error: String((error as Error).message) };
  }
}

export const grantedCount = (results: PromiseSettledResult<LeaseResult>[]): number => results.filter((r) => r.status === 'fulfilled' && r.value.status === 'granted').length;

export async function exclusiveHolders(table: LeaseTable, key: string): Promise<string[]> {
  return (await table.leases()).filter((v) => v.lease.resource.key === key && v.lease.mode === 'exclusive').map((v) => v.lease.holder);
}
