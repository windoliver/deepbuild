import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { leaseInTurn, openLeases, type LeaseTable } from '../src/index.js';

const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);
let clock = T0;
const now = (): number => clock;
const REPLICA = { name: 'replica', match: 'pool(1)', cap: 1, cooldown: 0, cost: 0 };
const GPU = { name: 'gpu', match: 'exact', cap: 1000, cooldown: 0, cost: 0 };
const gpu = { host: 'local', kind: 'gpu', key: 'gpu' };
const replica = (key: string) => ({ host: 'local', kind: 'replica', key });

let dir: string;
let record: RecordStore;
let table: LeaseTable;
beforeEach(async () => {
  clock = T0;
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

describe('the place of a turn against an exclusive waiter', () => {
  it('a turn asked after an exclusive waiter waits behind it even when the monotonic clock lags the wall clock, as after a suspend', async () => {
    const held = await table.lease({ holder: 'core' }, gpu, 'shared');
    if (held.status !== 'granted') throw Error(`the first shared lease was refused: ${held.message}`);
    const exclusive = { holder: 'mcp:timing', asked: T0, waits: Date.now() };
    expect((await table.lease(exclusive, gpu, 'exclusive')).status, 'the exclusive ask waits while a shared lease is held').toBe('refused');
    const monotonic = performance.now.bind(performance);
    const lagging = vi.spyOn(performance, 'now').mockImplementation(() => monotonic() - 3_600_000);
    try {
      const shared = leaseInTurn(table, { holder: 'ext:deepbuild/playtest#check:b' }, gpu, 'shared');
      expect(await settledYet(shared), 'a shared turn asked after the waiting exclusive ask does not pass it').toBe(pending);
      await table.release(held.lease.id, []);
      const got = await table.lease(exclusive, gpu, 'exclusive');
      expect(got.status, 'the exclusive ask that waited first is granted once the GPU is free').toBe('granted');
      if (got.status === 'granted') await table.release(got.lease.id, []);
      expect(typeof (await shared)).toBe('string');
    } finally {
      lagging.mockRestore();
    }
  });

  it('a shared ask that waits from the same millisecond as an exclusive waiter, or later, is refused while that waiter waits, and the waiter is granted once the GPU is free', async () => {
    let n = 0;
    await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 0, max: 2 }), async (first, gap) => {
      const key = { host: 'local', kind: 'gpu', key: `gpu:${n++}` };
      const held = await table.lease({ holder: 'core' }, key, 'shared');
      if (held.status !== 'granted') throw Error(`the first shared lease was refused: ${held.message}`);
      const exclusive = { holder: 'mcp:timing', asked: T0, waits: T0 + first };
      expect((await table.lease(exclusive, key, 'exclusive')).status).toBe('refused');
      const shared = await table.lease({ holder: 'ext:deepbuild/playtest#check:b', waits: T0 + first + gap }, key, 'shared');
      expect(shared.status, 'the shared ask does not pass the exclusive one that waited first').toBe('refused');
      await table.release(held.lease.id, []);
      const got = await table.lease(exclusive, key, 'exclusive');
      expect(got.status, 'the exclusive ask that waited first is granted once the GPU is free').toBe('granted');
      if (got.status === 'granted') await table.release(got.lease.id, []);
    }), { numRuns: 30 });
  });

  it('an exclusive ask refused on another kind keeps no place on the GPU, so a shared ask after it is granted', async () => {
    const full = await table.lease({ holder: 'core' }, replica('play:x'), 'exclusive');
    if (full.status !== 'granted') throw Error(`the replica lease was refused: ${full.message}`);
    const waiter = { holder: 'mcp:timing', asked: T0, waits: T0 };
    const asked = await table.ask(waiter, [{ resource: replica('play:y'), mode: 'exclusive' }, { resource: gpu, mode: 'exclusive' }]);
    expect(asked.status === 'refused' && asked.resource.kind, 'the exclusive ask is refused on the full replica pool').toBe('replica');
    const shared = await table.lease({ holder: 'ext:deepbuild/playtest#check:b', waits: T0 + 1 }, gpu, 'shared');
    expect(shared.status, `a shared GPU ask is granted while the exclusive ask waits for a replica, not the GPU: ${shared.status === 'granted' ? '' : shared.message}`).toBe('granted');
  });

  it("an exclusive ask is refused while a holder's earlier shared ask waits, though a later ask of the same holder came since", async () => {
    const held = await table.lease({ holder: 'mcp:x' }, gpu, 'exclusive');
    if (held.status !== 'granted') throw Error(`the exclusive lease was refused: ${held.message}`);
    expect((await table.lease({ holder: 'core', waits: T0 + 1 }, gpu, 'shared')).status).toBe('refused');
    const exclusive = { holder: 'mcp:timing', asked: T0, waits: T0 + 2 };
    expect((await table.lease(exclusive, gpu, 'exclusive')).status).toBe('refused');
    expect((await table.lease({ holder: 'core', waits: T0 + 3 }, gpu, 'shared')).status).toBe('refused');
    await table.release(held.lease.id, []);
    expect((await table.lease(exclusive, gpu, 'exclusive')).status, 'the exclusive ask waits behind the shared ask core made first').toBe('refused');
    expect((await table.lease({ holder: 'core', waits: T0 + 1 }, gpu, 'shared')).status).toBe('granted');
  });
});

describe('a turn no longer wanted', () => {
  it('stops waiting and takes no lease once its asker no longer wants it, so the freed replica goes to a launch once its place lapses', async () => {
    const held = await table.lease({ holder: 'core' }, replica('play:x'), 'exclusive');
    if (held.status !== 'granted') throw Error(`the replica lease was refused: ${held.message}`);
    let wanted = true;
    const turn = leaseInTurn(table, { holder: 'ext:deepbuild/playtest#check:b' }, replica('play:late'), 'exclusive', false, () => wanted);
    expect(await settledYet(turn), 'the turn waits while the pool is full').toBe(pending);
    wanted = false;
    await table.release(held.lease.id, []);
    await expect(turn, 'the turn ends without a lease once it is no longer wanted').rejects.toThrow(/no longer wanted/);
    clock = T0 + 2_001;
    expect((await table.lease({ holder: 'mcp:launch' }, replica('replica:launch'), 'exclusive')).status, 'the freed replica goes to a launch').toBe('granted');
  });
});
