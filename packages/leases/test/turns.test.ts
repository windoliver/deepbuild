import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { leaseInTurn, openLeases, type LeaseTable } from '../src/index.js';

const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);
const now = (): number => T0;
const REPLICA = { name: 'replica', match: 'pool(1)', cap: 1, cooldown: 0, cost: 0 };
const GPU = { name: 'gpu', match: 'exact', cap: 1000, cooldown: 0, cost: 0 };
const gpu = { host: 'local', kind: 'gpu', key: 'gpu' };
const replica = (key: string) => ({ host: 'local', kind: 'replica', key });

let dir: string;
let record: RecordStore;
let table: LeaseTable;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-turns-'));
  record = await openRecord({ path: join(dir, 'record.db'), now });
  table = await openLeases({ record, now });
  await table.declare('core', REPLICA);
  await table.declare('env-local', GPU);
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});
const pending = Symbol('pending');
const settledYet = <T>(turn: Promise<T>): Promise<T | typeof pending> => Promise.race([turn, new Promise<typeof pending>((resolve) => setImmediate(() => resolve(pending)))]);

describe('a lease taken in turn on a pool kind', () => {
  it('is granted first asked first granted once the pool frees, and a lease asked meanwhile is refused while it waits', async () => {
    const held = await table.lease({ holder: 'mcp:launch' }, replica('replica:launch'), 'exclusive');
    if (held.status !== 'granted') throw Error(`the launch's lease was refused: ${held.message}`);
    const first = leaseInTurn(table, { holder: 'core' }, replica('play:first'), 'exclusive');
    const second = leaseInTurn(table, { holder: 'ext:deepbuild/playtest#check:b' }, replica('play:second'), 'exclusive');
    expect(await settledYet(first), 'no turn is granted while the launch holds the only replica').toBe(pending);
    await table.release(held.lease.id, []);
    const firstLease = await first;
    expect(await settledYet(second), 'the second turn waits while the first holds the only replica').toBe(pending);
    await table.release(firstLease, []);
    const launch = await table.lease({ holder: 'mcp:launch' }, replica('replica:again'), 'exclusive');
    expect(launch.status, 'a launch asked while a turn waits for the freed replica is refused').toBe('refused');
    expect(typeof (await second)).toBe('string');
  });
});

describe('a shared lease taken in turn on an exact kind', () => {
  it('waits behind an exclusive ask that asked first and is waiting, and is granted once that one has held and released it', async () => {
    const held = await table.lease({ holder: 'core' }, gpu, 'shared');
    if (held.status !== 'granted') throw Error(`the first shared lease was refused: ${held.message}`);
    const exclusive = { holder: 'mcp:timing', asked: T0, waits: T0 };
    expect((await table.lease(exclusive, gpu, 'exclusive')).status, 'the exclusive ask waits while a shared lease is held').toBe('refused');
    const shared = leaseInTurn(table, { holder: 'ext:deepbuild/playtest#check:b' }, gpu, 'shared');
    expect(await settledYet(shared), 'a later shared ask does not pass the waiting exclusive one').toBe(pending);
    await table.release(held.lease.id, []);
    const got = await table.lease(exclusive, gpu, 'exclusive');
    expect(got.status, `the exclusive ask that waited first is granted once the GPU is free: ${got.status === 'granted' ? '' : got.message}`).toBe('granted');
    if (got.status !== 'granted') return;
    expect(await settledYet(shared), 'the shared ask waits while the exclusive one holds the GPU').toBe(pending);
    await table.release(got.lease.id, []);
    expect(typeof (await shared)).toBe('string');
  });
});

describe('leases taken in turn at once on a pool with room for them all', () => {
  it('are each granted at their first ask, none refused for an ask the table has already granted', async () => {
    await table.declare('core', { name: 'replicas', match: 'pool(20)', cap: 20, cooldown: 0, cost: 0 });
    const refusals: string[] = [];
    const counted = new Proxy(table, {
      get: (target, key) => (key !== 'lease' ? Reflect.get(target, key, target) : async (...args: Parameters<LeaseTable['lease']>) => {
        const got = await target.lease(...args);
        if (got.status !== 'granted') refusals.push(got.message);
        return got;
      }),
    });
    const leases = await Promise.all(Array.from({ length: 20 }, (_, i) => leaseInTurn(counted, { holder: 'core' }, { host: 'local', kind: 'replicas', key: `play:${i}` }, 'exclusive')));
    expect(new Set(leases).size, 'twenty leases held at once').toBe(20);
    expect(refusals, 'no ask was refused while the pool had room').toEqual([]);
  });
});
