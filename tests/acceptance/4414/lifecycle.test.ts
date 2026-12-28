import { afterEach, beforeEach, expect, it } from 'vitest';
import { DAY, PORT, appendAsCore, appendLeaseAcquired, eventsOfKind, heldLeaseRows, json, openWorld, type World } from './world.ts';

const AC = '#4414.3d3e4467';
const LOCAL = { host: 'local', kind: PORT.name, key: '3000' };
const SPARK = { host: 'spark', kind: PORT.name, key: '3000' };

let w: World;
beforeEach(async () => {
  w = await openWorld();
});
afterEach(async () => {
  await w.close();
});

async function refusalsOf(eventId: string): Promise<Record<string, unknown>[]> {
  return (await eventsOfKind(w.record, 'move.refused')).map((e) => e.data).filter((d) => d.event_id === eventId);
}

it(`${AC} lease.acquired for H2 while H1 holds an active exclusive lease on the same (host, kind, key) is refused with a move.refused, H1 keeps the key, and H2 on another host is not refused`, async () => {
  const h1 = await appendLeaseAcquired(w.record, 'session:H1', LOCAL, 'exclusive');
  const elsewhere = await appendLeaseAcquired(w.record, 'session:H2', SPARK, 'exclusive');
  const h2 = await appendLeaseAcquired(w.record, 'session:H2', LOCAL, 'exclusive');
  const refused = await refusalsOf(h2);
  expect(refused.length, `one move.refused names H2's lease.acquired, got ${json(await eventsOfKind(w.record, 'move.refused'))}`).toBe(1);
  expect(refused[0]!.event, 'the refused event is the lease.acquired').toBe('lease.acquired');
  expect(refused[0]!.table, 'the refusal names the lease lifecycle table').toBe('lease.machine@1');
  expect(await refusalsOf(h1), "H1's own grant is not refused").toEqual([]);
  expect(await refusalsOf(elsewhere), "H2's grant on another host is not refused").toEqual([]);
  expect(await heldLeaseRows(w.record, LOCAL), 'H1 alone holds the local key').toEqual(['local test.port 3000 session:H1 exclusive']);
});

it(`${AC} lease.acquired for H2 while H1's exclusive lease on the same (host, kind, key) is stale, still active, is refused with a move.refused`, async () => {
  await appendLeaseAcquired(w.record, 'session:H1', LOCAL, 'exclusive');
  await appendAsCore(w.record, 'lease.stale', 1, { resource: LOCAL, holder: 'session:H1', mode: 'exclusive', expires: Date.now() - DAY });
  const h2 = await appendLeaseAcquired(w.record, 'session:H2', LOCAL, 'exclusive');
  const refused = await refusalsOf(h2);
  expect(refused.length, `one move.refused names H2's lease.acquired, got ${json(await eventsOfKind(w.record, 'move.refused'))}`).toBe(1);
  expect(refused[0]!.event, 'the refused event is the lease.acquired').toBe('lease.acquired');
  expect(await heldLeaseRows(w.record, LOCAL), 'H2 holds nothing on the local key').toEqual([]);
});
