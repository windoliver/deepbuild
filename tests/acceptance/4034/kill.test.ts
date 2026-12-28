import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openRecord } from '../../../packages/record/src/index.ts';
import { AC, cleanup, insertAndDeleteProjectionRows, closeAfterTest, killMidCompaction, MB, digestLog, T0, tempDir, writeLog } from './helpers.ts';

afterEach(cleanup, 120_000);

it(`${AC.kill} a process killed mid-compaction leaves a ledger.db that reopens valid and readable with 0 lost committed events`, async () => {
  const path = join(tempDir(), 'ledger.db');
  await writeLog(path, 30_000, 8000);
  insertAndDeleteProjectionRows(path, 100 * MB);
  const fixture = digestLog(path);

  const run = await killMidCompaction(path);
  expect(run.missing, "the record's store compacts its file (compact()): the process that opened it found no compact()").toBe(false);
  expect(run.said, `BLOCKED: the process never said compaction started (exit ${JSON.stringify(run.exit)}): ${run.stderr.slice(0, 2000)}`).toContain('compacting');
  expect(run.compacted, 'BLOCKED: compaction finished before the kill, so nothing was killed mid-compaction').toBe(false);
  expect(run.exit.signal, `BLOCKED: the process wasn't killed by SIGKILL mid-compaction: it exited ${JSON.stringify(run.exit)}: ${run.stderr.slice(0, 2000)}`).toBe('SIGKILL');

  let reopened: Awaited<ReturnType<typeof openRecord>> | undefined;
  let refusal = '';
  try {
    reopened = closeAfterTest(await openRecord({ path, now: () => T0 + 1000 }));
  } catch (error) {
    refusal = error instanceof Error ? error.message : String(error);
  }
  expect(refusal, `after the kill, ledger.db didn't reopen: ${refusal}`).toBe('');
  const integrity = (await reopened!.raw('SELECT integrity_check FROM pragma_integrity_check')) as { integrity_check: string }[];
  expect(integrity.map((row) => row.integrity_check), 'after the kill and a restart, PRAGMA integrity_check on ledger.db says ok').toEqual(['ok']);

  const after = digestLog(path);
  const lostFixture = [...fixture.rows].filter(([id, digest]) => after.rows.get(id) !== digest).map(([id]) => id);
  const lostCommitted = run.committed.filter((id) => !after.rows.has(id));
  expect(lostFixture.length + lostCommitted.length, `after the kill and a restart, ${lostFixture.length} of the ${fixture.count} events committed before compaction are missing or changed (first ${lostFixture[0] ?? 'none'}) and ${lostCommitted.length} of the ${run.committed.length} the process committed are missing (first ${lostCommitted[0] ?? 'none'})`).toBe(0);
}, 900_000);
