import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openRecord } from '../../../packages/record/src/index.ts';
import { AC, cleanup, diskBytes, freelistBytes, insertAndDeleteProjectionRows, closeAfterTest, MB, mb, digestLog, T0, tempDir, writeLog } from './helpers.ts';

afterEach(cleanup, 120_000);

type Storage = { ledger_bytes: number; dead_bytes: number; wal_bytes: number };
type Compacting = { storage?: () => Promise<Storage>; compact?: () => Promise<unknown> };

it(`${AC.compaction} after 500 MB of projection rows are inserted and deleted in a fixture ledger.db, compaction shrinks the .db and -wal bytes by at least 80% of dead_bytes and keeps every event and the tip seq bit-identical`, async () => {
  const path = join(tempDir(), 'ledger.db');
  await writeLog(path, 2000, 4000);
  insertAndDeleteProjectionRows(path, 500 * MB);

  const record = closeAfterTest(await openRecord({ path, now: () => T0 + 1000 }));
  const surface = record as unknown as Compacting;
  expect(typeof surface.storage, "the record's store reads its storage (storage(): ledger_bytes, dead_bytes, wal_bytes): it has no storage()").toBe('function');
  expect(typeof surface.compact, "the record's store compacts its file (compact()): it has no compact()").toBe('function');

  const storage = await surface.storage!();
  const free = freelistBytes(path);
  expect(storage.dead_bytes, `dead_bytes reads ${mb(storage.dead_bytes)}; freelist_count * page_size of the record's file is ${mb(free)}`).toBe(free);
  expect(storage.dead_bytes, `BLOCKED: inserting and deleting 500 MB of rows left ${mb(storage.dead_bytes)} of dead pages, under 500 MB`).toBeGreaterThanOrEqual(500 * MB);

  const before = diskBytes(path);
  const logBefore = digestLog(path);
  expect(logBefore.count, 'BLOCKED: the fixture log holds its 2,001 events').toBe(2001);

  await surface.compact!();

  const after = diskBytes(path);
  const logAfter = digestLog(path);
  const shrunk = before.total - after.total;
  expect(shrunk, `compaction shrank the .db + -wal from ${mb(before.total)} (.db ${mb(before.db)}, -wal ${mb(before.wal)}) to ${mb(after.total)} (.db ${mb(after.db)}, -wal ${mb(after.wal)}): ${mb(shrunk)}, under 80% of dead_bytes ${mb(storage.dead_bytes)}, ${mb(Math.ceil(0.8 * storage.dead_bytes))}`).toBeGreaterThanOrEqual(0.8 * storage.dead_bytes);
  expect(logAfter.count, `the log held ${logBefore.count} events before compaction and ${logAfter.count} after`).toBe(logBefore.count);
  expect(logAfter.tip, `the tip (newest log_pos and its seq) was ${JSON.stringify(logBefore.tip)} before compaction and ${JSON.stringify(logAfter.tip)} after`).toEqual(logBefore.tip);
  expect(logAfter.maxSeq, `the log's highest seq was ${logBefore.maxSeq} before compaction and ${logAfter.maxSeq} after`).toBe(logBefore.maxSeq);
  const changed = logBefore.order.filter((line, i) => logAfter.order[i] !== line);
  expect(changed, `${changed.length} events (log_pos, id, digest of every column) differ after compaction; the first: ${changed[0] ?? 'none'}`).toEqual([]);
}, 900_000);
