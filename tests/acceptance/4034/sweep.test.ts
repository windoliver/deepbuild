import { afterEach, expect, it } from 'vitest';
import { AC, setFileMtime, askStatus, callHub, appendCitingEvents, claimCiting, cleanup, DAY, decisionCiting, newHome, openAskCiting, openHomeStore, readThroughStore, RETENTION, startHub, stopHub, storedBytes, storedPath, storeEvidence, T0 } from './helpers.ts';

afterEach(cleanup, 120_000);

it(`${AC.sweep} past retention, the hub's maintenance sweep removes an evidence file no decision, claim or ask cites and keeps byte-for-byte the files of the same age a decision, a claim and an open ask cite`, async () => {
  const home = newHome();
  const store = await openHomeStore(home, T0);
  const orphan = await storeEvidence(store, 'orphan');
  const byDecision = await storeEvidence(store, 'decision');
  const byClaim = await storeEvidence(store, 'claim');
  const byAsk = await storeEvidence(store, 'ask');
  const ask = openAskCiting(byAsk.sha256, T0 + 2);
  await appendCitingEvents(home, store, T0, [decisionCiting(byDecision.sha256, T0), claimCiting(byClaim.sha256, T0 + 1), ask]);
  for (const file of [orphan, byDecision, byClaim, byAsk]) setFileMtime(home, file.sha256, T0);

  const sweptAt = T0 + RETENTION + DAY;
  const hub = await startHub(home, sweptAt);
  const reply = await callHub(hub, 'hub.maintain', {});
  await stopHub(hub);
  expect('error' in reply ? reply.error : undefined, "the hub's on-demand maintenance action (hub.maintain) runs and answers").toBeUndefined();
  expect(askStatus(home, ask.id), `BLOCKED: the ask ${ask.id} that cites ${byAsk.sha256} wasn't open when the hub swept`).toBe('open');

  expect(storedPath(home, orphan.sha256), `31 days after it was stored, the sweep left the evidence file ${orphan.sha256} that nothing cites`).toBeUndefined();
  for (const [by, file] of [['a decision', byDecision], ['a claim', byClaim], ['an open ask', byAsk]] as const) {
    const onDisk = storedBytes(home, file.sha256);
    expect(onDisk !== undefined && onDisk.equals(file.bytes), `the evidence file ${file.sha256} ${by} cites, as old as the orphan, is ${onDisk === undefined ? 'gone' : `${onDisk.length} bytes that differ from the ${file.bytes.length} stored`} after the sweep`).toBe(true);
    const read = await readThroughStore(home, sweptAt, file.sha256);
    expect(read !== undefined && read.equals(file.bytes), `the evidence store no longer reads back the file ${file.sha256} ${by} cites, byte-for-byte, after the sweep`).toBe(true);
  }
}, 300_000);
