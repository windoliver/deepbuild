import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import type { Connection, Event, RecordStore } from '../../../packages/record/src/index.ts';

const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const resource = { host: 'local', kind: 'port', key: '5173' };
const T0 = 1_760_013_451_000;

let t = T0;
const dirs: string[] = [];
const opened: RecordStore[] = [];

afterEach(async () => {
  for (const record of opened.splice(0)) await record.close().catch(() => undefined);
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function openTempRecord(): Promise<RecordStore> {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4414-ac3-'));
  dirs.push(dir);
  const record = await openRecord({ path: join(dir, 'record.db'), now: () => t });
  opened.push(record);
  return record;
}

async function appendExclusiveAcquire(record: RecordStore, holder: string): Promise<string> {
  const id = ulid(++t);
  await record.append(core, { v: 4, id, kind: 'lease.acquired', subject: `lease:${id}`, ts: t, data: { resource, holder, mode: 'exclusive', expires: T0 + 600_000 } });
  return id;
}

async function refusalsOf(record: RecordStore, eventId: string): Promise<Event[]> {
  return (await record.read({ after: 0 })).filter((e) => e.kind === 'move.refused' && (e.data as { event_id?: unknown }).event_id === eventId);
}

async function activeHoldersOfResource(record: RecordStore): Promise<unknown[]> {
  return (await record.table('leases')).rows
    .filter((row) => row.host === resource.host && row.kind === resource.kind && row.key === resource.key && (row.state === 'held' || row.state === 'stale'))
    .map((row) => row.holder)
    .sort();
}

it('#4414.3d3e4467 lease.acquired for H2 while H1 holds an active exclusive lease on the same (host, kind, key) is refused with move.refused and H1 stays the only holder', async () => {
  const record = await openTempRecord();
  const first = await appendExclusiveAcquire(record, 'session:H1');
  expect(await refusalsOf(record, first)).toEqual([]);
  expect(await activeHoldersOfResource(record)).toEqual(['session:H1']);

  const hijack = await appendExclusiveAcquire(record, 'session:H2');
  const refused = await refusalsOf(record, hijack);
  expect(refused).toHaveLength(1);
  expect(refused[0]!.writer).toBe('core');
  expect(refused[0]!.data).toMatchObject({ event: 'lease.acquired', event_id: hijack, table: expect.stringMatching(/^lease\.machine@\d+$/) });
  expect(await activeHoldersOfResource(record)).toEqual(['session:H1']);
});
