import { afterAll, describe, expect, it } from 'vitest';
import { AC } from './criteria.ts';
import {
  archivePass, expectIndexIsTheCopys, letters, messagesOf, openLedger, openWorld, readerSearch, recordSearch, removeTemps, rewriteTranscript, talk, wordOf, writeTranscript,
  type Message, type Said, type Transcript, type World,
} from './helpers.ts';
import { indexSearch, oneCommitRefresh, tailAppendingRefresh } from './planted.ts';

afterAll(removeTemps);

const LONG = '3476a004-0000-4000-a000-000000000001';
const FIRST = 750;
const KEPT_HEAD = 5;
const FIRST_MEGABYTE = 500;
const DROPPED = { from: 101, to: 120 };
const GROWN_TO = 800;

const original = (): Said[] => talk('tok', 1, FIRST, 2000);
function rewritten(): Said[] {
  const first = original();
  const edited = talk('rew', KEPT_HEAD + 1, FIRST_MEGABYTE, 2000).filter((_, i) => KEPT_HEAD + 1 + i < DROPPED.from || KEPT_HEAD + 1 + i > DROPPED.to);
  return [...first.slice(0, KEPT_HEAD), ...edited, ...first.slice(FIRST_MEGABYTE), ...talk('gan', FIRST + 1, GROWN_TO, 2000)];
}
const onlyInTheOldCopy = (): string[] => Array.from({ length: FIRST_MEGABYTE - KEPT_HEAD }, (_, i) => wordOf('tok', KEPT_HEAD + 1 + i));

async function rewrittenAfterItsIndex(firstIndex: (w: World) => Promise<void>): Promise<{ w: World; t: Transcript; old: Message[]; now: Message[] }> {
  const w = await openWorld();
  const t = writeTranscript(w, LONG, original());
  await archivePass(w);
  await firstIndex(w);
  const old = await messagesOf(w, t.session);
  expect(old.length, 'the fixture: the first copy holds 750 messages').toBe(FIRST);
  expect(Buffer.byteLength(original().slice(0, FIRST_MEGABYTE).map((m) => m.text).join('')), 'the fixture: the rewritten stretch is the first megabyte').toBeGreaterThanOrEqual(1_000_000);
  rewriteTranscript(t, rewritten());
  await archivePass(w);
  const now = await messagesOf(w, t.session);
  expect(now.map((m) => m.id), 'the fixture: the new copy holds the rewritten transcript, without the 20 messages the rewrite dropped').toEqual(rewritten().map((m) => m.uuid));
  return { w, t, old, now };
}

describe(`${AC(4)} a transcript whose first megabyte was rewritten after it was indexed is indexed again from its start`, () => {
  it(`${AC(4)} every message of the new copy is found by its own word and by nothing else, and no hit names a message the new copy doesn't hold`, async () => {
    const { w, t, now } = await rewrittenAfterItsIndex((world) => world.record.indexTranscripts());
    const ledger = openLedger(w.ledger);
    const reader = readerSearch(w);
    try {
      await w.record.indexTranscripts();
      expect(ledger.count(t.session), `the index holds a row for each of the new copy's ${now.length} messages, and none of the old copy's`).toBe(now.length);
      const gone = onlyInTheOldCopy();
      await expectIndexIsTheCopys(recordSearch(w), { session: t.session, messages: now, gone, why: `${AC(4)} through the record` });
      await expectIndexIsTheCopys(reader.search, { session: t.session, messages: now.filter((_, k) => k < 12 || k % 25 === 0 || k >= now.length - 3), gone: gone.filter((_, k) => k % 25 === 0), why: `${AC(4)} through a read-only reader` });
    } finally {
      reader.close();
      ledger.close();
      await w.close();
    }
  }, 900_000);

  it(`${AC(4)} (planted) a refresh that adds the new copy's tail to the old rows fails, naming the first message that differs`, async () => {
    const { w, t, old, now } = await rewrittenAfterItsIndex(async (world) => {
      await oneCommitRefresh(world);
      const first = await messagesOf(world, letters(LONG));
      await expectIndexIsTheCopys(indexSearch(world, { takesPartAsWhole: false }), { session: letters(LONG), messages: first.filter((_, k) => k < 12 || k % 50 === 0), gone: [], why: 'the first index, made before the rewrite, is the first copy\'s' });
    });
    try {
      await tailAppendingRefresh(w);
      const ledger = openLedger(w.ledger);
      try {
        expect(ledger.count(t.session), 'the planted refresh kept the old copy\'s rows and added the new copy\'s tail').toBe(old.length + (now.length - old.length));
      } finally {
        ledger.close();
      }
      const differs = now[KEPT_HEAD]!;
      expect(differs.id, 'the fixture: the first message the rewrite changed is the sixth').toBe(`m${KEPT_HEAD + 1}`);
      await expect(
        expectIndexIsTheCopys(indexSearch(w, { takesPartAsWhole: false }), { session: t.session, messages: now, gone: onlyInTheOldCopy(), why: `${AC(4)} the planted refresh` }),
        'the criterion fails on the planted refresh, naming the first message that differs',
      ).rejects.toThrow(new RegExp(`the index first differs from the newest copy at message ${differs.id} \\(session:${t.session}#${differs.id}, ${KEPT_HEAD + 1} of ${now.length}\\)`));
    } finally {
      await w.close();
    }
  }, 900_000);
});
