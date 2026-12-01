import Database from 'better-sqlite3';
import { foldText, messagesOf, type Hit, type Search, type World } from './helpers.ts';

type Db = Database.Database;
interface IndexRows {
  openIndexWriter(ledgerPath: string): Db;
  newestCopies(db: Db): { id: string; transcript: string }[];
  rowsHeld(db: Db, session: string): number;
  putRows(db: Db, session: string, foldedTexts: readonly string[], from: number): void;
  markWhole(db: Db, session: string, transcript: string): void;
  inOneCommit(db: Db, work: () => void): void;
  placesMatching(db: Db, session: string, folded: string): number[];
  heldAtNewestCopy(db: Db, session: string): boolean;
}
const indexRows = async (): Promise<IndexRows> => (await import(new URL('./probe/index-rows.mjs', import.meta.url).href)) as IndexRows;

export async function wholeReadingRefresh(w: World): Promise<void> {
  const copies = (await w.record.raw('SELECT transcript FROM sessions WHERE transcript IS NOT NULL ORDER BY id')) as { transcript: string }[];
  for (const { transcript } of copies) for await (const piece of w.recordStore.chunks(transcript)) void piece;
  await w.record.indexTranscripts();
}

export async function oneCommitRefresh(w: World): Promise<void> {
  const rows = await indexRows();
  const db = rows.openIndexWriter(w.ledger);
  try {
    for (const { id, transcript } of rows.newestCopies(db)) {
      const folded = (await messagesOf(w, id)).map((m) => foldText(m.text));
      rows.inOneCommit(db, () => {
        rows.putRows(db, id, folded, 0);
        rows.markWhole(db, id, transcript);
      });
    }
  } finally {
    db.close();
  }
}

export async function tailAppendingRefresh(w: World): Promise<void> {
  const rows = await indexRows();
  const db = rows.openIndexWriter(w.ledger);
  try {
    for (const { id, transcript } of rows.newestCopies(db)) {
      const held = rows.rowsHeld(db, id);
      const tail = (await messagesOf(w, id)).slice(held).map((m) => foldText(m.text));
      rows.inOneCommit(db, () => {
        rows.putRows(db, id, tail, held);
        rows.markWhole(db, id, transcript);
      });
    }
  } finally {
    db.close();
  }
}

export async function indexPartWay(w: World, session: string, held: number): Promise<void> {
  const rows = await indexRows();
  const db = rows.openIndexWriter(w.ledger);
  try {
    const folded = (await messagesOf(w, session)).slice(0, held).map((m) => foldText(m.text));
    rows.inOneCommit(db, () => rows.putRows(db, session, folded, 0));
  } finally {
    db.close();
  }
}

export function indexSearch(w: World, o: { takesPartAsWhole: boolean }): Search {
  return async (word) => {
    const rows = await indexRows();
    const folded = foldText(word);
    const hits: Hit[] = [];
    const db = new Database(w.ledger, { readonly: true });
    try {
      for (const { id } of rows.newestCopies(db)) {
        const messages = await messagesOf(w, id);
        const trusted = o.takesPartAsWhole ? rows.rowsHeld(db, id) > 0 : rows.heldAtNewestCopy(db, id);
        const candidates = trusted ? rows.placesMatching(db, id, folded).map((n) => messages[n]).filter((m) => m !== undefined) : messages;
        for (const m of candidates) if (foldText(m.text).includes(folded)) hits.push({ session: id, id: m.id });
      }
    } finally {
      db.close();
    }
    return hits;
  };
}
