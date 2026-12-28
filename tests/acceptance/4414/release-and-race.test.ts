import { afterEach, beforeEach, expect, it } from 'vitest';
import { PORT, appendAsCore, eventsOfKind, granted, heldLeaseRows, json, openWorld, type World } from './world.ts';

const AC = '#4414.afeeed1f';
const RUN = 'run:R1';
const PID = 4242;

let w: World;
beforeEach(async () => {
  w = await openWorld();
});
afterEach(async () => {
  await w.close();
});

async function releaseOutcome(release: () => Promise<number | undefined>): Promise<{ at?: number | undefined; error?: unknown }> {
  try {
    return { at: await release() };
  } catch (error) {
    return { error };
  }
}

interface HeldFreeCheck { entered: Promise<void>; answerFree(): void; free(key: string): Promise<boolean> }

function heldFreeCheck(): HeldFreeCheck {
  let enter: () => void = () => undefined;
  let answer: (free: boolean) => void = () => undefined;
  const entered = new Promise<void>((resolve) => { enter = resolve; });
  const answered = new Promise<boolean>((resolve) => { answer = resolve; });
  return { entered, answerFree: () => answer(true), free: () => { enter(); return answered; } };
}

it(`${AC} release() of a run lease before process.tracked and process.ended is refused, and only once the run's process is tracked and proven ended does it release`, async () => {
  const table = await w.openTable();
  const lease = granted(await table.lease({ holder: 'session:G1', run: RUN }, { host: 'local', kind: 'cpu.slot', key: 'slow' }, 'exclusive'), 'the run lease');
  const early = await releaseOutcome(() => table.release(lease.id, []));
  expect(early.error !== undefined || early.at === undefined, `release() before process.tracked is refused, got ${json(early)}`).toBe(true);
  expect((await eventsOfKind(w.record, 'lease.released')).filter((e) => e.subject === lease.id), 'no lease.released is recorded for it').toEqual([]);
  expect((await table.leases()).map((v) => v.lease.id), 'the table still holds the lease').toContain(lease.id);
  await appendAsCore(w.record, 'process.tracked', 1, { run: RUN, pid: PID, start: 'Wed Dec  2 10:00:00 2026', pgid: PID, cwd: w.dir, token: null });
  const tracked = await releaseOutcome(() => table.release(lease.id, []));
  expect(tracked.error !== undefined || tracked.at === undefined, `release() while the tracked process runs is refused, got ${json(tracked)}`).toBe(true);
  const ended = await appendAsCore(w.record, 'process.ended', 2, { run: RUN, pid: PID });
  const proven = await releaseOutcome(() => table.release(lease.id, [ended]));
  expect(typeof proven.at, `release() once process.ended proves the run's process gone ends the lease, got ${json(proven)}`).toBe('number');
  expect((await eventsOfKind(w.record, 'lease.released')).filter((e) => e.subject === lease.id).length, 'one lease.released is recorded for it').toBe(1);
});

it(`${AC} two lease() calls racing for one exclusive key across a slow kind.free() grant at most one exclusive holder`, async () => {
  const firstCheck = heldFreeCheck();
  const secondCheck = heldFreeCheck();
  const first = await w.openTable(firstCheck.free);
  const second = await w.openTable(secondCheck.free);
  const resource = { host: 'local', kind: PORT.name, key: '8080' };
  const firstLease = first.lease({ holder: 'session:H1' }, resource, 'exclusive');
  const secondLease = second.lease({ holder: 'session:H2' }, resource, 'exclusive');
  await firstCheck.entered;
  await Promise.race([secondCheck.entered, secondLease]);
  firstCheck.answerFree();
  const firstResult = await firstLease;
  secondCheck.answerFree();
  const results = [firstResult, await secondLease];
  expect(results.filter((r) => r.status === 'granted').length, `exactly one call is granted, got ${json(results)}`).toBe(1);
  expect(results[0]!.status, `the first to pass its free check holds the key, got ${json(results)}`).toBe('granted');
  expect(await heldLeaseRows(w.record, resource), 'the leases projection holds one exclusive holder of the key').toEqual(['local test.port 8080 session:H1 exclusive']);
  const fresh = await w.openTable();
  expect((await fresh.leases()).filter((v) => v.lease.resource.kind === PORT.name).map((v) => v.lease.holder), 'a table opened on the record holds one holder of the key').toEqual(['session:H1']);
});
