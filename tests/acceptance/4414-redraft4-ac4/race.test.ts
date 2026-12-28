import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { openLeases, type LeaseResult, type LeaseTable } from '@deepbuild/leases';

const T0 = Date.UTC(2026, 11, 3, 12, 0, 0);
const now = (): number => T0;
const PORT = { name: 'port', match: 'exact', cap: 1000, cooldown: 0, cost: 0 };
const port = { host: 'local', kind: 'port', key: '4414' };
const HOLDERS = ['ext:acme/first', 'ext:acme/second'] as const;
const TURNS_FOR_A_HELD_BACK_CALL = 200;

let dir: string;
let record: RecordStore;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-4414-race-'));
  record = await openRecord({ path: join(dir, 'record.db'), now });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

function heldFreeCheck() {
  let entered = 0;
  let open!: () => void;
  const gate = new Promise<void>((resolve) => { open = resolve; });
  let bothInside!: () => void;
  const inside = new Promise<void>((resolve) => { bothInside = resolve; });
  const free = async (): Promise<boolean> => {
    entered += 1;
    if (entered === 2) bothInside();
    await gate;
    return true;
  };
  return { free, inside, open, entered: () => entered };
}

const nextTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

async function raceAcrossSlowFree(tables: readonly [LeaseTable, LeaseTable], check: ReturnType<typeof heldFreeCheck>) {
  let settled = 0;
  const calls = tables.map((table, i) => table.lease({ holder: HOLDERS[i]! }, port, 'exclusive').finally(() => { settled += 1; }));
  let turns = 0;
  while (check.entered() < 2 && settled === 0 && turns < TURNS_FOR_A_HELD_BACK_CALL) {
    await Promise.race([check.inside, nextTurn()]);
    turns += 1;
  }
  check.open();
  return Promise.allSettled(calls);
}

const grantedHolders = (results: PromiseSettledResult<LeaseResult>[]): string[] =>
  results.flatMap((r) => (r.status === 'fulfilled' && r.value.status === 'granted' ? [r.value.lease.holder] : []));

async function exclusiveHoldersFoldedFresh(): Promise<string[]> {
  const fresh = await openLeases({ record, now });
  await fresh.declare('acme', PORT);
  return (await fresh.leases())
    .filter((v) => v.lease.resource.kind === port.kind && v.lease.resource.key === port.key && v.lease.mode === 'exclusive')
    .map((v) => v.lease.holder);
}

describe('#4414.afeeed1f concurrent lease() calls racing across a slow kind.free() grant at most one exclusive holder', () => {
  it('#4414.afeeed1f two holders on one table, both inside the slow free check at once, leave at most one exclusive holder', async () => {
    const check = heldFreeCheck();
    const table = await openLeases({ record, now });
    await table.declare('acme', PORT, check.free);

    const results = await raceAcrossSlowFree([table, table], check);

    const granted = grantedHolders(results);
    expect(granted.length, `granted: ${granted.join(', ')}`).toBeLessThanOrEqual(1);
    const folded = await exclusiveHoldersFoldedFresh();
    expect(folded.length, `folded exclusive holders: ${folded.join(', ')}`).toBeLessThanOrEqual(1);
    expect(folded).toEqual(granted);
  });

  it('#4414.afeeed1f two tables opened on one record, both inside the slow free check at once, leave at most one exclusive holder', async () => {
    const check = heldFreeCheck();
    const first = await openLeases({ record, now });
    const second = await openLeases({ record, now });
    await first.declare('acme', PORT, check.free);
    await second.declare('acme', PORT, check.free);

    const results = await raceAcrossSlowFree([first, second], check);

    const granted = grantedHolders(results);
    expect(granted.length, `granted: ${granted.join(', ')}`).toBeLessThanOrEqual(1);
    const folded = await exclusiveHoldersFoldedFresh();
    expect(folded.length, `folded exclusive holders: ${folded.join(', ')}`).toBeLessThanOrEqual(1);
    expect(folded).toEqual(granted);
  });
});
