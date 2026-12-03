import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ID, endProcess, handle, json, openWorld, port, releasesOf, settleRelease, trackProcess, type World } from './helpers.ts';

let world: World;
beforeEach(async () => { world = await openWorld(); });
afterEach(async () => { await world.close(); });

describe(`${ID} release() on a run lease waits for its processes' proof`, () => {
  it(`${ID} release() before any process.tracked of the run is refused and the lease stays held, in the table and the record`, async () => {
    const table = await world.open();
    const run = handle('run');
    const result = await table.lease({ holder: handle('session'), run }, port('4414'), 'exclusive');
    expect(result.status, json(result)).toBe('granted');
    if (result.status !== 'granted') throw Error('unreachable');

    const outcome = await settleRelease(table.release(result.lease.id, []));
    expect(outcome.released, `release() with no process.tracked for ${run} returned ${json(outcome)}`).toBeUndefined();
    expect(await releasesOf(world, result.lease.id), 'no lease.released is appended').toBe(0);
    expect((await table.leases()).map((v) => v.lease.id), 'the table still holds the lease').toContain(result.lease.id);
    const reopened = await world.open();
    expect((await reopened.leases()).map((v) => v.lease.id), 'a table folded fresh from the record still holds the lease').toContain(result.lease.id);
    const other = await reopened.lease({ holder: handle('session') }, port('4414'), 'exclusive');
    expect(other.status, `another holder is still refused the key: ${json(other)}`).toBe('refused');
  });

  it(`${ID} release() after process.tracked alone is refused, and after its process.ended the lease is released`, async () => {
    const table = await world.open();
    const run = handle('run');
    const result = await table.lease({ holder: handle('session'), run }, port('4415'), 'exclusive');
    expect(result.status, json(result)).toBe('granted');
    if (result.status !== 'granted') throw Error('unreachable');
    await trackProcess(world, run, 41414);

    const early = await settleRelease(table.release(result.lease.id, []));
    expect(early.released, `release() with ${run}'s process tracked and not ended returned ${json(early)}`).toBeUndefined();
    expect(await releasesOf(world, result.lease.id), 'no lease.released is appended while the process runs').toBe(0);

    const ended = await endProcess(world, run, 41414);
    const late = await settleRelease(table.release(result.lease.id, [ended]));
    expect(typeof late.released, `release() once process.ended is recorded returned ${json(late)}`).toBe('number');
    expect(await releasesOf(world, result.lease.id), 'one lease.released is appended').toBe(1);
    expect((await table.leases()).map((v) => v.lease.id), 'the table no longer holds the lease').not.toContain(result.lease.id);
  });
});
