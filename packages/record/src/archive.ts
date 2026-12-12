// The archive's text index (#1515): every message of each session's newest archived transcript, in SQLite FTS5 in the
// ledger, rebuilt from the evidence and never a source of truth. It's contentless: the ledger keeps the trigrams and
// where each message sits, never its text, so no value a transcript holds lands in the ledger; a hit's text is read
// from the evidence copy, which also checks the match. It's the record's own table, not a projection (a
// projection reads no evidence bytes) and not a fill of index@1, which takes wiki claims. A session the index doesn't
// hold at its newest copy, or a ledger with no index at all, is read from its transcript as before, so a hit never
// depends on the index being there; the index only spares reading every transcript on every call.
import type { Db } from './storage.js';
import type { CopyLine, CopyPart, Message } from './learned.js';

/** A message an index search found: its session, its ID in that session's transcript, and what the transcript says of it. */
export interface FoundMessage extends Message { session: string }
export interface MessageSelection { limit: number; accept(message: Message): boolean }

/**
 * A text lowercased for matching, as `deep find` matches: a final sigma is a sigma. The index holds each
 * message's text folded so, which is the text each of its characters lowercased alone would give, so a substring
 * of the folded text is exactly a match.
 */
export const foldText = (text: string): string => text.toLowerCase().replace(/ς/g, 'σ');

export const queryWords = (text: string): string[] => text.normalize('NFC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
export const spaceless = (word: string): boolean => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(word);
export const holdsWords = (text: string, wanted: readonly string[]): boolean => {
  const have = new Set(queryWords(text));
  const lower = text.normalize('NFC').toLowerCase();
  return wanted.every((w) => (spaceless(w) ? lower.includes(w) : have.has(w)));
};
export const indexTerms = (wanted: readonly string[]): string[][] => wanted.map((w) => [...new Set([foldText(w), foldText(w.normalize('NFD'))])]);

const DDL = `
CREATE VIRTUAL TABLE IF NOT EXISTS archive_text USING fts5(folded, content = '', contentless_delete = 1, tokenize = 'trigram case_sensitive 1');
CREATE TABLE IF NOT EXISTS archive_messages (id INTEGER PRIMARY KEY, session TEXT NOT NULL, message TEXT NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS archive_messages_message ON archive_messages (session, message);
CREATE TABLE IF NOT EXISTS archive_sessions (session TEXT PRIMARY KEY, transcript TEXT, parts TEXT, bytes INTEGER NOT NULL, lines INTEGER NOT NULL) STRICT;
`;
const WHOLE_DDL = `DROP TABLE IF EXISTS archive_text; DROP TABLE IF EXISTS archive_messages; DROP TABLE IF EXISTS archive_sessions; ${DDL}`;
const indexed = (db: Db): boolean => db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name IN ('archive_text', 'archive_messages', 'archive_sessions')").pluck().get() === 3
  && db.prepare("SELECT count(*) AS n FROM pragma_table_info('archive_sessions') WHERE name = 'bytes'").pluck().get() === 1;

const COMMIT_TEXT_BYTES = 64 * 1024;
const DROPPED_ROWS = 500;

interface IndexSource {
  parts(sha: string): Promise<CopyPart[] | undefined>;
  lines(parts: readonly CopyPart[], from: number, lines: number): AsyncIterable<CopyLine>;
}

export async function refreshIndex(db: Db, source: IndexSource, commit: (work: () => void) => void, stopped: () => boolean): Promise<void> {
  if (!indexed(db)) {
    if (!db.prepare('SELECT 1 FROM sessions WHERE transcript IS NOT NULL LIMIT 1').get()) return;
    commit(() => db.exec(WHOLE_DDL));
  }
  const betweenCommits = () => new Promise<void>((served) => { setImmediate(served); });
  const gone = db.prepare('SELECT a.session FROM archive_sessions a LEFT JOIN sessions s ON s.id = a.session WHERE s.transcript IS NULL').pluck().all() as string[];
  const stale = db.prepare('SELECT s.id, s.transcript FROM sessions s LEFT JOIN archive_sessions a ON a.session = s.id WHERE s.transcript IS NOT NULL AND a.transcript IS NOT s.transcript ORDER BY s.id').all() as { id: string; transcript: string }[];
  const rowsToDrop = db.prepare('SELECT id FROM archive_messages WHERE session = ? LIMIT ?').pluck();
  const messageRows = db.prepare('SELECT id FROM archive_messages WHERE session = ? AND message = ?').pluck();
  const dropText = db.prepare('DELETE FROM archive_text WHERE rowid = ?');
  const dropRow = db.prepare('DELETE FROM archive_messages WHERE id = ?');
  const place = db.prepare('INSERT INTO archive_messages (session, message) VALUES (?, ?)');
  const put = db.prepare('INSERT INTO archive_text (rowid, folded) VALUES (?, ?)');
  const progress = db.prepare('INSERT INTO archive_sessions (session, transcript, parts, bytes, lines) VALUES (?, ?, ?, ?, ?) ON CONFLICT (session) DO UPDATE SET transcript = excluded.transcript, parts = excluded.parts, bytes = excluded.bytes, lines = excluded.lines');
  const dropIds = (ids: readonly number[]) => { for (const id of ids) { dropText.run(id); dropRow.run(id); } };
  const dropSession = async (session: string, keep: boolean): Promise<boolean> => {
    for (;;) {
      let left = true;
      commit(() => {
        progress.run(session, null, null, 0, 0);
        const ids = rowsToDrop.all(session, DROPPED_ROWS) as number[];
        dropIds(ids);
        left = ids.length === DROPPED_ROWS;
        if (!left && !keep) db.prepare('DELETE FROM archive_sessions WHERE session = ?').run(session);
      });
      if (!left) return true;
      await betweenCommits();
      if (stopped()) return false;
    }
  };
  for (const session of gone) if (stopped() || !await dropSession(session, false)) return;
  for (const { id, transcript } of stale) {
    if (stopped()) return;
    const parts = await source.parts(transcript);
    if (!parts || stopped()) continue;
    const held = db.prepare('SELECT parts, bytes, lines FROM archive_sessions WHERE session = ?').get(id) as { parts: string | null; bytes: number; lines: number } | undefined;
    let at = { end: 0, lines: 0 };
    if (held && continues(held, parts)) at = { end: held.bytes, lines: held.lines };
    else if (held && !await dropSession(id, true)) return;
    const shas = JSON.stringify(parts.map((p) => p.sha));
    let batch: { message: string; folded: string }[] = [], size = 0;
    const flush = (whole: boolean) => {
      commit(() => {
        for (const { message, folded } of batch) {
          dropIds(messageRows.all(id, message) as number[]);
          if (folded !== '') put.run(place.run(id, message).lastInsertRowid, folded);
        }
        progress.run(id, whole ? transcript : null, shas, at.end, at.lines);
      });
      batch = [];
      size = 0;
    };
    for await (const line of source.lines(parts, at.end, at.lines)) {
      if (line.turn) {
        const folded = foldText(line.turn.text);
        const bytes = Buffer.byteLength(folded);
        if (size > 0 && size + bytes > COMMIT_TEXT_BYTES) {
          flush(false);
          await betweenCommits();
          if (stopped()) return;
        }
        batch.push({ message: line.turn.id, folded });
        size += bytes;
      }
      at = { end: line.end, lines: line.lines };
    }
    flush(true);
  }
}
function continues(held: { parts: string | null; bytes: number }, parts: readonly CopyPart[]): boolean {
  if (held.parts === null) return false;
  const before = JSON.parse(held.parts) as string[];
  let end = 0;
  for (let n = 0; n === 0 || end < held.bytes; n++) {
    if (parts[n] === undefined || parts[n]!.sha !== before[n]) return false;
    end += parts[n]!.size;
  }
  return true;
}

/**
 * The messages of the archived sessions (`sessions`, default every one) whose folded text holds every term, each term
 * a list of forms any one of which will do; every message, with no terms. In order of session ID, then of each
 * transcript. `scan` reads a session the index doesn't hold at its newest copy from its transcript.
 */
export async function findMessages(db: Db, terms: readonly (readonly string[])[], sessions: readonly string[] | undefined, scan: (session: string) => Promise<Message[] | undefined>, selection?: MessageSelection): Promise<FoundMessage[]> {
  if (sessions?.length === 0 || (selection && selection.limit <= 0)) return [];
  const ready = indexed(db);
  const requested = sessions ? JSON.stringify([...new Set(sessions)]) : undefined;
  const from = requested ? 'json_each(?) ids CROSS JOIN sessions s ON s.id = ids.value' : 'sessions s';
  const asked = db.prepare(`SELECT s.id, ${ready ? 'a.transcript IS s.transcript' : '0'} AS fresh FROM ${from}
    ${ready ? 'LEFT JOIN archive_sessions a ON a.session = s.id' : ''} WHERE s.transcript IS NOT NULL
    ORDER BY ${requested ? 'ids.key' : 's.id'}`).all(requested ? [requested] : []) as { id: string; fresh: number }[];
  const holds = (folded: string) => terms.every((forms) => forms.some((f) => folded.includes(f)));
  const found: FoundMessage[] = [];
  // A term of three characters or more narrows by the trigram index; a shorter one, or none, can't, so every message
  // is read. A narrowed session is read from its transcript too, for the text the ledger doesn't keep.
  const long = terms.filter((forms) => forms.every((f) => [...f].length >= 3));
  const narrowed = new Map<string, Set<string>>();
  if (long.length) {
    const fresh = new Set(asked.filter((r) => r.fresh).map((r) => r.id));
    const match = long.map((forms) => `(${forms.map((f) => `"${f.replace(/"/g, '""')}"`).join(' OR ')})`).join(' AND ');
    const hits = fresh.size ? db.prepare('SELECT m.session, m.message FROM archive_text JOIN archive_messages m ON m.id = archive_text.rowid WHERE archive_text MATCH ?').all(match) as { session: string; message: string }[] : [];
    for (const id of fresh) narrowed.set(id, new Set());
    for (const h of hits) if (fresh.has(h.session)) narrowed.get(h.session)!.add(h.message);
  }
  for (const r of asked) {
    const at = narrowed.get(r.id);
    if (at && !at.size) continue;
    for (const m of (await scan(r.id)) ?? []) {
      if (at && !at.has(m.id)) continue;
      if (!holds(foldText(m.text)) || (selection && !selection.accept(m))) continue;
      found.push({ session: r.id, ...m });
      if (found.length === selection?.limit) return found;
    }
  }
  return found;
}

/**
 * The sessions whose recorded reads and edits touched `file`, by the record's tool events, each with the path it
 * touched: an absolute path as it is, a relative one inside each session's worktree or under `cwd`.
 */
export function touched(db: Db, file: string, cwd?: string): { session: string; path: string }[] {
  const relative = file.replace(/^(\.\/)+/, '').replace(/\/+$/, '');
  const absolute = file.startsWith('/');
  const read = `(f.kind IN ('read', 'edit', 'write') OR EXISTS (SELECT 1 FROM events e JOIN json_each(e.data, '$.paths') p WHERE e.session_id = f.session
    AND e.kind IN ('tool.before', 'tool.after') AND json_extract(e.data, '$.kind') IN ('read', 'edit', 'write') AND p.value = f.path))`;
  const named = `SELECT f.session, f.path FROM session_files f JOIN sessions s ON s.id = f.session WHERE f.path = ? AND ${read}`;
  const inWorktree = `SELECT f.session, f.path FROM sessions s CROSS JOIN session_files f ON f.session = s.id AND f.path = rtrim(s.worktree, '/') || '/' || ? WHERE ${read}`;
  return db.prepare(`${absolute ? named : `${inWorktree} UNION ${named}`} ORDER BY 1, 2`)
    .all(...(absolute ? [file] : [relative, cwd ? `${cwd.replace(/\/+$/, '')}/${relative}` : null])) as { session: string; path: string }[];
}
