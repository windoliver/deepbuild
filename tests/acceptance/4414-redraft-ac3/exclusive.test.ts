import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import type { Connection, RecordStore } from '../../../packages/record/src/index.ts';

const TAG = '#4414.3d3e4467';
const T0 = 1_760_013_451_000;
const H1 = 'session:01K74G1Z3X5V7T9R1P3N5M7K9H';
const H2 = 'session:01K74H5C7E9G1J3M5P7R9T1V3X';
const resource = { host: 'local', kind: 'port', key: '5173' };
const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };

let t = T0;
const dirs: string[] = [];
const opened: RecordStore[] = [];

afterEach(async () => {
  for (const record of opened.splice(0)) await record.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function openScratchRecord(): Promise<RecordStore> {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4414-ac3-'));
  dirs.push(dir);
  const record = await openRecord({ path: join(dir, 'record.db'), now: () => t });
  opened.push(record);
  return record;
}

async function appendAcquired(record: RecordStore, holder: string, mode: 'exclusive' | 'shared'): Promise<string> {
  const id = ulid(++t);
  await record.append(core, { v: 4, id, kind: 'lease.acquired', subject: `lease:${id}`, ts: t, data: { resource, holder, mode, expires: t + 60_000 } });
  return id;
}

async function refusalsOf(record: RecordStore, eventId: string): Promise<Record<string, unknown>[]> {
  return (await record.read({ after: 0 }))
    .filter((e) => e.kind === 'move.refused' && (e.data as { event_id?: unknown }).event_id === eventId)
    .map((e) => e.data as Record<string, unknown>);
}

async function activeHolders(record: RecordStore): Promise<string[]> {
  return (await record.table('leases')).rows
    .filter((row) => row.host === resource.host && row.kind === resource.kind && row.key === resource.key && (row.state === 'held' || row.state === 'stale'))
    .map((row) => String(row.holder))
    .sort();
}

it(`${TAG} H2's exclusive lease.acquired over H1's held exclusive lease is refused with move.refused and H1 alone holds, live and after a rebuild`, async () => {
  const record = await openScratchRecord();
  const first = await appendAcquired(record, H1, 'exclusive');
  const hijack = await appendAcquired(record, H2, 'exclusive');
  for (const when of ['live', 'rebuilt']) {
    if (when === 'rebuilt') await record.rebuild();
    expect([when, await refusalsOf(record, first)]).toEqual([when, []]);
    const refused = await refusalsOf(record, hijack);
    expect([when, refused.length]).toEqual([when, 1]);
    expect(refused[0]).toMatchObject({ event: 'lease.acquired', event_id: hijack, table: expect.stringMatching(/^lease\.machine@\d+$/) });
    expect([when, await activeHolders(record)]).toEqual([when, [H1]]);
  }
  expect((await record.read({ after: 0 })).some((e) => e.id === hijack), 'the refused event stays in the log').toBe(true);
});

it(`${TAG} H2's shared lease.acquired over H1's held exclusive lease is refused with move.refused and H1 alone holds`, async () => {
  const record = await openScratchRecord();
  await appendAcquired(record, H1, 'exclusive');
  const hijack = await appendAcquired(record, H2, 'shared');
  const refused = await refusalsOf(record, hijack);
  expect(refused.length).toBe(1);
  expect(refused[0]).toMatchObject({ event: 'lease.acquired', event_id: hijack, table: expect.stringMatching(/^lease\.machine@\d+$/) });
  expect(await activeHolders(record)).toEqual([H1]);
});
