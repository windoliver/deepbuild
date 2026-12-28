import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FIRST, REFUSED_PROOF, SECOND, granted, json, openWorld, path, refusedAsHeld, type World } from './world.ts';

let w: World;
beforeEach(async () => {
  w = await openWorld();
});
afterEach(async () => {
  await w.close();
});

async function refusedRelease(id: string): Promise<{ result: unknown; caught: unknown }> {
  let result: unknown;
  let caught: unknown;
  try {
    result = await w.table.release(id, REFUSED_PROOF);
  } catch (error) {
    caught = error;
  }
  return { result, caught };
}

describe('a release whose lease.released the record refuses', () => {
  it('#3862.474ad8b8 the lease stays held when the record refuses its release: the table lists it and refuses another holder as held', async () => {
    const lease = granted(await w.table.lease(FIRST, path('src/a.ts'), 'exclusive'), 'the first holder');
    const { result, caught } = await refusedRelease(lease.id);
    expect(caught, `the release rejects, got ${json(result)}`).toBeInstanceOf(Error);
    const held = await w.table.leases();
    expect(held.map((v) => v.lease.id), `the table still lists the lease, got ${json(held)}`).toEqual([lease.id]);
    refusedAsHeld(await w.table.lease(SECOND, path('src/a.ts'), 'exclusive'), lease, 'another holder asking after the refused release');
    const after = await w.table.leases();
    expect(after.map((v) => v.lease.holder), `only the first holder holds the key, got ${json(after)}`).toEqual([FIRST.holder]);
  });

  it('#3862.7ff5a50e a table opened on the record after a refused release holds the same leases as the table that refused it', async () => {
    const lease = granted(await w.table.lease(FIRST, path('src/b.ts'), 'exclusive'), 'the first holder');
    const { result, caught } = await refusedRelease(lease.id);
    expect(caught, `the release rejects, got ${json(result)}`).toBeInstanceOf(Error);
    const fresh = await w.reopen();
    const before = (await w.table.leases()).map((v) => v.lease.id).sort();
    const reread = (await fresh.leases()).map((v) => v.lease.id).sort();
    expect(before, `the refusing table holds what the record holds: table ${json(before)}, record ${json(reread)}`).toEqual(reread);
    expect(reread, 'the record still holds the lease').toEqual([lease.id]);
    refusedAsHeld(await w.table.lease(SECOND, path('src/b.ts'), 'exclusive'), lease, 'another holder asking the refusing table');
    refusedAsHeld(await fresh.lease(SECOND, path('src/b.ts'), 'exclusive'), lease, 'another holder asking the reopened table');
    const holders = [...(await w.table.leases()), ...(await fresh.leases())].map((v) => v.lease.holder);
    expect(new Set(holders), `one exclusive holder of src/b.ts across both tables, got ${json(holders)}`).toEqual(new Set([FIRST.holder]));
  });
});
