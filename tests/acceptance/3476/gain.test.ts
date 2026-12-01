import { afterAll, describe, expect, it } from 'vitest';
import { AC } from './criteria.ts';
import {
  appendTranscript, archivePass, copyOf, expectGainOnly, gainRefreshed, handles, openLedger, openWorld, recordSearch, removeTemps, talk, wordOf, writeTranscript,
  type Copy, type Transcript, type World,
} from './helpers.ts';
import { wholeReadingRefresh } from './planted.ts';

afterAll(removeTemps);

const LONG = '3476a001-0000-4000-a000-000000000001';
const LATER = '3476a001-0000-4000-a000-000000000002';
const HELD = 600;
const GAINED = 40;

async function indexedSessionThatGained(): Promise<{ w: World; t: Transcript; before: Copy }> {
  const w = await openWorld();
  const t = writeTranscript(w, LONG, talk('tok', 1, HELD, 1000));
  await archivePass(w);
  await w.record.indexTranscripts();
  writeTranscript(w, LATER, talk('oth', 1, 5, 1000, (k) => `o${k}`));
  await archivePass(w);
  await w.record.indexTranscripts();
  const ledger = openLedger(w.ledger);
  try {
    expect(ledger.count(t.session), `before it gains, the index holds session:${t.session}'s ${HELD} messages`).toBe(HELD);
  } finally {
    ledger.close();
  }
  const before = await copyOf(w, t.session);
  appendTranscript(t, talk('gan', HELD + 1, HELD + GAINED, 1000));
  await archivePass(w);
  return { w, t, before };
}

describe(`${AC(1)} a transcript already archived and indexed gains messages: the refresh after the pass costs what the pass added`, () => {
  it(`${AC(1)} the refresh reads only the parts the pass added and puts only the messages they hold`, async () => {
    const { w, t, before } = await indexedSessionThatGained();
    try {
      const gain = await gainRefreshed(w, t.session, before, { added: GAINED, total: HELD + GAINED }, () => w.record.indexTranscripts());
      expectGainOnly(gain, `${AC(1)} the refresh after the pass`);
      const search = recordSearch(w);
      expect(handles(await search(wordOf('gan', HELD + GAINED))), 'the last message gained is found by its own word').toEqual([`session:${t.session}#m${HELD + GAINED}`]);
      expect(handles(await search(wordOf('tok', 1))), 'the first message, indexed before the gain, is found by its own word').toEqual([`session:${t.session}#m1`]);
    } finally {
      await w.close();
    }
  }, 300_000);

  it(`${AC(1)} (planted) a refresh that reads the copy whole fails, naming the bytes read`, async () => {
    const { w, t, before } = await indexedSessionThatGained();
    try {
      const gain = await gainRefreshed(w, t.session, before, { added: GAINED, total: HELD + GAINED }, () => wholeReadingRefresh(w));
      let said = '';
      try {
        expectGainOnly(gain, `${AC(1)} the planted refresh`);
      } catch (error) {
        said = (error as Error).message;
      }
      const read = Number(/the refresh read (\d+) bytes from the store/.exec(said)?.[1]);
      expect(said, 'the criterion fails on the planted refresh, naming the bytes read').toMatch(/the refresh read \d+ bytes from the store, where the parts the pass added hold \d+/);
      expect(read, `the bytes named are at least the whole copy's ${gain.copyBytes}`).toBeGreaterThanOrEqual(gain.copyBytes);
    } finally {
      await w.close();
    }
  }, 300_000);
});
