import { afterAll, describe, expect, it } from 'vitest';
import { AC } from './criteria.ts';
import {
  archivePass, expectFindsUnheld, messagesOf, openLedger, openWorld, readerSearch, recordSearch, removeTemps, talk, watchRows, writeTranscript,
} from './helpers.ts';
import { indexPartWay, indexSearch } from './planted.ts';

afterAll(removeTemps);

const LONG = '3476a005-0000-4000-a000-000000000001';

describe(`${AC(5)} a search made while a session is part way indexed finds what the index doesn't hold yet`, () => {
  it(`${AC(5)} between two commits of the session's refresh, the record and a read-only reader find a word that is only in its last message`, async () => {
    const w = await openWorld();
    const t = writeTranscript(w, LONG, talk('tok', 1, 1600, 2000));
    await archivePass(w);
    const messages = await messagesOf(w, t.session);
    const reader = readerSearch(w);
    const watch = watchRows(w.ledger, t.session);
    const refresh = w.record.indexTranscripts();
    try {
      const held = await watch.firstStep(refresh);
      const why = `${AC(5)} session:${t.session}`;
      await Promise.all([
        expectFindsUnheld(reader.search, { session: t.session, held, messages, why: `${why}, through a read-only reader` }),
        expectFindsUnheld(recordSearch(w), { session: t.session, held, messages, why: `${why}, through the record` }),
      ]);
    } finally {
      await refresh.catch(() => undefined);
      await watch.stop();
      reader.close();
      await w.close();
    }
  }, 600_000);

  it(`${AC(5)} (planted) a search that takes a part-indexed session as whole fails, naming the message`, async () => {
    const w = await openWorld();
    const t = writeTranscript(w, LONG, talk('tok', 1, 600, 1000));
    await archivePass(w);
    const messages = await messagesOf(w, t.session);
    const held = 400;
    await indexPartWay(w, t.session, held);
    const ledger = openLedger(w.ledger);
    try {
      expect(ledger.count(t.session), 'the fixture: the index holds 400 of the session\'s 600 messages').toBe(held);
      await expectFindsUnheld(indexSearch(w, { takesPartAsWhole: false }), { session: t.session, held, messages, why: 'a search that reads a part-indexed session from its transcript for the rest' });
      const last = messages[messages.length - 1]!;
      await expect(
        expectFindsUnheld(indexSearch(w, { takesPartAsWhole: true }), { session: t.session, held, messages, why: `${AC(5)} the planted search` }),
        'the criterion fails on the planted search, naming the message',
      ).rejects.toThrow(new RegExp(`with 400 of 600 messages indexed, a search for "tok000600end" missed message ${last.id} \\(session:${t.session}#${last.id}\\)`));
    } finally {
      ledger.close();
      await w.close();
    }
  }, 300_000);
});
