import Database from 'better-sqlite3';

export const DDL = `
CREATE VIRTUAL TABLE IF NOT EXISTS archive_text USING fts5(folded, content = '', contentless_delete = 1, tokenize = 'trigram case_sensitive 1');
CREATE TABLE IF NOT EXISTS archive_messages (id INTEGER PRIMARY KEY, session TEXT NOT NULL, n INTEGER NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS archive_messages_session ON archive_messages (session);
CREATE TABLE IF NOT EXISTS archive_sessions (session TEXT PRIMARY KEY, transcript TEXT NOT NULL) STRICT;
`;

export function openIndexWriter(ledgerPath) {
  const db = new Database(ledgerPath);
  db.pragma('busy_timeout = 30000');
  db.exec(DDL);
  return db;
}

export function newestCopies(db) {
  return db.prepare('SELECT id, transcript FROM sessions WHERE transcript IS NOT NULL ORDER BY id').all();
}

export function rowsHeld(db, session) {
  return db.prepare('SELECT count(*) FROM archive_messages WHERE session = ?').pluck().get(session);
}

export function putRows(db, session, foldedTexts, from) {
  const place = db.prepare('INSERT INTO archive_messages (session, n) VALUES (?, ?)');
  const put = db.prepare('INSERT INTO archive_text (rowid, folded) VALUES (?, ?)');
  foldedTexts.forEach((folded, k) => put.run(place.run(session, from + k).lastInsertRowid, folded));
}

export function markWhole(db, session, transcript) {
  db.prepare('INSERT INTO archive_sessions (session, transcript) VALUES (?, ?) ON CONFLICT (session) DO UPDATE SET transcript = excluded.transcript').run(session, transcript);
}

export function inOneCommit(db, work) {
  db.transaction(work)();
}

export function placesMatching(db, session, folded) {
  return db.prepare('SELECT m.n FROM archive_text JOIN archive_messages m ON m.id = archive_text.rowid WHERE archive_text MATCH ? AND m.session = ? ORDER BY m.n').pluck().all(`"${folded.replace(/"/g, '""')}"`, session);
}

export function heldAtNewestCopy(db, session) {
  return db.prepare('SELECT 1 FROM sessions s JOIN archive_sessions a ON a.session = s.id WHERE s.id = ? AND a.transcript IS s.transcript').get(session) !== undefined;
}
