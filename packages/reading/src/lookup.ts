import { join } from 'node:path';
import { homedir } from 'node:os';
import { holdsWords, indexTerms, openRecordReader, queryWords, type FoundMessage, type Message, type RecordReader } from '@deepbuild/record';

interface LookupHit {
  handle: string;
  address: string | null;
  by: 'reference' | 'words';
  context: string;
  session?: string;
  title?: string | null;
  agent?: string | null;
  repo?: string | null;
  word?: string | null;
  ended?: boolean;
}
interface Lookup { hits: LookupHit[]; none?: string }
type Param = string | number | null;
export type LookupRecord = Pick<RecordReader, 'raw' | 'findMessages'>;

const KINDS = 'a PR or issue URL, #n, a commit SHA of 7 or more characters, a branch, a session ID, an agent app link or an ask handle';
const nothingNames = (query: string, wordsToo: boolean): string => `Nothing names "${query.trim().slice(0, 80)}". Paste ${KINDS}${wordsToo ? ', or type words from your sessions, the wiki or your decisions' : ''}.`;

const PR = /^https?:\/\/[^/\s]+\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)(?:[/?#]\S*)?$/;
const ISSUE = /^https?:\/\/[^/\s]+\/([^/\s]+\/[^/\s]+)\/issues\/(\d+)(?:[/?#]\S*)?$/;
const NUMBER = /^#(\d+)$/;
const SHA = /^[0-9a-f]{7,40}$/i;
const ASK = /^(?:ask:)?([0-7][0-9A-HJKMNP-TV-Z]{25})$/;
const ID_OR_BRANCH = /^[0-9A-Za-z][0-9A-Za-z._/:@+-]*$/;
const APP_LINKS = [/^codex:\/\/threads\/([A-Za-z0-9-]+)/, /^claude:\/\/\S*[?&]session=([A-Za-z0-9-]+)/];
const MOST_HITS = 50;
const SESSIONS_PER_ARCHIVE_READ = 200;
const CONTEXT_CHARS = 160;
const SHORTEST_ID_PREFIX = 8;
const SHORTEST_INDEXED_WORD = 3;

const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
const marks = (values: readonly unknown[]): string => values.map(() => '?').join(', ');
const firstByHandle = (hits: readonly LookupHit[]): LookupHit[] => hits.filter((h, i) => hits.findIndex((o) => o.handle === h.handle) === i);
const asciiWordsIn = (column: string, wanted: readonly string[]): { sql: string; params: string[] } => {
  const ascii = wanted.filter((w) => /^[\x00-\x7f]+$/.test(w));
  return { sql: ascii.map(() => `${column} LIKE ?`).join(' AND ') || '1', params: ascii.map((w) => `%${w}%`) };
};
function lineAround(text: string, wanted: readonly string[]): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const lower = flat.toLowerCase();
  const at = Math.max(0, Math.min(...wanted.map((w) => lower.indexOf(w)).filter((i) => i >= 0), flat.length));
  const start = at > CONTEXT_CHARS / 2 ? at - 60 : 0;
  return `${start ? '…' : ''}${flat.slice(start, start + CONTEXT_CHARS)}`;
}

interface SessionRow { id: string; agent: string | null; project_id: string | null; last_seen: number | null; ended: number; row: string | null }
async function sessionsWhere(r: LookupRecord, where: string, params: readonly Param[]): Promise<SessionRow[]> {
  const keys = [...new Set(((await r.raw(`SELECT s.id FROM sessions s WHERE ${where}`, params)) as { id: string }[]).map((s) => letters(s.id)))];
  if (!keys.length) return [];
  const rows = (await r.raw(`SELECT s.id, s.agent, s.project_id, s.last_seen, EXISTS (SELECT 1 FROM events e WHERE e.session_id = s.id AND e.kind = 'session.end') AS ended,
    (SELECT row FROM rows WHERE id = 'session:' || s.id) AS row FROM sessions s WHERE replace(s.id, '-', '') IN (${marks(keys)}) ORDER BY s.agent IS NULL, s.id`, keys)) as SessionRow[];
  const hooksRowFirst = new Map<string, SessionRow>();
  for (const row of rows) {
    const key = letters(row.id);
    const first = hooksRowFirst.get(key);
    if (first) first.last_seen = Math.max(first.last_seen ?? 0, row.last_seen ?? 0);
    else hooksRowFirst.set(key, { ...row });
  }
  return [...hooksRowFirst.values()].sort((a, b) => (b.last_seen ?? 0) - (a.last_seen ?? 0) || (a.id < b.id ? -1 : 1));
}
function shownOf(s: SessionRow): Pick<LookupHit, 'session' | 'title' | 'agent' | 'repo' | 'word' | 'ended'> {
  let row: { title?: string; word?: string } = {};
  try { row = s.row ? (JSON.parse(s.row) as typeof row) : {}; } catch { row = {}; }
  return { session: s.id, title: row.title ?? null, agent: s.agent, repo: s.project_id, word: row.word ?? null, ended: s.ended === 1 };
}

async function references(r: LookupRecord, query: string): Promise<LookupHit[]> {
  const q = query.trim();
  if (!q || /\s/.test(q)) return [];
  const sessions = (rows: SessionRow[], context: string): LookupHit[] => rows.map((s) => ({ handle: `session:${letters(s.id)}`, address: `session/${s.id}`, by: 'reference', context, ...shownOf(s) }));
  const ask = ASK.exec(q);
  if (ask) {
    const asked = (await r.raw('SELECT id, question FROM asks WHERE id = ?', [ask[1]!])) as { id: string; question: string | null }[];
    return asked.map((a) => ({ handle: `ask:${a.id}`, address: `ask/${a.id}`, by: 'reference', context: a.question ?? '' }));
  }
  const number = NUMBER.exec(q)?.[1];
  const pr = PR.exec(q) ?? (number ? [q, undefined, number] : null);
  const issue = ISSUE.exec(q) ?? (number ? [q, undefined, number] : null);
  const landed = (field: 'pr' | 'issue', repo: string | undefined): string => `s.id IN (SELECT coalesce(m.session_id, c.session_id) FROM events e LEFT JOIN commits m ON m.sha = json_extract(e.data, '$.head') LEFT JOIN claims c ON 'claim:' || c.id = json_extract(e.data, '$.claim')
    WHERE e.kind = 'landing.made' AND json_extract(e.data, '$.${field}') = ?${repo ? " AND json_extract(e.data, '$.repo') = ?" : ''})`;
  const found: LookupHit[] = [];
  if (pr) {
    const opened = pr[1] ? `%/${pr[1]}/pull/${pr[2]}` : `%/pull/${pr[2]}`;
    found.push(...sessions(await sessionsWhere(r, `s.id IN (SELECT session_id FROM session_readings WHERE reading LIKE 'Opened pull request ' || ?) OR ${landed('pr', pr[1])}`,
      [opened, Number(pr[2]), ...(pr[1] ? [pr[1]] : [])]), pr[1] ? `opened ${q}` : `pull request ${q}`));
  }
  if (issue) found.push(...sessions(await sessionsWhere(r, landed('issue', issue[1]), [Number(issue[2]), ...(issue[1] ? [issue[1]] : [])]), `issue ${q}`));
  if (pr || issue) return firstByHandle(found);
  const link = APP_LINKS.map((re) => re.exec(q)).find(Boolean);
  if (link) return sessions(await sessionsWhere(r, 's.id = ? OR s.thread_id = ?', [link[1]!, link[1]!]), `linked ${q}`);
  if (SHA.test(q)) found.push(...sessions(await sessionsWhere(r, 's.id IN (SELECT session_id FROM commits WHERE sha LIKE ?)', [`${q.toLowerCase()}%`]), `made commit ${q.toLowerCase()}`));
  if (!ID_OR_BRANCH.test(q)) return found;
  const id = q.replace(/^session[:/]/, '');
  const prefix = letters(id).length >= SHORTEST_ID_PREFIX ? letters(id) : null;
  found.push(...sessions(await sessionsWhere(r, `s.id = ? OR s.thread_id = ? OR replace(s.id, '-', '') LIKE ? || '%'`, [id, id, prefix]), `session ${id}`));
  found.push(...sessions(await sessionsWhere(r, 's.branch = ?', [q]), `on branch ${q}`));
  return firstByHandle(found);
}

async function words(r: LookupRecord, query: string, messages?: LookupRecord['findMessages']): Promise<LookupHit[]> {
  const wanted = queryWords(query);
  if (!wanted.length) return [];
  const terms = indexTerms(wanted);
  const said: FoundMessage[] = [];
  if (terms.some((forms) => forms.every((f) => [...f].length >= SHORTEST_INDEXED_WORD))) {
    const archived = ((await r.raw(`SELECT a.id FROM sessions a LEFT JOIN (SELECT replace(id, '-', '') AS k, max(last_seen) AS seen FROM sessions GROUP BY k) b
      ON b.k = replace(a.id, '-', '') WHERE a.transcript IS NOT NULL ORDER BY b.seen DESC, a.id`)) as { id: string }[]).map((s) => s.id);
    const accept = (m: Message) => m.tool === undefined && holdsWords(m.text, wanted);
    for (let at = 0; at < archived.length && said.length < MOST_HITS; at += SESSIONS_PER_ARCHIVE_READ) {
      const sessions = archived.slice(at, at + SESSIONS_PER_ARCHIVE_READ);
      const limit = MOST_HITS - said.length;
      const batch = messages ? (await messages(terms, sessions)).filter(accept).slice(0, limit) : await r.findMessages(terms, sessions, { limit, accept });
      said.push(...batch);
    }
  }
  const path = asciiWordsIn('f.path', wanted);
  const touched = ((await r.raw(`SELECT f.session, f.path FROM session_files f WHERE ${path.sql} ORDER BY f.last DESC LIMIT ${MOST_HITS}`, path.params)) as { session: string; path: string }[]).filter((f) => holdsWords(f.path, wanted));
  const ids = [...new Set([...said.map((m) => m.session), ...touched.map((f) => f.session)])];
  const shown = new Map((await sessionsWhere(r, `s.id IN (${marks(ids)})`, ids)).map((s) => [letters(s.id), s]));
  const of = (session: string): ReturnType<typeof shownOf> | { session: string } => { const s = shown.get(letters(session)); return s ? shownOf(s) : { session }; };
  const hits: LookupHit[] = said.map((m) => ({ handle: `session:${letters(m.session)}#${m.id}`, address: `session/${shown.get(letters(m.session))?.id ?? m.session}/${m.id}`, by: 'words', context: lineAround(m.text, wanted), ...of(m.session) }));
  for (const f of touched) hits.push({ handle: `session:${letters(f.session)}`, address: `session/${f.session}`, by: 'words', context: `touched ${f.path}`, ...of(f.session) });
  const claim = asciiWordsIn('text', wanted);
  for (const c of (await r.raw(`SELECT handle, text FROM wiki_claims WHERE state = 'in force' AND ${claim.sql} ORDER BY log_pos DESC LIMIT ${MOST_HITS}`, claim.params)) as { handle: string; text: string }[]) {
    if (holdsWords(c.text, wanted)) hits.push({ handle: c.handle, address: await claimAddress(r, c.handle), by: 'words', context: lineAround(c.text, wanted) });
  }
  const decided = asciiWordsIn("(coalesce(a.question, '') || ' ' || coalesce(d.answer, ''))", wanted);
  for (const d of (await r.raw(`SELECT d.id, d.answer, d.ask_id, a.question FROM decisions d LEFT JOIN asks a ON a.id = d.ask_id WHERE d.state = 'active' AND ${decided.sql}
    ORDER BY d.created DESC LIMIT ${MOST_HITS}`, decided.params)) as { id: string; answer: string | null; ask_id: string | null; question: string | null }[]) {
    let answer = d.answer ?? '';
    try { answer = String(JSON.parse(answer || '""')); } catch { answer = d.answer ?? ''; }
    const text = [d.question, answer].filter(Boolean).join(' → ');
    if (holdsWords(text, wanted)) hits.push({ handle: `decision:${d.id}`, address: d.question && d.ask_id ? `ask/${d.ask_id}` : null, by: 'words', context: lineAround(text, wanted) });
  }
  return hits;
}
async function claimAddress(r: LookupRecord, handle: string): Promise<string | null> {
  const [source] = (await r.raw('SELECT at FROM wiki_sources WHERE claim = ? AND at IS NOT NULL ORDER BY n LIMIT 1', [handle])) as { at: string }[];
  const message = /^session:([0-9A-Za-z]+)(?:#(.+))?$/.exec(source?.at ?? '');
  if (message) {
    const [s] = await sessionsWhere(r, "replace(s.id, '-', '') = ?", [message[1]!]);
    return s ? `session/${s.id}${message[2] ? `/${message[2]}` : ''}` : null;
  }
  const decision = /^decision:(.+)$/.exec(source?.at ?? '');
  const [d] = decision ? (await r.raw('SELECT d.ask_id FROM decisions d JOIN asks a ON a.id = d.ask_id WHERE d.id = ?', [decision[1]!])) as { ask_id: string }[] : [];
  return d ? `ask/${d.ask_id}` : null;
}

export async function lookup(r: LookupRecord, query: string, o: { referencesOnly?: true; messages?: LookupRecord['findMessages'] } = {}): Promise<Lookup> {
  const named = await references(r, query);
  const found = o.referencesOnly ? [] : await words(r, query, o.messages);
  const hits = firstByHandle([...named, ...found]);
  return hits.length ? { hits } : { hits, none: nothingNames(query, !o.referencesOnly) };
}

export async function referenceAddress(ref: string, root = join(homedir(), '.deepbuild')): Promise<{ address: string } | { none: string }> {
  let record: RecordReader;
  try { record = openRecordReader({ path: join(root, 'ledger.db') }); } catch { return { none: nothingNames(ref, false) }; }
  try {
    const address = (await lookup(record, ref, { referencesOnly: true })).hits.find((h) => h.address)?.address;
    return address ? { address } : { none: nothingNames(ref, false) };
  } finally {
    record.close();
  }
}
