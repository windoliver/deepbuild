// The projections: every table but `events`, each a function of the events alone, in log_pos order. A
// projection reads no clock, setting, file or evidence bytes; a state that comes from time, such as a
// stale lease or a defaulted ask, comes from an event that says so. Dropping every table here and
// replaying the log rebuilds them all (design: One event log, with tables built from it).
import type { JsonValue } from '@deepbuild/contracts';
import type { Statement } from 'better-sqlite3';
import { CHECKED, judge, parseClaimLine, ROLLERS, YOURS, type LearnedChange } from './learned.js';
import { isAgent, letters } from './rules.js';
import { gate, isNewLease, liveLeaseOfHolder, type Refusal } from './lifecycle.js';
import type { Db } from './storage.js';

/** One event as the projections read it: the stored row, with its data parsed and migrated. */
export interface Projected {
  id: string;
  v: number;
  kind: string;
  ts: number;
  seq: bigint | null;
  log_pos: number;
  session: string | null;
  project: string | null;
  agent: string | null;
  host: string | null;
  writer: string;
  actor: string;
  scope: string;
  subject: string | null;
  data: JsonValue;
  evidence: string[];
}

interface TableDef { name: string; pk: string[]; columns: string; indexes?: string[]; fts?: true; fill?: string }
type Row = Record<string, unknown>;
type Obj = { [key: string]: JsonValue };

const T = (name: string, pk: string[], columns: string, indexes?: string[]): TableDef => ({ name, pk, columns, ...(indexes ? { indexes } : {}) });
const EVIDENCED = ['reading.recorded', 'ci.archived', 'decision.created', 'decision.applied', 'verdict.made'];
const CITING = new Set([...EVIDENCED, 'transcript.archived', 'state.read']);
const CITES_FILL = `INSERT OR IGNORE INTO cites (hash, kind)
  SELECT j.value, e.kind FROM events e, json_each(e.evidence) j WHERE e.kind IN (${EVIDENCED.map((k) => `'${k}'`).join(', ')}) AND e.evidence IS NOT NULL AND j.type = 'text'
  UNION ALL SELECT json_extract(e.data, '$.evidence'), e.kind FROM events e WHERE e.kind = 'transcript.archived' AND json_type(e.data, '$.evidence') = 'text'
  UNION ALL SELECT json_extract(j.value, '$.digest'), e.kind FROM events e, json_each(e.data, '$.readings') j WHERE e.kind = 'state.read' AND json_type(j.value, '$.digest') = 'text'`;
/** Every projection, with the columns the design's data model names (and the ones the record adds). */
const TABLES: readonly TableDef[] = [
  T('sessions', ['id'], 'id TEXT, thread_id TEXT, parent_id TEXT, agent TEXT, project_id TEXT, worktree TEXT, branch TEXT, pid INTEGER, status TEXT NOT NULL DEFAULT \'running\', last_seen INTEGER, ended_log_pos INTEGER, transcript TEXT, cause TEXT, status_at INTEGER, seen_at INTEGER, host TEXT', ['project_id, status, last_seen', 'last_seen WHERE last_seen IS NOT NULL', 'worktree', 'ended_log_pos', 'ended_log_pos, id WHERE ended_log_pos IS NOT NULL']),
  // Indexed by task: deep_claim reads the sessions that claimed its task (#1868).
  T('claims', ['id'], 'id TEXT, session_id TEXT, kind TEXT, subject_ref TEXT, text TEXT, created INTEGER, verdict_id TEXT, attempt INTEGER, commit_sha TEXT, round INTEGER, stalled_rule TEXT, state TEXT', ['subject_ref', 'session_id, created, id', 'verdict_id']),
  T('definitions', ['task_ref'], 'task_ref TEXT, id TEXT, thread_id TEXT, issue_rev TEXT, base_commit TEXT, requirements TEXT, deliverables TEXT, budget TEXT, hash TEXT, locked_at INTEGER, state TEXT, dispute_ask TEXT'),
  T('attempts', ['task_ref', 'attempt'], 'task_ref TEXT, attempt INTEGER, session_id TEXT, child_id TEXT, worktree TEXT, base TEXT', ['session_id']),
  T('checks', ['id'], 'id TEXT, project_id TEXT, name TEXT, type TEXT, spec_hash TEXT, lane TEXT, min_runs INTEGER, owner TEXT, protected INTEGER'),
  // Indexed by claim: deep_status reads each claim's runs (#1868).
  T('runs', ['id'], 'id TEXT, check_id TEXT, claim_id TEXT, host TEXT, needs TEXT, commit_sha TEXT, env_fingerprint TEXT, started INTEGER, ended INTEGER, outcome TEXT, tests_run INTEGER, passed INTEGER, evidence TEXT, assertion TEXT, expected TEXT, actual TEXT, step TEXT, points_to TEXT', ['claim_id', 'check_id, outcome']),
  T('verdicts', ['id'], 'id TEXT, handle TEXT, claim_id TEXT, outcome TEXT, reasons TEXT, requirements TEXT, smallest TEXT, points_to TEXT, commit_sha TEXT, key TEXT, created INTEGER, stale INTEGER NOT NULL DEFAULT 0, because TEXT', ['claim_id, created', 'outcome']),
  T('asks', ['id'], 'id TEXT, kind TEXT, key TEXT, question TEXT, options TEXT, recommended TEXT, default_option TEXT, provisional INTEGER, session_id TEXT, owner TEXT, fallback TEXT, deadline INTEGER, later_until INTEGER, pinned_to TEXT, status TEXT NOT NULL DEFAULT \'open\', outcome TEXT NOT NULL DEFAULT \'unanswered\', batch_id TEXT, created INTEGER, answered INTEGER, answer TEXT, decision TEXT', ['status, deadline', 'session_id, status', 'key, created']),
  // Indexed by scope: a session starting reads its own decisions back (#824).
  T('decisions', ['id'], 'id TEXT, key TEXT, scope TEXT, answer TEXT, by TEXT, ask_id TEXT, state TEXT, created INTEGER, overruled_by TEXT, applied INTEGER NOT NULL DEFAULT 0', ['scope']),
  T('leases', ['id'], 'id TEXT, kind TEXT, key TEXT, host TEXT, mode TEXT, holder TEXT, expires INTEGER, state TEXT', ['host, kind, key', 'state', 'holder, state']),
  T('evidence', ['hash'], 'hash TEXT, kind TEXT, type TEXT, size INTEGER, source TEXT, origin TEXT, redaction TEXT, license TEXT, step_times TEXT, derived_from TEXT'),
  { ...T('cites', ['hash', 'kind'], 'hash TEXT, kind TEXT'), fill: CITES_FILL },
  T('commits', ['sha'], 'sha TEXT, session_id TEXT, worktree TEXT, created INTEGER', ['session_id, created']),
  T('rollups', ['source', 'span', 'start'], 'source TEXT, span TEXT, start INTEGER, evidence TEXT'),
  T('layer_rows', ['layer', 'project', 'parent', 'level'], 'layer TEXT, project TEXT, parent TEXT, level INTEGER, evidence TEXT, log_pos INTEGER'),
  T('tasks', ['task_ref'], 'task_ref TEXT, thread TEXT, state TEXT, owner TEXT, title TEXT, round INTEGER, created INTEGER, closed INTEGER, by_verdict TEXT'),
  T('open_items', ['task_ref', 'text'], 'task_ref TEXT, text TEXT, opened INTEGER, closed INTEGER'),
  T('notices', ['kind', 'key'], 'kind TEXT, key TEXT, id TEXT, subscribed_by TEXT, created INTEGER, sent INTEGER, cites TEXT'),
  T('readings', ['reading'], 'reading TEXT, value TEXT, unit TEXT, as_of INTEGER, source TEXT, n INTEGER, outside INTEGER'),
  // A session's reported request cost (#42); a session with no row here has none captured, never $0.
  T('session_costs', ['session_id'], 'session_id TEXT, usd REAL, n INTEGER'),
  T('plans', ['ask'], 'ask TEXT, steps TEXT, hash TEXT, diff TEXT, answered_hash TEXT'),
  T('deliveries', ['delivery'], 'delivery TEXT, via TEXT, outcome TEXT, recipient TEXT'),
  T('dry_merges', ['a', 'b'], 'a TEXT, b TEXT, conflicts TEXT, as_of INTEGER'),
  T('session_files', ['session', 'path'], 'session TEXT, path TEXT, kind TEXT, last INTEGER', ['path, session']),
  T('documents', ['doc'], 'doc TEXT, rev INTEGER, writer TEXT, hash TEXT'),
  T('notes', ['note'], 'note TEXT, doc TEXT, item TEXT, rev INTEGER, region TEXT, text TEXT, state TEXT, opened INTEGER, closed INTEGER, by TEXT'),
  T('suggestions', ['suggestion'], 'suggestion TEXT, doc TEXT, item TEXT, writer TEXT, base INTEGER, filed INTEGER, outcome TEXT, rev INTEGER'),
  T('returns', ['id'], 'id TEXT, session TEXT, turn INTEGER, did_work INTEGER, at INTEGER', ['session, turn']),
  T('learned_layer', ['id'], 'id TEXT, kind TEXT, layer TEXT, target TEXT, scope TEXT, created INTEGER, state TEXT, reason TEXT, flagged TEXT, handle TEXT, diff TEXT, evidence TEXT, supersedes TEXT, applied_by TEXT, log_pos INTEGER', ['handle', 'supersedes', 'layer, target', 'log_pos']),
  // Which learned change cites which change's handle, so a rollback finds what it flags without reading every row.
  T('learned_cites', ['handle', 'id'], 'handle TEXT, id TEXT'),
  // The record's reading of each session's turns: which turn each event belongs to and its place in it.
  T('turns', ['session_id', 'idx'], 'session_id TEXT, idx INTEGER, number INTEGER, start_seq INTEGER, start_id TEXT, stop_seq INTEGER, stopped INTEGER NOT NULL DEFAULT 0, last_seq INTEGER, last_id TEXT'),
  T('turn_events', ['event_id'], 'event_id TEXT, session_id TEXT, turn_idx INTEGER, eff_seq INTEGER, eff_id TEXT, log_pos INTEGER', ['session_id, turn_idx, eff_seq, eff_id, log_pos']),
  T('session_readings', ['session_id', 'reading'], 'session_id TEXT, reading TEXT, since INTEGER'),
  // The list every reader shows (#1463): each row the core built, as its newest row.set gives it, in the list's order.
  T('rows', ['id'], 'id TEXT, ord TEXT, row TEXT, log_pos INTEGER', ["json_extract(row, '$.title')", 'ord, id']),
  // The wiki's claims in force (#355), each from its newest change in force, with its sources and its links, and
  // their text in SQLite FTS5: the default index deep_search reads, rebuilt like every table here.
  T('wiki_claims', ['handle'], 'handle TEXT, page TEXT, claim TEXT, text TEXT, known TEXT, proof INTEGER, scope TEXT, change TEXT, state TEXT, log_pos INTEGER', ['state, scope', 'page, state', 'change']),
  T('wiki_sources', ['claim', 'n'], 'claim TEXT, n INTEGER, at TEXT, repo TEXT, path TEXT, commit_sha TEXT, quote TEXT, role TEXT, hash TEXT', ['at']),
  T('wiki_links', ['claim', 'url'], 'claim TEXT, url TEXT'),
  { name: 'wiki_text', pk: ['handle'], columns: 'handle UNINDEXED, page UNINDEXED, text', fts: true },
];
/** The record's reading of turns is keyed by event IDs; it serves `session()` and is not a listed projection; the wiki's text is wiki_claims' index. */
const INTERNAL = new Set(['turns', 'turn_events', 'wiki_text']);
const TURNS_CACHED = 64;
export const PROJECTIONS: readonly string[] = TABLES.filter((t) => !INTERNAL.has(t.name)).map((t) => t.name);
const byName = new Map(TABLES.map((t) => [t.name, t]));
export const tableDef = (name: string): TableDef | undefined => byName.get(name);

interface Turn { idx: number; number: number | null; startSeq: bigint | null; startId: string; stopSeq: bigint | null; stopped: boolean; lastSeq: bigint | null; lastId: string }

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Whether key (seq, id) sorts after key (seq2, id2): by stamp, a null stamp first, ties by ID. */
const after = (seq: bigint | null, id: string, seq2: bigint | null, id2: string): boolean =>
  seq === seq2 ? id > id2 : seq2 === null ? true : seq === null ? false : seq > seq2;
const str = (v: unknown): string | null => (typeof v === 'string' ? v : v === null || v === undefined ? null : typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(v));
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : typeof v === 'boolean' ? Number(v) : null);
const json = (v: unknown): string | null => (v === undefined ? null : JSON.stringify(v));
/** A handle's ID: `claim:01K…` reads as `01K…`. */
const bare = (v: unknown): string | null => (typeof v === 'string' ? v.replace(/^[a-z_]+:/, '') : null);
/** The session a handle names: session:<id>, or session:<id>#<message> for a message of it. */
const sessionOf = (v: unknown): string | null => (typeof v === 'string' && v.startsWith('session:') ? v.slice(8).split('#')[0]! : null);
/** The start of every write below: `INSERT INTO table (cols) VALUES (?, …)`. */
const insert = (table: string, cols: readonly string[]): string => `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
const TOOL = new Set(['tool.before', 'tool.after']);
/** The kinds that can change which wiki claim is in force. */
const WIKI_KINDS = new Set(['learn.applied', 'learn.widened', 'learn.rolled_back', 'learn_check.made']);
const ENDED = new Set(['finished', 'failed']);
/** The kinds that do more than move a lifecycle object: a refused move leaves out only the move. */
const PARTIAL = new Set(['ask.batched', 'decision.applied', 'run.started', 'verdict.made', 'claim.sent_back', 'claim.stalled']);
const citedBy = (e: Projected, d: Obj): unknown[] => (e.kind === 'transcript.archived' ? [d.evidence] : e.kind === 'state.read' ? (Array.isArray(d.readings) ? d.readings.map((r) => (isObj(r) ? r.digest : null)) : []) : e.evidence);

export class Projector {
  private readonly statements = new Map<string, Statement<unknown[]>>();
  /** `up`'s statements by table, each with the columns it writes, in the order a row names them. */
  private readonly ups = new Map<string, { cols: string[]; stmt: Statement<unknown[]> }[]>();
  private readonly turns = new Map<string, Turn[]>();

  constructor(private readonly db: Db, private readonly plant?: 'turn-closes-at-child-stop') {}

  /**
   * Creates each table that is missing, one with a fill filled from the log in the same commit unless a replay follows.
   * A table an older version made with other columns is left as it is, and the first such is returned by name: the
   * record then rebuilds, which drops and remakes every table and replays the log in one commit.
   */
  ensure(filled = true): string | undefined {
    let stale: string | undefined;
    for (const t of TABLES) {
      const have = (this.db.prepare('SELECT name FROM pragma_table_info(?)').all(t.name) as { name: string }[]).map((c) => c.name).join(',');
      if (have && have !== t.columns.split(',').map((c) => c.trim().split(' ')[0]).join(',')) {
        stale ??= t.name;
        continue;
      }
      this.db.transaction(() => {
        if (t.fts) this.db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS ${t.name} USING fts5(${t.columns}, tokenize = 'unicode61')`);
        else this.db.exec(`CREATE TABLE IF NOT EXISTS ${t.name} (${t.columns}, PRIMARY KEY (${t.pk.join(', ')})) STRICT`);
        for (const [i, index] of (t.indexes ?? []).entries()) {
          const [columns, where] = index.split(' WHERE ');
          this.db.exec(`CREATE INDEX IF NOT EXISTS ${t.name}_${i} ON ${t.name} (${columns})${where ? ` WHERE ${where}` : ''}`);
        }
        if (!have && filled && t.fill) this.db.exec(t.fill);
      })();
    }
    return stale;
  }
  /** Drops every projection, so a replay starts from nothing. */
  drop(): void {
    for (const t of TABLES) this.db.exec(`DROP TABLE IF EXISTS ${t.name}`);
    this.statements.clear();
    this.ups.clear();
    this.turns.clear();
    this.ensure(false);
  }
  /** Forgets cached state, so the next event reads the tables as they are. */
  forget(): void {
    this.turns.clear();
  }

  private stmt(sql: string, key = sql) {
    let s = this.statements.get(key);
    if (!s) {
      s = this.db.prepare(sql);
      this.statements.set(key, s);
    }
    return s;
  }
  /** The statement `key` names, its SQL built only the first time: the row writers below run once per event. */
  private built(key: string, build: () => string) {
    return this.statements.get(key) ?? this.stmt(build(), key);
  }
  /**
   * Inserts the row, or updates the named columns of the row with its key. Its statement is found by the table and
   * the columns themselves: the key string `built` takes, made for every row, was a twentieth of a replay's instructions.
   */
  private up(table: string, row: Row): void {
    const cols = Object.keys(row);
    let shapes = this.ups.get(table);
    if (!shapes) this.ups.set(table, (shapes = []));
    let found: Statement<unknown[]> | undefined;
    for (const shape of shapes) {
      const have = shape.cols;
      let i = have.length === cols.length ? 0 : -1;
      while (i >= 0 && i < have.length && have[i] === cols[i]) i++;
      if (i === have.length) { found = shape.stmt; break; }
    }
    if (!found) {
      found = this.built(`up ${table} ${cols}`, () => {
        const def = byName.get(table)!;
        const rest = cols.filter((c) => !def.pk.includes(c));
        return `${insert(table, cols)} ON CONFLICT (${def.pk.join(', ')}) DO ${rest.length ? `UPDATE SET ${rest.map((c) => `${c} = excluded.${c}`).join(', ')}` : 'NOTHING'}`;
      });
      shapes.push({ cols, stmt: found });
    }
    found.run(...cols.map((c) => row[c] ?? null));
  }
  /** Inserts the row, or fills only the columns still empty: the first value of each one stands. */
  private fill(table: string, row: Row): void {
    const cols = Object.keys(row);
    this.built(`fill ${table} ${cols}`, () => {
      const def = byName.get(table)!;
      const rest = cols.filter((c) => !def.pk.includes(c));
      return `${insert(table, cols)} ON CONFLICT (${def.pk.join(', ')}) DO UPDATE SET ${rest.map((c) => `${c} = COALESCE(${c}, excluded.${c})`).join(', ')}`;
    }).run(...cols.map((c) => row[c] ?? null));
  }
  /**
   * Inserts the row, or writes its columns only while `mark` is still empty: the first event of its kind owns
   * them all, empty ones included. A column in `keep` is filled only when empty, whichever event wrote it first.
   */
  private once(table: string, row: Row, mark: string, keep: readonly string[] = []): void {
    const cols = Object.keys(row);
    this.built(`once ${table} ${cols} ${mark} ${keep}`, () => {
      const def = byName.get(table)!;
      const set = cols.filter((c) => !def.pk.includes(c)).map((c) => (keep.includes(c) ? `${c} = COALESCE(${table}.${c}, excluded.${c})` : `${c} = excluded.${c}`));
      return `${insert(table, cols)} ON CONFLICT (${def.pk.join(', ')}) DO UPDATE SET ${set.join(', ')} WHERE ${table}.${mark} IS NULL`;
    }).run(...cols.map((c) => row[c] ?? null));
  }
  private add(table: string, row: Row): void {
    const cols = Object.keys(row);
    this.built(`add ${table} ${cols}`, () => `${insert(table, cols)} ON CONFLICT DO NOTHING`).run(...cols.map((c) => row[c] ?? null));
  }
  /** Updates the named columns of the rows the where clause names; a row that isn't there stays absent. */
  private set(table: string, values: Row, where: Row): void {
    const cols = Object.keys(values);
    const keys = Object.keys(where);
    this.built(`set ${table} ${cols} ${keys}`, () => `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE ${keys.map((k) => `${k} = ?`).join(' AND ')}`).run(...cols.map((c) => values[c] ?? null), ...keys.map((k) => where[k] ?? null));
  }
  /** Adds an amount to a running reading: its value the sum so far, n how many added, as of the newest. */
  private accrue(reading: string | null, amount: number, unit: string, e: Projected): void {
    if (reading === null) return;
    this.stmt('INSERT INTO readings (reading, value, unit, as_of, source, n, outside) VALUES (?, ?, ?, ?, ?, 1, 0) ON CONFLICT (reading) DO UPDATE SET '
      + 'value = CAST(CAST(readings.value AS REAL) + CAST(excluded.value AS REAL) AS TEXT), n = readings.n + 1, as_of = MAX(readings.as_of, excluded.as_of)')
      .run(reading, JSON.stringify(amount), unit, e.ts, e.writer);
  }

  /**
   * Projects one event, and returns the moves its lifecycle tables refuse, which it leaves out (lifecycle.ts). An
   * event from before the record had its gate isn't gated.
   */
  apply(e: Projected, gated = true): Refusal[] {
    const d: Obj = isObj(e.data) ? e.data : {};
    // The core's reading of a session's state, and its finding the agent's process gone (#992), are no sign of the
    // session: they move neither when it was last seen nor its turn. Nor is a name given to it (#2018), nor the core's
    // reading of its unpushed commits or of holds that only watch (#2019).
    if (e.session && e.kind !== 'session.state' && e.kind !== 'session.gone' && e.kind !== 'session.named' && e.kind !== 'commits.unpushed' && e.kind !== 'holds.watch') {
      // The newest stamp seen: a late or spooled event never moves a session back. `seen_at` is that event's place in
      // the log, and `status_at` below the place of the event that set its status: the facts its state is read from (#2018).
      this.stmt('INSERT INTO sessions (id, last_seen, seen_at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET seen_at = CASE WHEN excluded.last_seen >= COALESCE(sessions.last_seen, excluded.last_seen) THEN excluded.seen_at ELSE sessions.seen_at END, last_seen = MAX(COALESCE(sessions.last_seen, excluded.last_seen), excluded.last_seen)').run(e.session, e.ts, e.log_pos);
      // A session is on the host its first event named (#999).
      if (e.host) this.fill('sessions', { id: e.session, host: e.host });
      // What its own hooks say of a session's attention (#18): a prompt starts work, a permission prompt waits on you,
      // a call is work again unless its turn already stopped, and a stop ends the turn finished, failed, or stuck on a
      // block only you or a service can clear. The core and the app say the rest with session.attention.
      if (e.writer === 'hook' && !d.child) {
        const state = e.kind === 'user.ask' || e.kind === 'tool.before' || e.kind === 'tool.after' ? 'working' : e.kind === 'permission.request' ? 'waiting'
          : e.kind === 'agent.stop' ? (d.outcome !== 'failed' ? 'finished' : d.owner === 'you' || d.owner === 'service' ? 'stuck' : 'failed') : undefined;
        const late = e.kind === 'tool.before' || e.kind === 'tool.after' ? " AND status NOT IN ('finished', 'failed', 'stuck')" : '';
        if (state) this.stmt(`UPDATE sessions SET status = ?, ended_log_pos = ?, status_at = ? WHERE id = ?${late}`).run(state, ENDED.has(state) ? e.log_pos : null, e.log_pos, e.session);
        // A session that ends while a prompt of its agent's showed waits on no one (#992).
        if (e.kind === 'session.end') this.stmt("UPDATE sessions SET status = 'finished', ended_log_pos = ?, status_at = ? WHERE id = ? AND status = 'waiting'").run(e.log_pos, e.log_pos, e.session);
        // The session's row shows its newest stop's cause, from the closed set (#85); NULL before any stop.
        if (e.kind === 'agent.stop') this.up('sessions', { id: e.session, cause: str(d.cause) });
      }
      // A reading the hub took of a session is about it, never one of its turn's events.
      // Nor is a subagent's stop: it ends no turn of the session's.
      if (e.kind !== 'session.reading' && (!d.child || this.plant === 'turn-closes-at-child-stop')) this.turn(e, d);
    }
    if (CITING.has(e.kind)) for (const hash of citedBy(e, d)) if (typeof hash === 'string' && hash) this.stmt('INSERT OR IGNORE INTO cites (hash, kind) VALUES (?, ?)').run(hash, e.kind);
    const { moves, refused } = gate(e, (sql, ...params) => this.stmt(sql).get(...params) as Row | undefined, gated);
    // An event that does more than move objects keeps the rest; one that only moves them changes nothing more.
    if (refused.length && !PARTIAL.has(e.kind)) return refused;
    const moved = (object: string): string | undefined => moves.find((m) => m.object === object)?.to;
    switch (e.kind) {
      case 'session.reading':
        if (e.session) this.add('session_readings', { session_id: e.session, reading: str(d.reading), since: e.log_pos });
        break;
      case 'session.start':
        // The start's values are the session's first: a worktree the app recorded since, if the start landed late, stands.
        if (e.session) this.fill('sessions', { id: e.session, agent: str(d.agent), worktree: str(d.worktree), branch: str(d.branch), thread_id: str(d.thread), project_id: e.project });
        break;
      case 'session.attention': {
        // A hook speaks only for its own session; the app and the core may name another.
        // A subject naming the event's own session by its handle (letters and digits) is that session's row.
        const named = sessionOf(e.subject);
        const id = e.writer === 'hook' || (e.session && named === letters(e.session)) ? e.session : named ?? e.session;
        const state = str(d.state);
        // A hook's idle prompt after a stop that failed or got stuck leaves the stop's state (#992).
        const stopped = e.writer === 'hook' && state === 'finished' && id ? (this.stmt('SELECT status FROM sessions WHERE id = ?').get(id) as { status: string | null } | undefined)?.status : undefined;
        if (id && stopped !== 'failed' && stopped !== 'stuck') this.up('sessions', { id, status: state, ended_log_pos: state && ENDED.has(state) ? e.log_pos : null, status_at: e.log_pos });
        // The core's end of its own session ends a turn no stop will: the prompt it answered in the model's place (#83).
        if (id && id === e.session && e.writer === 'core' && state && ENDED.has(state)) {
          const turns = this.turnsOf(id);
          const open = turns[turns.length - 1];
          if (open && !open.stopped) { open.stopped = true; this.saveTurn(id, open); }
        }
        break;
      }
      case 'session.child_started': {
        // A handle holds a session's ID by its letters and digits: each names the row of the session it spells.
        const row = (v: unknown): string | null => {
          const named = sessionOf(v);
          const found = named ? (this.stmt("SELECT id FROM sessions WHERE replace(id, '-', '') = ?").get(named) as { id: string } | undefined) : undefined;
          return found?.id ?? named;
        };
        const child = row(d.child);
        if (child) this.up('sessions', { id: child, parent_id: row(d.parent) });
        break;
      }
      case 'worktree.created': {
        const owner = sessionOf(d.owner);
        if (owner) this.up('sessions', { id: owner, worktree: str(d.path), branch: str(d.branch) });
        break;
      }
      case 'worktree.removed': {
        // Only the worktree it names: the session may have moved to another since.
        const owner = sessionOf(d.owner);
        if (owner) this.stmt('UPDATE sessions SET worktree = NULL, branch = NULL WHERE id = ? AND worktree = ?').run(owner, str(d.path));
        break;
      }
      case 'transcript.archived': {
        const session = bare(d.session);
        // Its copy is recorded under the repo its folder is in (#356): the session's first project stands.
        if (session) { this.up('sessions', { id: session, transcript: str(d.evidence) }); if (e.project) this.fill('sessions', { id: session, project_id: e.project }); }
        break;
      }
      case 'agent.stop':
        if (d.child) break;
        this.up('returns', { id: e.id, session: e.session, turn: int(d.turn), did_work: int(d.did_work), at: e.ts });
        break;
      case 'commit.made':
        this.up('commits', { sha: str(d.sha), session_id: e.session ?? sessionOf(e.subject), worktree: str(d.worktree), created: e.ts });
        break;
      case 'tool.before':
      case 'tool.after':
        if (e.session && Array.isArray(d.paths)) for (const path of d.paths) if (typeof path === 'string') this.up('session_files', { session: e.session, path, kind: str(d.kind), last: e.ts });
        break;
      case 'claim.made': {
        const commit = str(d.commit);
        this.up('claims', { id: e.id, session_id: e.session, kind: str(d.scope), subject_ref: str(d.task_ref), created: e.ts, attempt: int(d.attempt), commit_sha: commit });
        const attempt = int(d.attempt);
        // A verdict can land first; then its claim stays judged.
        this.fill('claims', { id: e.id, state: 'pending' });
        if (attempt !== null && typeof d.task_ref === 'string') this.up('attempts', { task_ref: d.task_ref, attempt, session_id: e.session, base: commit });
        if (commit) this.up('commits', { sha: commit, session_id: e.session, created: e.ts });
        break;
      }
      case 'claim.sent_back':
        this.set('claims', { round: int(d.round), ...this.claimState(moved, d) }, { id: bare(d.claim) });
        break;
      case 'claim.stalled':
        this.set('claims', { stalled_rule: str(d.rule), ...this.claimState(moved, d) }, { id: bare(d.claim) });
        break;
      case 'verdict.made': {
        const claim = bare(d.claim);
        this.up('verdicts', { id: e.id, handle: str(d.verdict), claim_id: claim, outcome: str(d.outcome), reasons: json(d.reasons), requirements: json(d.requirements), smallest: str(d.smallest), points_to: str(d.points_to), commit_sha: str(d.commit), key: json(d.key), created: e.ts });
        // An upsert: a verdict commits FULL at once and can land before the queued claim it judges. A verdict its
        // claim's table refused judges nothing there.
        if (moved(`claim:${claim}`)) this.up('claims', { id: claim, verdict_id: e.id, ...this.claimState(moved, d) });
        break;
      }
      case 'verdict.stale':
        this.stmt('UPDATE verdicts SET stale = 1, because = ? WHERE handle = ? OR id = ?').run(str(d.because), str(d.verdict), bare(d.verdict));
        break;
      case 'ask.created':
        this.up('asks', { id: e.id, kind: str(d.kind), key: str(d.key), question: str(d.question), options: json(d.options), recommended: str(d.recommended), default_option: json(d.default), provisional: int(d.provisional), session_id: e.session, owner: str(d.owner), fallback: json(d.fallback), deadline: int(d.deadline), pinned_to: json(d.pinned_to), created: e.ts });
        break;
      case 'ask.answered':
      case 'ask.defaulted': {
        // Only the core appends these: the answer and its decision come from them alone.
        const status = e.kind.slice(4);
        const ask = bare(e.subject);
        this.up('asks', { id: ask, status, outcome: status, answered: e.ts, answer: json(d.answer), decision: str(d.decision) });
        // The plan digest your yes bound, for the plan this ask showed.
        if (e.kind === 'ask.answered' && typeof d.plan_hash === 'string') this.up('plans', { ask, answered_hash: d.plan_hash });
        break;
      }
      case 'approval.withdrawn':
        // Your Undo inside the hold, or the hub starting again during it (#1101): an answered ask whose held steps never
        // started is open again, unanswered, its deadline as it was.
        if (e.writer !== 'core') break;
        this.stmt("UPDATE asks SET status = 'open', outcome = 'unanswered', answered = NULL, answer = NULL, decision = NULL WHERE id = ? AND status = 'answered'").run(bare(e.subject));
        this.stmt('UPDATE plans SET answered_hash = NULL WHERE ask = ?').run(bare(e.subject));
        break;
      case 'default.undone':
        // Your undo, on the trusted path: a defaulted ask is open again, unanswered, until its new deadline.
        if (e.writer !== 'core') break;
        this.stmt("UPDATE asks SET status = 'open', outcome = 'unanswered', answered = NULL, answer = NULL, decision = NULL, deadline = ? WHERE id = ? AND status = 'defaulted'").run(int(d.deadline), bare(e.subject));
        break;
      case 'deadline.moved':
        // The core moves an open ask's deadline later by time it couldn't be seen (#908). Its minimum notice once it
        // shows holds its default back but is no deadline move, so the column keeps the deadline.
        if (e.writer !== 'core' || d.because === 'notice') break;
        this.stmt("UPDATE asks SET deadline = ? WHERE id = ? AND status IN ('open', 'later')").run(int(d.deadline), bare(e.subject));
        break;
      case 'ask.escalated':
      case 'ask.cancelled':
      case 'ask.moot':
      case 'ask.unanswerable':
      case 'ask.superseded': {
        // An ask closed without an answer is never asked again; one already decided keeps its answer. No
        // agent closes an ask: a hook's or an MCP server's close leaves it as it was.
        if (isAgent(e.writer)) break;
        const status = e.kind.slice(4);
        this.stmt("UPDATE asks SET status = ?, outcome = ? WHERE id = ? AND status NOT IN ('answered', 'defaulted', 'decided')").run(status, status, bare(e.subject));
        break;
      }
      case 'ask.later':
        // Only an ask still waiting can wait longer, never to its deadline. The core records it, once your Later
        // on the trusted path passes its checks, under the identity the ask was raised for; an app's or the CLI's
        // own event changes nothing.
        if (e.writer !== 'core') break;
        // For the exception, never past the earliest deadline among the open asks it holds: those raised after it in
        // the log, in its thread under its identity, as the core counts them; not one from the same instant before it.
        this.stmt(`UPDATE asks SET status = 'later', later_until = ? WHERE id = ? AND status IN ('open', 'later') AND deadline > ?
          AND EXISTS (SELECT 1 FROM events WHERE events.id = asks.id AND actor = ? AND scope = ?)
          AND NOT EXISTS (SELECT 1 FROM asks held JOIN events he ON he.id = held.id JOIN events ee ON ee.id = asks.id
            WHERE asks.kind = 'exception' AND held.kind != 'exception' AND held.status IN ('open', 'later')
              AND he.log_pos > ee.log_pos AND he.actor = ee.actor AND he.scope = ee.scope
              AND COALESCE((SELECT thread_id FROM sessions WHERE id = held.session_id), held.session_id)
                = COALESCE((SELECT thread_id FROM sessions WHERE id = asks.session_id), asks.session_id)
              AND held.deadline <= ?)`).run(int(d.until), bare(e.subject), int(d.until), e.actor, e.scope, int(d.until));
        break;
      case 'ask.batched':
        // Shown again: an ask hidden by Later is back to open.
        // Only the core shows an ask, under the identity it was raised for.
        if (e.writer !== 'core' || !Array.isArray(d.asks)) break;
        for (const a of d.asks) if (isObj(a) && moved(`ask:${bare(a.ask)}`)) this.stmt("UPDATE asks SET batch_id = ?, status = CASE status WHEN 'later' THEN 'open' ELSE status END WHERE id = ? AND EXISTS (SELECT 1 FROM events WHERE events.id = asks.id AND actor = ? AND scope = ?)").run(str(d.batch), bare(a.ask), e.actor, e.scope);
        break;
      case 'decision.created':
        this.up('decisions', { id: e.id, key: str(d.key), scope: json(d.scope), answer: json(d.answer), by: e.actor, ask_id: bare(d.ask), state: 'active', created: e.ts });
        break;
      case 'decision.applied':
        if (moved(`ask:${bare(d.ask)}`)) this.up('asks', { id: bare(d.ask), status: 'decided', outcome: 'decided_for_you', answered: e.ts });
        this.stmt('UPDATE decisions SET applied = applied + 1 WHERE id = ?').run(bare(d.decision));
        break;
      case 'decision.revoked':
        // Revoked on the trusted path: it covers nothing from here on, and a resolver that names it is refused.
        this.stmt("UPDATE decisions SET state = 'revoked' WHERE id = ?").run(bare(d.decision));
        break;
      case 'decision.overruled':
        // Overruled on the trusted path: it answers nothing from then on. Overruled at one scope (@2), it keeps
        // answering everywhere else, so its state stands.
        if (typeof d.at === 'string') break;
        this.stmt("UPDATE decisions SET state = 'revoked', overruled_by = ? WHERE id = ?").run(e.id, bare(d.decision));
        break;
      case 'decision.judged':
        // A standing rule judged by what later broke (#23): active, frozen or revoked, and revoked is final.
        this.stmt("UPDATE decisions SET state = ? WHERE id = ? AND state != 'revoked'").run(str(d.state), bare(d.decision));
        break;
      case 'definition.drafted':
        this.add('definitions', this.definition(d, 'drafted', null));
        break;
      case 'definition.locked': {
        // One per ask, shared by every attempt: the first lock stands, and a draft is what it locks.
        const row = this.stmt('SELECT state FROM definitions WHERE task_ref = ?').get(str(d.task_ref)) as { state: string } | undefined;
        if (!row || row.state === 'drafted') this.up('definitions', this.definition(d, 'locked', e.ts));
        break;
      }
      case 'definition.revised':
        this.up('definitions', { ...this.definition(d, 'revised', e.ts), dispute_ask: str(d.dispute_ask) });
        break;
      case 'definition.stood_in': {
        // A stand-in a requirement's check was proven on (#874): kept on the requirement as its `stand_in`.
        const row = this.stmt('SELECT requirements FROM definitions WHERE task_ref = ?').get(str(d.task_ref)) as { requirements: string } | undefined;
        if (!row) break;
        const found = new Map((d.requirements as Obj[]).map((r) => [r.id, r.stand_in]));
        const requirements = (JSON.parse(row.requirements) as Obj[]).map((r) => (found.has(r.id) ? { ...r, stand_in: found.get(r.id) } : r));
        this.stmt('UPDATE definitions SET requirements = ? WHERE task_ref = ?').run(JSON.stringify(requirements), str(d.task_ref));
        break;
      }
      case 'run.started':
      {
        // A run's claim, check and commit are the core's start, whenever it lands; until then the first start's.
        // run.started@2 also says where it ran and what it needed (#29).
        const start = { id: bare(d.run), check_id: str(d.check), claim_id: bare(d.claim), commit_sha: str(d.commit), started: e.ts, ...(d.host !== undefined ? { host: str(d.host), needs: json(d.needs) } : {}) };
        if (e.writer === 'core') this.up('runs', start);
        else this.once('runs', start, 'started');
        if (moved(`claim:${bare(d.claim)}`)) this.up('claims', { id: bare(d.claim), ...this.claimState(moved, d) });
      }
        this.up('checks', { id: str(d.check), name: str(d.check) });
        break;
      case 'run.finished':
        // A run finishes once: a later finish of the same run changes nothing.
      {
        // The core's finish is the run's result, whenever it lands; until then the first finish's.
        const finish = { id: bare(d.run), check_id: str(d.check), ended: e.ts, outcome: str(d.outcome), tests_run: int(d.tests_run), passed: int(d.passed), evidence: json(d.evidence), assertion: str(d.assertion), expected: str(d.expected), actual: str(d.actual), step: str(d.step), points_to: str(d.points_to) };
        if (e.writer === 'core') this.up('runs', finish);
        else this.once('runs', finish, 'ended', ['check_id']);
      }
        this.up('checks', { id: str(d.check), name: str(d.check) });
        break;
      case 'task.created':
        this.up('tasks', { task_ref: str(d.task_ref), thread: str(d.thread), owner: str(d.owner), title: str(d.title), created: e.ts });
        // A task's state moves only through its table: a second task.created never reopens it.
        this.fill('tasks', { task_ref: str(d.task_ref), state: 'queued' });
        break;
      case 'task.closed':
        this.set('tasks', { state: 'closed', closed: e.ts, by_verdict: str(d.by_verdict) }, { task_ref: e.subject });
        break;
      case 'task.withdrawn':
        // Its table lets only your trusted path withdraw a task (#341).
        this.set('tasks', { state: 'withdrawn', closed: e.ts }, { task_ref: e.subject });
        break;
      case 'pr.merged':
        this.up('commits', { sha: str(d.merge_sha), session_id: e.session, created: e.ts });
        break;
      case 'open_item.opened':
        this.up('open_items', { task_ref: str(d.task_ref), text: str(d.text), opened: e.ts, closed: null });
        break;
      case 'open_item.closed':
        this.set('open_items', { closed: e.ts }, { task_ref: str(d.task_ref), text: str(d.text) });
        break;
      case 'row.set':
        if (d.listed === true) {
          const { listed: _, order, ...row } = d;
          this.up('rows', { id: str(d.id), ord: str(order), row: JSON.stringify(row), log_pos: e.log_pos });
        } else this.stmt('DELETE FROM rows WHERE id = ?').run(str(d.id));
        break;
      case 'notice.subscribed':
        this.up('notices', { kind: str(d.notice_kind), key: str(d.key), id: e.id, subscribed_by: str(d.by), created: e.ts });
        break;
      case 'notice.sent':
        this.set('notices', { sent: e.ts, cites: json(d.cites) }, { id: bare(d.notice) });
        break;
      case 'reading.recorded':
        this.up('readings', { reading: str(d.reading), value: json(d.value), unit: str(d.unit), as_of: int(d.as_of), source: str(d.source), n: int(d.n), outside: int(d.outside) });
        break;
      case 'reading.rollup':
        this.up('rollups', { source: str(d.source), span: str(d.span), start: int(d.start), evidence: str(d.file) });
        break;
      // The OTLP receiver's events (#42): each adds to the reading its data names, already folded by the
      // agent's facts, and a request's reported cost adds to its session's. A session no cost reached has no
      // session_costs row, which reads as not captured, never $0.
      case 'tool.span':
        this.accrue(str(d.reading), typeof d.blocked_ms === 'number' ? d.blocked_ms : 0, 'ms', e);
        break;
      case 'request.cost': {
        const usd = isObj(d.cost) && typeof d.cost.usd === 'number' ? d.cost.usd : null;
        if (usd === null) break;
        this.accrue(str(d.reading), usd, 'usd', e);
        if (e.session) this.stmt('INSERT INTO session_costs (session_id, usd, n) VALUES (?, ?, 1) ON CONFLICT (session_id) DO UPDATE SET usd = usd + excluded.usd, n = n + 1').run(e.session, usd);
        break;
      }
      case 'layer.rows':
        this.up('layer_rows', { layer: str(d.layer), project: str(d.project), parent: str(d.parent) ?? '', level: int(d.level), evidence: str(d.file), log_pos: e.log_pos });
        break;
      case 'plan.proposed':
        // Once your yes bound a plan, a later proposal for its ask fills only what is still empty: it never
        // replaces the steps the answer saw.
        this.stmt('INSERT INTO plans (ask, steps, hash, diff) VALUES (?, ?, ?, ?) ON CONFLICT (ask) DO UPDATE SET '
          + ['steps', 'hash', 'diff'].map((c) => `${c} = CASE WHEN plans.answered_hash IS NULL THEN excluded.${c} ELSE COALESCE(plans.${c}, excluded.${c}) END`).join(', '))
          .run(bare(d.ask), json(d.steps), str(d.hash), str(d.diff));
        break;
      case 'delivery.outcome':
        this.up('deliveries', { delivery: bare(d.delivery), via: str(d.via), outcome: str(d.outcome) });
        break;
      case 'merge.dry_run':
        this.up('dry_merges', { a: str(d.a), b: str(d.b), conflicts: json(d.conflicts), as_of: e.ts });
        break;
      case 'evidence.put':
        // An agent's put is a citation: the evidence rows come from the store's own events alone, so a put
        // never lists a file the store doesn't hold.
        break;
      case 'evidence.stored':
        this.up('evidence', { hash: str(d.sha256), kind: str(d.kind), type: str(d.type), size: int(d.size), origin: str(d.origin), redaction: str(d.redaction), license: str(d.license), step_times: json(d.step_times), derived_from: json(d.derived_from) });
        break;
      case 'evidence.removed':
        this.stmt('DELETE FROM evidence WHERE hash = ?').run(str(d.sha256));
        break;
      case 'doc.patched':
        this.up('documents', { doc: str(d.doc), rev: int(d.rev), writer: str(d.writer) });
        break;
      case 'note.opened':
        this.up('notes', { note: bare(d.note), doc: str(d.doc), item: str(d.item), rev: int(d.rev), region: json(d.region), text: str(d.text), state: 'open', opened: e.ts });
        break;
      case 'note.closed':
        this.set('notes', { state: 'closed', closed: e.ts, by: str(d.by), rev: int(d.rev) }, { note: bare(d.note) });
        break;
      case 'suggestion.filed':
        this.up('suggestions', { suggestion: bare(d.suggestion), doc: str(d.doc), item: str(d.item), writer: str(d.writer), base: int(d.base), filed: e.ts });
        break;
      case 'suggestion.settled':
        this.set('suggestions', { outcome: str(d.outcome), rev: int(d.rev) }, { suggestion: bare(d.suggestion) });
        break;
      case 'lease.acquired':
      case 'lease.released':
      case 'lease.stale':
      case 'lease.denied': {
        const r = isObj(d.resource) ? d.resource : {};
        const state = { 'lease.acquired': 'held', 'lease.released': 'released', 'lease.stale': 'stale', 'lease.denied': 'denied' }[e.kind];
        const row = { kind: str(r.kind), key: str(r.key), host: str(r.host), mode: str(d.mode), holder: str(d.holder), expires: int(d.expires), state };
        const read = (sql: string, ...params: unknown[]) => this.stmt(sql).get(...params) as Row | undefined;
        if (e.kind === 'lease.denied') {
          // A denial is not a lease: it takes a row only while no one holds the key.
          if (!read("SELECT 1 AS held FROM leases WHERE host IS ? AND kind IS ? AND key IS ? AND state IN ('held', 'stale')", row.host, row.kind, row.key)) this.up('leases', { id: `lease:${e.id}`, ...row });
          break;
        }
        // A release or a stale mark is about its own holder's lease: a late one leaves a newer holder's alone.
        const fresh = isNewLease(e.subject, e.id, read);
        const own = fresh ? undefined : liveLeaseOfHolder(d, e.subject, e.id, read) ?? (e.kind === 'lease.acquired' ? undefined
          : read('SELECT id FROM leases WHERE host IS ? AND kind IS ? AND key IS ? AND holder IS ? ORDER BY rowid DESC LIMIT 1', row.host, row.kind, row.key, row.holder));
        this.up('leases', { id: own ? String(own.id) : fresh ? e.subject! : `lease:${e.id}`, ...row });
        break;
      }
      case 'learn.proposed':
      case 'learn.applied':
      case 'learn.widened':
      case 'learn.rolled_back': {
        // A change is judged at its place in the log, from the record alone; what the core read in the evidence
        // store at append comes as learn_check.made, in the same commit.
        const judged = CHECKED.has(e.kind) ? judge(this.db, d as unknown as LearnedChange, e.writer, e.kind) : undefined;
        const state = e.kind === 'learn.proposed' ? 'proposed' : e.kind === 'learn.rolled_back' ? null : judged?.outcome ?? 'applied';
        const handle = `doc:${e.id}`;
        this.up('learned_layer', { id: e.id, kind: e.kind, layer: str(d.layer), target: str(d.target), scope: str(d.scope), created: e.ts, state, reason: judged?.reason ?? null, handle, diff: str(d.diff), evidence: json(d.evidence), supersedes: str(d.supersedes), applied_by: str(d.applied_by), log_pos: e.log_pos });
        if (e.kind !== 'learn.rolled_back' && Array.isArray(d.evidence)) {
          for (const q of d.evidence) if (isObj(q) && typeof q.at === 'string' && q.at.startsWith('doc:')) this.up('learned_cites', { handle: q.at, id: e.id });
        }
        // A rollback is a compensating event: it takes the change it names out of force and flags every later
        // change that supersedes or cites it. Only you, through the app or the CLI, or the core roll back, and
        // the base only you: the core's attempt on a rule you typed is refused and recorded, as its base changes are.
        const undone = str(d.supersedes);
        if (e.kind !== 'learn.rolled_back' || !undone) break;
        if (!ROLLERS.has(e.writer)) {
          this.stmt("UPDATE learned_layer SET state = 'refused', reason = ? WHERE id = ?").run(`a rollback takes a change out of force only from the app, the CLI or the core, not ${e.writer}`, e.id);
          break;
        }
        // What the core read of the replays a rollback cites lands just before it, in its commit: a refusal there
        // leaves the change in force.
        const read = this.stmt("SELECT data FROM events WHERE kind = 'learn_check.made' AND json_extract(data, '$.change') = ? AND log_pos < ? ORDER BY log_pos DESC LIMIT 1").get(handle, e.log_pos) as { data: string } | undefined;
        if (read) {
          this.stmt("UPDATE learned_layer SET state = 'refused', reason = ? WHERE id = ?").run(str((JSON.parse(read.data) as Obj).reason), e.id);
          break;
        }
        if (!YOURS.has(e.writer)) {
          const named = this.stmt("SELECT layer, target FROM learned_layer WHERE handle = ? AND kind IN ('learn.applied', 'learn.widened')").get(undone) as { layer: string | null; target: string | null } | undefined;
          if (named?.layer === 'base') {
            this.stmt("UPDATE learned_layer SET state = 'refused', reason = ? WHERE id = ?").run(`${named.target ?? undone} is in the base, which only you change: the app or the CLI speaks for you, not ${e.writer}`, e.id);
            break;
          }
        }
        this.stmt("UPDATE learned_layer SET state = 'rolled_back' WHERE handle = ? AND state = 'applied' AND kind IN ('learn.applied', 'learn.widened')").run(undone);
        this.stmt("UPDATE learned_layer SET flagged = COALESCE(flagged || ' ', '') || ? WHERE kind <> 'learn.rolled_back' AND log_pos > (SELECT log_pos FROM learned_layer WHERE handle = ?)"
          + ' AND id IN (SELECT id FROM learned_layer WHERE supersedes = ? UNION SELECT id FROM learned_cites WHERE handle = ?)').run(undone, undone, undone, undone);
        break;
      }
      case 'learn_check.made':
        // What the core read refuses a change the record alone would apply or hold, in the change's own commit.
        this.stmt("UPDATE learned_layer SET state = 'refused', reason = ? WHERE handle = ? AND state IN ('applied', 'held')").run(str(d.reason), str(d.change));
        break;
      default:
        break;
    }
    if (WIKI_KINDS.has(e.kind)) this.wikiClaims(d);
    return refused;
  }
  /** The state its table moved the event's claim to, as a column to write; none when it moved none. */
  private claimState(moved: (object: string) => string | undefined, d: Obj): Row {
    const to = moved(`claim:${bare(d.claim)}`);
    return to ? { state: to } : {};
  }

  /**
   * The wiki claims a learned change touches, read again from the learned layer: the claim it is about, the one it
   * supersedes or rolls back, and, for the core's refusal, the one it refused. Each claim's row is its newest
   * change in force, marked superseded while a change in force supersedes it; one with none in force is gone.
   */
  private wikiClaims(d: Obj): void {
    // A change named by handle touches its own claim and the one it supersedes, which a refusal or a rollback frees.
    const named = (handle: unknown, depth = 1): (string | null)[] => {
      if (typeof handle !== 'string') return [];
      const row = this.stmt('SELECT target, supersedes FROM learned_layer WHERE handle = ?').get(handle) as { target: string | null; supersedes: string | null } | undefined;
      return row ? [row.target, ...(depth ? named(row.supersedes, depth - 1) : [])] : [];
    };
    const touched = [str(d.target), ...named(d.supersedes), ...named(d.change)].filter((t): t is string => t?.startsWith('wiki:') === true);
    for (const target of new Set(touched)) {
      for (const table of ['wiki_claims', 'wiki_text']) this.stmt(`DELETE FROM ${table} WHERE handle = ?`).run(target);
      for (const table of ['wiki_sources', 'wiki_links']) this.stmt(`DELETE FROM ${table} WHERE claim = ?`).run(target);
      const row = this.stmt("SELECT handle, diff, scope, log_pos FROM learned_layer WHERE target = ? AND layer = 'learned' AND state = 'applied' AND kind IN ('learn.applied', 'learn.widened') ORDER BY log_pos DESC LIMIT 1")
        .get(target) as { handle: string; diff: string | null; scope: string | null; log_pos: number } | undefined;
      const line = row?.diff?.startsWith('+ ') ? parseClaimLine(row.diff.slice(2)) : undefined;
      if (!row || !line) continue;
      const superseded = this.stmt("SELECT 1 FROM learned_layer WHERE supersedes = ? AND state = 'applied'").get(row.handle) !== undefined;
      const page = target.slice('wiki:'.length, target.indexOf('#'));
      this.up('wiki_claims', {
        handle: target, page, claim: target.slice(target.indexOf('#') + 1), text: line.text, known: str(line.record.known), proof: int(line.record.proof),
        scope: row.scope, change: row.handle, state: superseded ? 'superseded' : 'in force', log_pos: row.log_pos,
      });
      this.stmt('INSERT INTO wiki_text (handle, page, text) VALUES (?, ?, ?)').run(target, page, line.text);
      const sources = Array.isArray(line.record.sources) ? line.record.sources.filter(isObj) : [];
      sources.forEach((s, n) => this.up('wiki_sources', { claim: target, n, at: str(s.at), repo: str(s.repo), path: str(s.path), commit_sha: str(s.commit), quote: str(s.quote), role: str(s.role), hash: str(s.hash) }));
      for (const url of new Set(line.text.match(/https?:\/\/[^\s"'`<>]+/g) ?? [])) this.up('wiki_links', { claim: target, url });
    }
  }

  private definition(d: Obj, state: string, lockedAt: number | null): Row {
    return { task_ref: str(d.task_ref), id: bare(d.definition), issue_rev: str(d.issue_rev), base_commit: str(d.base_commit), requirements: json(d.requirements), deliverables: json(d.deliverables), budget: json(d.budget), hash: str(d.hash), state, locked_at: lockedAt };
  }

  // ---- Turns (design: Hooks are evidence, not a state machine: Order).

  private turnsOf(session: string): Turn[] {
    let turns = this.turns.get(session);
    if (!turns) {
      const rows = this.stmt('SELECT idx, number, start_seq, start_id, stop_seq, stopped, last_seq, last_id FROM turns WHERE session_id = ? ORDER BY idx').safeIntegers(true).all(session) as
        { idx: bigint; number: bigint | null; start_seq: bigint | null; start_id: string; stop_seq: bigint | null; stopped: bigint; last_seq: bigint | null; last_id: string }[];
      turns = rows.map((r) => ({ idx: Number(r.idx), number: r.number === null ? null : Number(r.number), startSeq: r.start_seq, startId: r.start_id, stopSeq: r.stop_seq, stopped: r.stopped !== 0n, lastSeq: r.last_seq, lastId: r.last_id }));
      // A cache of the turns table, which each change is saved to at once: the oldest read leaves when it's full.
      if (this.turns.size >= TURNS_CACHED) this.turns.delete(this.turns.keys().next().value!);
      this.turns.set(session, turns);
    }
    return turns;
  }
  private saveTurn(session: string, t: Turn): void {
    this.up('turns', { session_id: session, idx: t.idx, number: t.number, start_seq: t.startSeq, start_id: t.startId, stop_seq: t.stopSeq, stopped: t.stopped ? 1 : 0, last_seq: t.lastSeq, last_id: t.lastId });
  }

  private turn(e: Projected, d: Obj): void {
    const session = e.session!;
    const turns = this.turnsOf(session);
    const open = turns.length && !turns[turns.length - 1]!.stopped ? turns[turns.length - 1]! : undefined;
    let turn: Turn | undefined;
    if (e.kind === 'user.ask' || e.kind === 'agent.stop') {
      // Only a prompt or a stop reads the latest stop so far, so only they scan the turns for it.
      const lastStop = turns.reduce<bigint | null>((max, t) => (t.stopSeq !== null && (max === null || t.stopSeq > max) ? t.stopSeq : max), null);
      if (open) turn = open;
      else {
        turn = { idx: turns.length, number: null, startSeq: e.seq, startId: e.id, stopSeq: null, stopped: false, lastSeq: null, lastId: '' };
        turns.push(turn);
      }
      if (e.kind === 'agent.stop') {
        turn.stopped = true;
        turn.stopSeq = e.seq;
        turn.number = int(d.turn);
      }
      if (e.seq !== null && lastStop !== null && e.seq < lastStop) this.add('session_readings', { session_id: session, reading: 'clock went back', since: e.log_pos });
    } else if (TOOL.has(e.kind) && e.seq !== null) {
      // The turn its call began in: the open turn when its stamp is in it, else the stopped turn whose
      // span holds the stamp, newest first; a late PostToolUse joins its stopped turn and reopens nothing.
      if (open && open.startSeq !== null && e.seq >= open.startSeq) turn = open;
      else {
        for (let i = turns.length - 1; i >= 0 && !turn; i--) {
          const t = turns[i]!;
          if (t.stopped && t.startSeq !== null && t.stopSeq !== null && e.seq >= t.startSeq && e.seq <= t.stopSeq) turn = t;
        }
        // A PostToolUse stamped after its turn's stop, with no turn open since: that turn's, still stopped.
        const newest = turns[turns.length - 1];
        turn ??= open ?? (newest?.stopped && newest.stopSeq !== null && e.seq > newest.stopSeq ? newest : undefined);
      }
    } else turn = open;
    if (!turn) return;
    // Its place: by stamp, ties by ID; a stamp before the turn's start reads as the greatest key of the
    // turn's events so far, so it sorts after every one that arrived before it, and after the one whose key
    // it took by log_pos.
    let effSeq = e.seq, effId = e.id;
    if (turn.lastId && (e.seq === null || (turn.startSeq !== null && e.seq < turn.startSeq))) {
      effSeq = turn.lastSeq;
      effId = turn.lastId;
    }
    if (!turn.lastId || after(effSeq, effId, turn.lastSeq, turn.lastId)) {
      turn.lastSeq = effSeq;
      turn.lastId = effId;
    }
    this.up('turn_events', { event_id: e.id, session_id: session, turn_idx: turn.idx, eff_seq: effSeq, eff_id: effId, log_pos: e.log_pos });
    this.saveTurn(session, turn);
  }
}
