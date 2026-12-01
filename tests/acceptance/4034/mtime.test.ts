import { afterEach, expect, it } from 'vitest';
import { AC, setFileMtime, callHub, appendCitingEvents, claimCiting, cleanup, DAY, decisionCiting, newHome, openHomeStore, readThroughStore, RETENTION, startHub, stopHub, storedBytes, storedPath, storeEvidence, T0 } from './helpers.ts';

afterEach(cleanup, 120_000);

it(`${AC.mtime} the hub's maintenance sweep keeps byte-for-byte the evidence a decision and a claim cite even when their files' mtimes are long past retention, and removes an uncited file of the same stored age`, async () => {
  const home = newHome();
  const store = await openHomeStore(home, T0);
  const uncited = await storeEvidence(store, 'uncited');
  const byDecision = await storeEvidence(store, 'decision');
  const byClaim = await storeEvidence(store, 'claim');
  await appendCitingEvents(home, store, T0, [decisionCiting(byDecision.sha256, T0), claimCiting(byClaim.sha256, T0 + 1)]);
  setFileMtime(home, uncited.sha256, T0);
  for (const file of [byDecision, byClaim]) setFileMtime(home, file.sha256, T0 - 400 * DAY);

  const sweptAt = T0 + RETENTION + DAY;
  const hub = await startHub(home, sweptAt);
  const reply = await callHub(hub, 'hub.maintain', {});
  await stopHub(hub);
  expect('error' in reply ? reply.error : undefined, "the hub's on-demand maintenance action (hub.maintain) runs and answers").toBeUndefined();

  expect(storedPath(home, uncited.sha256), `BLOCKED: the sweep didn't run: 31 days after it was stored, the uncited evidence file ${uncited.sha256} is still there`).toBeUndefined();
  for (const [by, file] of [['a decision', byDecision], ['a claim', byClaim]] as const) {
    const onDisk = storedBytes(home, file.sha256);
    expect(onDisk !== undefined && onDisk.equals(file.bytes), `the evidence file ${file.sha256} ${by} cites, its mtime 431 days before the sweep, is ${onDisk === undefined ? 'gone' : `${onDisk.length} bytes that differ from the ${file.bytes.length} stored`} after the sweep: a sweeper that deletes by mtime alone`).toBe(true);
    const read = await readThroughStore(home, sweptAt, file.sha256);
    expect(read !== undefined && read.equals(file.bytes), `the evidence store no longer reads back the file ${file.sha256} ${by} cites, byte-for-byte, after the sweep`).toBe(true);
  }
}, 300_000);
