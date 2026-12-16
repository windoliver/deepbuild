// @deepbuild/record: the append-only SQLite event log and the projections built from it (#14).
//
// The `events` table is the source of truth. Every other table is a projection the record rebuilds by
// replaying it. An event's ID is its identity; its `seq` is its order within its session; its `log_pos`
// is its position in the log, assigned here at append inside the commit that writes it.
import { ulid } from '@deepbuild/record/ids';
import { closeSync, copyFileSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { clearTimeout, setTimeout } from 'node:timers';
import Database from 'better-sqlite3';
import { isRecord as isObj, canonicalize, listSchemas, registry, sha256Hex } from '@deepbuild/contracts';
import type { JsonValue, Registry, SchemaEntry } from '@deepbuild/contracts';
import { helperBuilt, scrubText, UNSCRUBBED } from '@deepbuild/evidence';
import type { EvidenceStore, Writer as EvidenceWriter } from '@deepbuild/evidence';
import { findMessages, foldText, holdsWords, indexTerms, queryWords, refreshIndex, spaceless, touched, type FoundMessage, type MessageSelection } from './archive.js';
import { CHECKED, copyLines, copyParts, loadLearned, parseClaimLine, PERSONAL_READER, readEvidence, replayCheck, resolveHandle, ROLLERS, placingTranscript, YOURS, sessionTranscript, startSlice, toRollBack, dependsOn, type ClaimLine, type Entry as Resolved, type LearnedChange, type LearnedLoad, type Message, Placing, type SliceEntry, type TranscriptReader, Transcripts, type Turn } from './learned.js';
import { compareReplay, planHash } from './replay.js';
import { movable, type Refusal } from './lifecycle.js';
import { PROJECTIONS, Projector, tableDef, type Projected } from './projections.js';
import type { Statement } from 'better-sqlite3';
import { fileStorage, isBackend, openReadOnly, testStorage, type Backend, type Db, type Durability, type Storage, type TestStorage } from './storage.js';
import { metaOf, RecordError } from './meta.js';

export { compareReplay, foldText, holdsWords, indexTerms, parseClaimLine, PERSONAL_READER, planHash, PROJECTIONS, queryWords, spaceless, testStorage, ulid };
export { CHECKED_QUOTE, quoteInTranscript } from './learned.js';
export type { FoundMessage };
export { openTrust, type ProjectTrust } from './trust.js';
export { recordSize } from './storage.js';
export { boundFor, isAgent, letters, TRUSTED } from './rules.js';
export { switchOffIn } from './switches-off.js';
export { RecordError, writerGeneration } from './meta.js';
export type { Comparison, ReplayPlan, ReplayResult, ReplayRun } from './replay.js';
export type { Backend, ClaimLine, Message, SliceEntry, TestStorage, TranscriptReader, Turn };

/** What the hub's socket proved about a writer's connection (#16 proves it; the record only reads it). */
export interface Connection {
  writer: string;
  actor: string;
  scope: string;
  session?: string;
  project?: string;
  agent?: string;
  /** The host whose forwarded socket the connection came over (#999); none for this machine. */
  host?: string;
  run?: { env?: Readonly<Record<string, string>>; held?: readonly string[] };
  /** False when the event claims a session the hub couldn't check it against; the event keeps that mark. */
  verified?: boolean;
}
/** The payload: an event without what the connection supplies. */
export interface EventInput {
  v: number;
  id: string;
  kind: string;
  subject?: string;
  ts: number;
  seq?: string;
  data: JsonValue;
  evidence?: readonly string[];
}
/** An event read back from the log. */
export interface Event {
  v: number;
  id: string;
  kind: string;
  subject?: string;
  writer: string;
  actor: string;
  scope: string;
  ts: number;
  seq?: bigint;
  log_pos: number;
  data: JsonValue;
  evidence: string[];
  session?: string;
  project?: string;
  agent?: string;
  host?: string;
  /** Set when the hub recorded the event as unverified: it claims a session it couldn't be checked against. */
  unverified?: true;
}
export interface Appended { log_pos: number; existing: boolean }
/**
 * A write's receipt (#1577): the device and request ID that sent it, its method and the digest of its params. It
 * commits in one transaction with the write's event, and the write's outcome joins it once the write is done.
 */
export interface Receipt { device: string; request: string; method: string; params: string }
/** A forward-only migration of one kind's data from one schema version to the next. */
export interface Migration { kind: string; from: number; to: number; up(data: JsonValue): JsonValue }

export interface RecordOptions {
  path: string;
  now: () => number;
  storage?: Storage;
  evidence?: EvidenceStore;
  readers?: readonly TranscriptReader[];
  contentFree?: boolean;
  /** Commit each stream event in its own commit, in its append call, so the durable write points depend only on the events (#16). */
  commitEach?: boolean;
  batched?: { busy(): boolean };
  schemas?: readonly SchemaEntry[];
  migrations?: readonly Migration[];
  /** A planted wrong program; only tests set it. #1014's: the turn walk takes a subagent's stop as a turn end. */
  plant?: 'turn-closes-at-child-stop';
  /**
   * Told how far the open's rebuild is, when a projection's columns differ (#3544): before each page of the replay and
   * once the last is applied, the events replayed so far and the events in the log; once it has committed, nothing.
   */
  replaying?: (at?: Replaying) => void;
}
/** A replay of the log under way: the events replayed so far, and the events in the log. */
export interface Replaying { replayed: number; events: number }
export interface Row { [column: string]: unknown }
export interface Table { name: string; primaryKey: string[]; rows: Row[] }
interface TurnView { turn: number | null; stopped: boolean; events: string[] }
export interface SessionView { id: string; status: string; readings: string[]; turns: TurnView[] }

export interface RecordStore {
  /** `receipt`: the write this event carries out, its receipt committed with the event, once (#1577). */
  append(connection: Connection, event: EventInput, receipt?: Receipt): Promise<Appended>;
  /** A write's outcome on its receipt, the receipt kept alone when no event carried it (#1577). */
  keepReceipt(receipt: Receipt, outcome: JsonValue): Promise<void>;
  /**
   * Events after a log position, in log order; `kinds`: only those kinds, the rest never decoded. Each kind is sought
   * through the kind index, which suits a few rare kinds; `most` says the kinds are most of the log, so it is walked in
   * order and each event's kind tested, where seeking them would sort every later event of theirs for each page (#2646).
   */
  read(query: { after: number; limit?: number; kinds?: readonly string[]; most?: boolean; only?: { through: number; of: readonly { kinds: readonly string[]; sessions: readonly string[] }[] } }): Promise<Event[]>;
  table(name: string): Promise<Table>;
  session(id: string): Promise<SessionView | undefined>;
  rebuild(): Promise<void>;
  /** Waits for every queued append, then commits synchronous=FULL: everything appended so far is durable. */
  sync(): Promise<void>;
  /**
   * Settles at once while a FULL commit syncs evidence the store holds, or else once one starts: a commit of no session
   * in line then may wait for that sync (#2539).
   */
  untilSync?(): Promise<void>;
  /** One read-only SELECT; each `?` in it takes the next of `params`, bound, never written into the text. */
  raw(sql: string, params?: readonly (string | number | bigint | null)[]): Promise<unknown[]>;
  /**
   * raw's SELECT, a row at a time as the caller takes each, so no row it has passed is held (#2652). Nothing else reads
   * or writes the record until the last is taken or the caller's loop ends.
   */
  rows(sql: string, params?: readonly (string | number | bigint | null)[]): Iterable<unknown>;
  /** What a session reads at its start, and, for the rules you typed, at its next prompt (#62). */
  startSlice(session: string): Promise<SliceEntry[]>;
  /**
   * What a session loads of the learned step specs, playbooks and compositions, checked against the guard rules
   * in force now: one a rule denies a command of is held, its reason naming the rule (#723).
   */
  loadLearned(session: string): Promise<LearnedLoad>;
  /**
   * Rolls back one learned change, by its event's ID, or every learned change in force since a time: one
   * learn.rolled_back each, newest first, through the connection; nothing is deleted. Resolves with the
   * compensated changes' IDs, in that order.
   */
  rollBack(connection: Connection, what: { change: string } | { since: number }): Promise<string[]>;
  /**
   * What a record handle names now (#355): a transcript message's text, with its role, the tool whose result it
   * holds and whether it is outside content; a decision's answer; an evidence file's text. Undefined for nothing.
   */
  resolve(handle: string): Promise<Resolved | undefined>;
  /** A session's archived transcript, through its newest transcript.archived link; undefined for a session none links (#1098). */
  transcript(session: string): Promise<Message[] | undefined>;
  /** Brings the archive's text index up to each session's newest transcript copy, from the evidence (#1515). */
  indexTranscripts(): Promise<void>;
  /** Archived messages whose text, folded as `foldText` folds it, holds every term (each a list of forms, any one will do), through the index (#1515). */
  findMessages(terms: readonly (readonly string[])[], sessions?: readonly string[], selection?: MessageSelection): Promise<FoundMessage[]>;
  /** The sessions whose recorded reads and edits touched a file (#1515): a relative path inside each session's worktree or under `cwd`. */
  touched(file: string, cwd?: string): Promise<{ session: string; path: string }[]>;
  /**
   * Keeps a file in the evidence store as the core, recorded as evidence.stored under the connection's project, so
   * a learned change can cite it by its `ev:` handle and reach the repo the file is from (#355).
   */
  keep(connection: Connection, file: { bytes: Uint8Array; kind: string; source: string }): Promise<string>;
  /**
   * A copy of the record written to `path` through SQLite's online backup on this, the writer's, connection (#572):
   * it holds every event committed before it began, while appends go on, and never a commit half landed.
   */
  backup(path: string): Promise<void>;
  storage(): Promise<{ ledger_bytes: number; dead_bytes: number; wal_bytes: number }>;
  compact(): ReturnType<RecordStore['storage']>;
  close(): Promise<void>;
}

/**
 * The events of `kinds` after `cursor`, in log order, and the cursor to read from next: the log's head read before
 * the first page, so the other kinds are scanned once and never decoded, and what lands after the head is read next
 * time. Every fold that follows the log with a cursor reads it this way.
 */
export async function readSince(record: RecordStore, cursor: number, kinds: readonly string[], each: (event: Event) => void, of?: readonly { kinds: readonly string[]; sessions: readonly string[] }[]): Promise<number> {
  const [row] = (await record.raw('SELECT max(log_pos) AS head FROM events')) as { head: number | bigint | null }[];
  const head = Number(row?.head ?? 0);
  for (;;) {
    const page = await record.read({ after: cursor, limit: 1000, kinds, ...(of ? { only: { through: head, of } } : {}) });
    for (const e of page) each(e);
    if (page.length) cursor = page[page.length - 1]!.log_pos;
    if (page.length < 1000) return Math.max(cursor, head);
  }
}

/** The core's connection, appending for the person (and session) behind `connection`. */
export const asCore = (connection: Connection): Connection => ({ writer: 'core', actor: connection.actor, scope: connection.scope, ...(connection.session ? { session: connection.session } : {}) });
/** The record's JSON for one event: seq as its decimal string. */
export const toJson = (event: Event): string => JSON.stringify(event, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));

/** A field longer than this is scrubbed whole, then cut; the whole scrubbed text is evidence by hash. */
const CUT = 8192;
/** Log positions are handed out from a block recorded durably before any of it is used. */
const BLOCK = 1024;
const SCHEMA_VERSION = 1;
/** Events a replay reads at a time. */
const REPLAY_PAGE = 5000;
const BATCH_MS = 2;
const BATCH_EVENTS = 256;
const BATCH_HELD_MS = 250;
/** The kinds that record a decision: only the core appends them, and each commits FULL, in its own commit. */
const CORE_ONLY = new Set(['verdict.made', 'verdict.stale', 'workspace.created', 'workspace.moved', 'state.read', 'work.read', 'work.delivery', 'definition.locked', 'definition.revised', 'definition.stood_in', 'definition.checked', 'variant.spent', 'decision.created', 'decision.applied', 'decision.revoked', 'decision.overruled', 'ask.answered', 'ask.defaulted', 'default.undone', 'deadline.moved',
  'approval.held', 'approval.started', 'approval.withdrawn', 'spend.approved', 'spend.reserved', 'spend.charged', 'spend.asked', 'card_rule.set', 'claim.progress', 'quote.checked']);
/**
 * The evidence an event's data names by hash beside its own list (#1410): a verdict's run output, an answer's image or
 * the page it approved, a lock's approved bytes, a workspace's readings. Synced before a FULL commit as what its own
 * list names is, but not cited by it, so retention treats it as before. A hash the store doesn't hold has nothing to sync.
 */
function namedIn(value: unknown): string[] {
  if (typeof value === 'string') return SHA256.test(value) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(namedIn);
  return isObj(value) ? Object.values(value).flatMap(namedIn) : [];
}
const SHA256 = /^[0-9a-f]{64}$/;

/** The evidence store's own events: only the core, which runs the store, appends them; they stream. */
const STORE_ONLY = new Set(['evidence.stored', 'evidence.removed']);
const CORE_MOVES = new Set(['open_item.closed', 'lease.acquired', 'lease.released']);
/** The core's check of a learned change: only the core appends it, in the change's own batch. */
const LEARN_CHECK = 'learn_check.made';
/** A plug-in's own kind, ext.<plugin>.<name> (#363): an item of its store, held to store.item@1, written only by that plug-in. */
const PLUGIN_KIND = /^ext\.([a-z0-9_-]+)\.[a-z][a-z0-9_]*$/;
const STORE_ITEM = 'store.item@1';
/** The text field each kind keeps of a hook payload: scrubbed, then cut. */
const TEXT_FIELD: Readonly<Record<string, string>> = { 'tool.before': 'command', 'tool.after': 'command', 'permission.request': 'command', 'user.ask': 'text', 'task.completed': 'title' };
/** What content-free mode keeps of each text field: nothing its schema allows. */
const BLANK: Readonly<Record<string, string | null>> = { command: null, text: '', title: '-' };
/** The fields of a run's spec a run.started carries since v3 (#996): what it runs, its folder, environment and grant. */
const RUN_SPEC = ['argv', 'cwd', 'env', 'command', 'grant', 'stand_ins'];
/** An event's content-free fields only: its text field kept as content-free mode keeps it (#363, a record grant without text), and no run's spec. */
export function contentFree(event: Event): Event {
  const field = TEXT_FIELD[event.kind];
  if (event.kind === 'run.started' && isObj(event.data)) return { ...event, data: Object.fromEntries(Object.entries(event.data).filter(([k]) => !RUN_SPEC.includes(k))) };
  return field && isObj(event.data) ? { ...event, data: { ...event.data, [field]: BLANK[field] ?? null } } : event;
}

const DDL = `
CREATE TABLE IF NOT EXISTS events (
  id          TEXT PRIMARY KEY,
  log_pos     INTEGER NOT NULL UNIQUE,
  v           INTEGER NOT NULL,
  ts          INTEGER NOT NULL,
  project_id  TEXT,
  session_id  TEXT,
  seq         INTEGER,
  agent       TEXT,
  writer      TEXT NOT NULL,
  actor       TEXT NOT NULL,
  scope       TEXT NOT NULL,
  kind        TEXT NOT NULL,
  subject     TEXT,
  data        TEXT NOT NULL,
  evidence    TEXT,
  hash        TEXT NOT NULL,
  unverified  INTEGER NOT NULL DEFAULT 0,
  host        TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS events_session ON events (session_id, log_pos);
CREATE INDEX IF NOT EXISTS events_session_bounds ON events (session_id, log_pos) WHERE kind IN ('session.start', 'session.end');
CREATE INDEX IF NOT EXISTS events_kind ON events (kind, log_pos);
CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
CREATE INDEX IF NOT EXISTS events_session_gone ON events (session_id, log_pos) WHERE kind = 'session.gone';
CREATE INDEX IF NOT EXISTS events_run_key ON events (json_extract(data, '$.key.id')) WHERE kind = 'run.finished';
CREATE INDEX IF NOT EXISTS events_run_stem ON events (json_extract(data, '$.key.stem')) WHERE kind = 'run.finished';
CREATE INDEX IF NOT EXISTS events_delivery ON events (json_extract(data, '$.delivery'), log_pos) WHERE kind = 'delivery.outcome';
CREATE INDEX IF NOT EXISTS events_reading ON events (json_extract(data, '$.reading')) WHERE kind = 'reading.recorded';
CREATE INDEX IF NOT EXISTS events_archived_session ON events (json_extract(data, '$.session'), log_pos) WHERE kind = 'transcript.archived';
CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'events is append-only: no UPDATE'); END;
CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'events is append-only: no DELETE'); END;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS lost_sessions (session TEXT PRIMARY KEY) STRICT;
CREATE TABLE IF NOT EXISTS receipts (device TEXT NOT NULL, request TEXT NOT NULL, method TEXT NOT NULL, params TEXT NOT NULL, log_pos INTEGER, outcome TEXT, PRIMARY KEY (device, request)) STRICT;
`;

type Obj = { [key: string]: JsonValue };
/** Each event kind's schema versions in `entries`, added to `into`: a kind's list is replaced, never changed in place. */
function versionsOf(entries: readonly SchemaEntry[], into: Map<string, number[]>): Map<string, number[]> {
  for (const { schema } of entries) {
    const properties = isObj(schema.properties) ? schema.properties : {};
    const kind = isObj(properties.kind) ? properties.kind.const : undefined;
    const version = isObj(properties.v) ? properties.v.const : undefined;
    if (typeof kind === 'string' && typeof version === 'number') into.set(kind, [...(into.get(kind) ?? []), version].sort((a, b) => a - b));
  }
  return into;
}
/** Published versions generated from the schemas at build: one small read, with no work deferred to a hook. */
let published: ReadonlyMap<string, number[]> | undefined;
let fold: string | undefined;
/** A string cut to at most `max` UTF-16 units without splitting a surrogate pair. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let kept = text.slice(0, max);
  if (/[\uD800-\uDBFF]$/.test(kept)) kept = kept.slice(0, -1);
  return kept;
}

/** One event ready to commit: validated, scrubbed, with what the connection supplies. */
interface Prepared {
  input: EventInput;
  writer: string;
  actor: string;
  scope: string;
  session: string | null;
  project: string | null;
  agent: string | null;
  host: string | null;
  seq: bigint | null;
  data: JsonValue;
  evidence: string[];
  unverified: boolean;
  hash: string;
  /** The whole scrubbed text when the event keeps only its first part. */
  whole?: string;
  /** The write this event carries out: its receipt commits with it. */
  receipt?: Receipt;
}
interface Waiting { session: string | null; holds?: ReadonlySet<string | null>; resumes(): boolean; done: Promise<void>; land(): void }
interface Pending { prepared: Prepared; resolve(appended: Appended): void; reject(error: Error): void }
type Outcome = { ok: true; appended: Appended; prepared: Prepared; log_pos: number } | { ok: false; error: RecordError; prepared: Prepared };

/** How many of raw()'s statements stay compiled; SQL that names its values inline is many statements. */
const READS_KEPT = 256;

class SqliteRecord implements RecordStore {
  private readonly db: Db;
  /** Statements on `events` and `meta`, which no rebuild drops, compiled once: appends run them per event. */
  private readonly statements = new Map<string, Statement<unknown[]>>();
  /** raw()'s and rows()' read statements, the READS_KEPT most recently used, compiled once: SQLite recompiles one whose tables a rebuild replaced. */
  private readonly reads = new Map<string, Statement<unknown[]>>();
  private readonly backend: Backend;
  private readonly projector: Projector;
  private readonly registry: Registry;
  private readonly versions: Map<string, number[]>;
  private readonly migrations = new Map<string, Migration>();
  private readonly evidenceWriter: EvidenceWriter | undefined;
  private readonly queue: Pending[] = [];
  /** The FULL appends made in this turn of the event loop: they share one FULL commit at its end (#22). */
  private readonly fulls: Pending[] = [];
  private scheduled = false;
  private window: NodeJS.Timeout | undefined;
  private windowFrom = 0;
  private windowSize = 0;
  private flushing = 0;
  /**
   * The commits that may wait, each for an earlier one or for the evidence it names to sync (#1410), in arrival order:
   * its session (null for an event of none, and for a batch) and whether it resumes an ended session, read from the log
   * as it now stands. A session's commit waits for its session's earlier ones, and for an earlier batch holding its
   * events; one of no session, and a batch, waits for every earlier one.
   * So each session's events keep their arrival order, an event of no session lands after everything before it, and
   * another session's commit lands meanwhile, never waiting on that sync (#2539).
   */
  private readonly waiting: Waiting[] = [];
  /** The waiting commit now writing, whose own FULL write may move how far the log is durable. */
  private committing: Waiting | undefined;
  /** The one stop every close waits for, once a close began. */
  private closing: Promise<void> | undefined;
  private inFlight = 0;
  /** Sessions whose events this run failed to append: their next claims read INVALID, cause events lost. */
  private readonly lost = new Set<string>();
  /** The append still running for each event ID: the next one for that ID waits for it, so it finds it in the log. */
  private readonly byId = new Map<string, Promise<unknown>>();
  /** Set after a start with no clean stop: a session this record never kept may have lost its events. */
  private unclean = false;
  private next = 1;
  private blockEnd = 1;
  private readonly transcripts: Transcripts;
  private readonly placing: Placing;
  /** The rollback running now, which the next one waits for. */
  private rolling: Promise<unknown> = Promise.resolve();
  /** The archive index's refresh running now (#1515), which the next one waits for, and a close too. */
  private indexing: Promise<void> = Promise.resolve();
  /** The first projection an older version made with other columns, when one had: the open replays the log before any read. */
  readonly stale: string | undefined;
  readonly refold: boolean;

  constructor(private readonly options: RecordOptions, backend: Backend) {
    this.backend = backend;
    this.transcripts = new Transcripts(options.readers ?? []);
    this.placing = new Placing(options.readers ?? []);
    this.db = backend.open(options.path);
    // The version first, before any DDL: a record a newer version wrote is refused as it was found.
    const hasMeta = this.db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'meta'").get();
    const schema = hasMeta ? Number((this.db.prepare("SELECT value FROM meta WHERE key = 'schema'").get() as { value: string } | undefined)?.value ?? SCHEMA_VERSION) : SCHEMA_VERSION;
    if (schema > SCHEMA_VERSION) {
      backend.close(this.db);
      throw new RecordError('storage', `the record is at schema ${schema}, newer than this version's ${SCHEMA_VERSION}; migrations only move forward`);
    }
    // A record made before events kept the unverified mark gains the column, every event in it unmarked.
    const columns = this.db.prepare("SELECT name FROM pragma_table_info('events')").all() as { name: string }[];
    if (columns.length && !columns.some((c) => c.name === 'unverified')) this.db.exec('ALTER TABLE events ADD COLUMN unverified INTEGER NOT NULL DEFAULT 0');
    // One made before events named their host (#999) gains the column, every event in it from this machine.
    if (columns.length && !columns.some((c) => c.name === 'host')) this.db.exec('ALTER TABLE events ADD COLUMN host TEXT');
    this.db.exec(DDL);
    this.projector = new Projector(this.db, options.plant);
    this.stale = this.projector.ensure();
    fold ??= (JSON.parse(readFileSync(new URL('../dist/fold.json', import.meta.url), 'utf8')) as { digest: string }).digest;
    const folded = (this.db.prepare("SELECT value FROM meta WHERE key = 'fold'").get() as { value: string } | undefined)?.value;
    const empty = this.db.prepare('SELECT 1 FROM events LIMIT 1').get() === undefined;
    this.refold = this.stale === undefined && folded !== fold && !empty;
    if (empty && folded !== fold) this.db.prepare("INSERT INTO meta (key, value) VALUES ('fold', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(fold);
    const extra = options.schemas ?? [];
    this.registry = registry([...listSchemas(), ...extra]);
    published ??= new Map(JSON.parse(readFileSync(new URL('../dist/versions.json', import.meta.url), 'utf8')) as [string, number[]][]);
    this.versions = versionsOf(extra, new Map(published));
    for (const m of options.migrations ?? []) {
      // Forward only, one step per version, so a replay through them always ends.
      if (!(m.to > m.from)) throw new RecordError('schema', `migration ${m.kind}@${m.from} must move forward, not to ${m.to}`, { kind: m.kind, path: '/migrations' });
      if (this.migrations.has(`${m.kind}@${m.from}`)) throw new RecordError('schema', `two migrations start at ${m.kind}@${m.from}`, { kind: m.kind, path: '/migrations' });
      this.migrations.set(`${m.kind}@${m.from}`, m);
    }
    this.evidenceWriter = options.evidence?.connect({ role: 'deepbuild', via: 'job' });
  }

  /**
   * The first log position the lifecycle gate judged (#570): a record made before the gate keeps the moves it
   * accepted then, so its rebuild holds what it held.
   */
  private lifecycleFrom(): number {
    const value = (key: string) => (this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined)?.value;
    return Number(value('lifecycle_from') ?? value('log_block_end') ?? 1);
  }

  /** Reads the record's state, marks this run as started, and finds the events a cut lost. */
  start(): void {
    const meta = new Map((this.db.prepare('SELECT key, value FROM meta').all() as { key: string; value: string }[]).map((r) => [r.key, r.value]));
    this.next = Number(meta.get('log_block_end') ?? 1);
    for (const row of this.db.prepare('SELECT session FROM lost_sessions').all() as { session: string }[]) this.lost.add(row.session);
    this.blockEnd = this.next;
    const wasRunning = meta.get('state') === 'running';
    const durable = Number(meta.get('durable') ?? 0);
    // A cut's fact outlives clean restarts: a session whose start it lost is judged at its claim, whenever that comes.
    this.unclean = wasRunning || meta.get('cut') === '1';
    // A FULL commit: a cut after this open that loses it would read the earlier clean stop as this run's.
    this.commitMeta({ schema: String(SCHEMA_VERSION), state: 'running', lifecycle_from: String(this.lifecycleFrom()), ...(this.unclean ? { cut: '1' } : {}) });
    if (wasRunning) this.recover(durable);
  }

  private stmt(sql: string): Statement<unknown[]> {
    let s = this.statements.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.statements.set(sql, s);
    }
    return s;
  }

  /** Runs `work` in one synchronous=FULL commit, which also records how far the log is durable. */
  private full(work: () => void): void {
    // Not while another waiting commit resumes an ended session: how far the log is durable must not pass its end
    // before the resume lands, or a start after a cut would read that end as clean (#2539).
    const held = this.waiting.some((w) => w !== this.committing && w.resumes());
    this.backend.commit(this.db, 'full', () => {
      work();
      if (!held) this.stmt("INSERT INTO meta (key, value) VALUES ('durable', (SELECT coalesce(max(log_pos), 0) FROM events)) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run();
    });
  }
  private commitMeta(values: Record<string, string>): void {
    const put = this.stmt('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
    this.full(() => {
      for (const [key, value] of Object.entries(values)) put.run(key, value);
    });
  }
  /** Reserves log positions durably before any of them is handed out, so a cut skips but never repeats one. */
  private reserve(count: number): void {
    if (this.next + count <= this.blockEnd) return;
    const end = Math.max(this.blockEnd, this.next) + Math.max(BLOCK, count);
    this.commitMeta({ log_block_end: String(end) });
    this.blockEnd = end;
  }

  /**
   * After a start with no clean stop recorded, every claim still open is INVALID, cause events lost,
   * unless its session had ended before the last synchronous=FULL commit, whatever that commit wrote:
   * `lastFull` is the log position that commit recorded as durable.
   */
  private recover(lastFull: number): void {
    // Every session still active at that commit may have lost its tail, a claim of its own included: its
    // next claim, surviving here or replayed from a spool, reads INVALID.
    // Ended means nothing of the session reached the log after its end and no turn of it is open: a finish
    // that landed late, after it resumed, exempts nothing. The core's reading of its state and its finding the process gone (#992) are none of it.
    const active = this.db.prepare("SELECT id FROM sessions s WHERE NOT (status IN ('finished', 'failed') AND ended_log_pos IS NOT NULL AND ended_log_pos <= ? AND NOT EXISTS (SELECT 1 FROM events e WHERE e.session_id = s.id AND e.log_pos > s.ended_log_pos AND e.kind NOT IN ('session.state', 'session.gone')) AND NOT EXISTS (SELECT 1 FROM turns t WHERE t.session_id = s.id AND t.stopped = 0))").all(lastFull) as { id: string }[];
    const mark = this.db.prepare('INSERT OR IGNORE INTO lost_sessions (session) VALUES (?)');
    this.backend.commit(this.db, 'normal', () => { for (const { id } of active) mark.run(id); });
    for (const { id } of active) this.lost.add(id);
    const open = this.db.prepare('SELECT id, session_id FROM claims WHERE verdict_id IS NULL ORDER BY created, id').all() as { id: string; session_id: string | null }[];
    // Chosen before any verdict: a verdict clears its session's mark, and every open claim of a lost session is INVALID.
    const judged = open.filter((claim) => !claim.session_id || this.lost.has(claim.session_id));
    for (const claim of judged) this.invalidate(claim.id);
  }
  /** The record, as the core, appends the verdict that a claim's stream events were lost. */
  private invalidate(claimId: string): void {
    const claim = this.db.prepare('SELECT actor, scope, session_id, data FROM events WHERE id = ?').get(claimId) as { actor: string; scope: string; session_id: string | null; data: string } | undefined;
    if (!claim) return;
    const data = JSON.parse(claim.data) as Obj;
    const commit = typeof data.commit === 'string' ? data.commit : '0'.repeat(40);
    const ts = this.options.now();
    const id = ulid(ts);
    const connection: Connection = { writer: 'core', actor: claim.actor, scope: claim.scope, ...(claim.session_id ? { session: claim.session_id } : {}) };
    const input: EventInput = {
      v: 1, id, kind: 'verdict.made', ts, subject: `claim:${claimId}`,
      data: {
        outcome: 'INVALID', verdict: `verdict:${id}`, claim: `claim:${claimId}`, reasons: ['events lost'], requirements: [],
        smallest: 'events lost: stream events of the session were not appended', points_to: null, commit,
        key: { commit, doc_revisions: [], check_digests: [], state_digests: [], environment: 'deepbuild-record', tools: [] },
      },
    };
    // The loss is answered in the verdict's own commit: a later claim of the session stands on its own.
    const session = claim.session_id;
    const forget = this.db.prepare('DELETE FROM lost_sessions WHERE session = ?');
    const [outcome] = this.commit([this.sealed(this.prepare(connection, input))], 'full', () => { if (session) forget.run(session); });
    if (!outcome!.ok) throw outcome!.error;
    if (session) this.lost.delete(session);
  }

  /**
   * After an unclean start, a session whose start isn't in the log lost it in the cut, with no durable
   * trace: an acknowledged event is never respooled. Asked at its claim, whatever order its hooks arrived in.
   */
  private startCut(session: string): boolean {
    // Judged once: after the record's own loss verdict on one of its claims, the next stands on its own.
    return this.unclean && !this.db.prepare("SELECT 1 FROM events WHERE session_id = ? AND kind = 'session.start' LIMIT 1").get(session)
      && !this.db.prepare("SELECT 1 FROM verdicts v JOIN claims c ON c.id = v.claim_id WHERE c.session_id = ? AND v.reasons LIKE '%events lost%' LIMIT 1").get(session);
  }

  /** A session's event failed to reach the log: its next claim reads INVALID, across a clean stop too. */
  private markLost(session: string): void {
    this.lost.add(session);
    try {
      this.backend.commit(this.db, 'normal', () => this.db.prepare('INSERT OR IGNORE INTO lost_sessions (session) VALUES (?)').run(session));
    } catch {
      // The storage is refusing writes; the set remembers until the stop, which writes it again.
    }
  }

  /** The host a session is on, as its first hook's connection named it; with no session, the one that made the claim `subject` names. */
  private hostOf(session: string | undefined, subject: string | undefined): string | null {
    const id = session ?? (subject?.startsWith('claim:') ? (this.stmt('SELECT session_id FROM claims WHERE id = ?').get(subject.slice('claim:'.length)) as { session_id: string | null } | undefined)?.session_id : undefined);
    return id ? (this.stmt('SELECT host FROM sessions WHERE id = ?').get(id) as { host: string | null } | undefined)?.host ?? null : null;
  }

  // ---- Append.

  /** The synchronous part of an append: what the connection supplies, the forged fields, the writer rule and the schema. */
  private prepare(connection: Connection, input: EventInput): Prepared {
    for (const field of ['actor', 'scope', 'log_pos'] as const) {
      if (Object.hasOwn(input, field)) throw new RecordError('forged', `the payload carries ${field}, which only the connection or the hub supplies`, { path: `/${field}` });
    }
    const kind = typeof input.kind === 'string' ? input.kind : '';
    if (kind === 'ask.created' && isObj(input.data) && 'action' in input.data && connection.writer !== 'core') throw new RecordError('writer', 'only the core records what a done-gate ask does', { kind });
    if ((CORE_ONLY.has(kind) || STORE_ONLY.has(kind) || CORE_MOVES.has(kind) || kind === LEARN_CHECK) && connection.writer !== 'core') throw new RecordError('writer', `${kind} is appended only by the core, not by ${connection.writer}`, { kind });
    const plugin = this.versions.has(kind) ? undefined : PLUGIN_KIND.exec(kind)?.[1];
    if (plugin !== undefined && /^ext:[^/]+\/(.+)$/.exec(connection.writer)?.[1] !== plugin) throw new RecordError('writer', `${kind} is appended only by the plug-in ${plugin}, not by ${connection.writer}`, { kind });
    const versions = plugin === undefined ? this.versions.get(kind) : [1];
    if (!versions) throw new RecordError('schema', `no event kind ${kind} is catalogued`, { path: '/kind' });
    if (!versions.includes(input.v)) throw new RecordError('schema', `${kind} has no schema at version ${String(input.v)}`, { path: '/v' });
    // The text field is scrubbed, then cut, before the schema sees it: the bound is on what the record keeps.
    const data = structuredClone(input.data);
    let whole: string | undefined;
    const field = TEXT_FIELD[kind];
    if (field && isObj(data)) {
      if (this.options.contentFree) data[field] = BLANK[field] ?? null;
      else if (!helperBuilt()) { if (typeof data[field] === 'string' && data[field]) data[field] = UNSCRUBBED; }
      else if (typeof data[field] === 'string') {
        const scrubbed = scrubText(data[field], connection.run);
        data[field] = cut(scrubbed, CUT);
        if (scrubbed.length > CUT) whole = scrubbed;
      }
    }
    const { writer: _ignored, ...payload } = input as EventInput & { writer?: unknown };
    const event: Obj = { ...(payload as unknown as Obj), data, writer: connection.writer, actor: connection.actor, scope: connection.scope };
    const result = this.registry.validate(plugin === undefined ? `${kind}@${input.v}` : STORE_ITEM, event);
    if (!result.ok) {
      const issue = result.issues[0]!;
      // It names the event it refuses, and the object that event is about.
      throw new RecordError('schema', `${issue.code} at ${issue.path || '/'}: ${issue.remediation} (${kind} ${String(input.id)}${input.subject ? ` on ${String(input.subject)}` : ''})`, { path: issue.path });
    }
    const prepared: Prepared = {
      input, writer: connection.writer, actor: connection.actor, scope: connection.scope,
      session: connection.session ?? null, project: connection.project ?? null, agent: connection.agent ?? null,
      // A hook's host is its connection's. The core's own events about a session on a host, or a claim one made, carry that host too (#999).
      host: connection.host ?? (connection.writer === 'core' ? this.hostOf(connection.session, input.subject) : null),
      seq: input.seq === undefined ? null : BigInt(input.seq), data, evidence: [...(input.evidence ?? [])], unverified: connection.verified === false, hash: '',
    };
    if (whole !== undefined) prepared.whole = whole;
    return prepared;
  }
  /** The content hash that tells a repeated append of the same event from a conflicting one. */
  private sealed(p: Prepared): Prepared {
    // Everything the log stores but log_pos: what the connection proved is content too.
    p.hash = sha256Hex(canonicalize({
      v: p.input.v, kind: p.input.kind, subject: p.input.subject ?? null, ts: p.input.ts, seq: p.input.seq ?? null, data: p.data, evidence: p.evidence,
      writer: p.writer, actor: p.actor, scope: p.scope, session: p.session, project: p.project, agent: p.agent,
      ...(p.unverified ? { unverified: true } : {}), ...(p.host ? { host: p.host } : {}),
    }));
    return p;
  }

  async append(connection: Connection, input: EventInput, receipt?: Receipt): Promise<Appended> {
    if (this.closing) throw new RecordError('closed', 'the record is closed');
    // Counted from here until it is in the log or refused, so a close waits for it.
    this.inFlight++;
    try {
      const key = String(input.id);
      const before = this.byId.get(key);
      const run = (before ? before.catch(() => undefined) : Promise.resolve()).then(() => this.appendNow(connection, input, receipt));
      this.byId.set(key, run);
      try {
        const appended = await run;
        // An archived copy is read as it lands, so an ask placing its plan's targets finds it parsed (#1098).
        if (input.kind === 'transcript.archived' && typeof (input.data as { evidence?: unknown } | undefined)?.evidence === 'string') {
          const sha = (input.data as { evidence: string }).evidence;
          // A multi-part copy is read on demand. Eagerly parsing every preceding part on each append defeats the
          // incremental archive and can exceed V8's string limit before the session's event has even returned.
          if (!(await this.options.evidence?.get(sha))?.parts) await placingTranscript(this.options.evidence, this.placing, sha);
        }
        return appended;
      } finally {
        if (this.byId.get(key) === run) this.byId.delete(key);
      }
    } finally {
      this.inFlight--;
    }
  }
  /** FULL commits syncing evidence the store holds, until their sync ends (#2539). */
  private syncs = 0;
  /** Wakes what waits for the next of them to start. */
  private syncStarts: (() => void)[] = [];
  untilSync(): Promise<void> {
    return this.syncs > 0 ? Promise.resolve() : new Promise<void>((resolve) => this.syncStarts.push(resolve));
  }
  private async appendNow(connection: Connection, input: EventInput, receipt?: Receipt): Promise<Appended> {
    const prepared = this.prepare(connection, input);
    if (receipt) prepared.receipt = receipt;
    if (prepared.whole !== undefined) {
      const bytes = Buffer.from(prepared.whole, 'utf8');
      // An event the log already holds needs no store: its retry is the same event, or a conflict.
      const found = this.stmt('SELECT log_pos, hash FROM events WHERE id = ?').get(input.id) as { log_pos: number; hash: string } | undefined;
      if (found) {
        prepared.evidence.push(sha256Hex(bytes));
        this.sealed(prepared);
        if (found.hash === prepared.hash) return { log_pos: found.log_pos, existing: true };
        throw new RecordError('conflict', `event ${input.id} is already in the log with other content`, { id: input.id });
      }
      // The whole scrubbed text is evidence, by hash, when the event keeps only its first part; an event
      // whose whole text can't be kept isn't appended, and its session has lost an event.
      let failure: string | undefined;
      try {
        if (!this.evidenceWriter) throw Error('the record was opened without an evidence store');
        const put = await this.evidenceWriter.put({ bytes: new Uint8Array(bytes), kind: `${input.kind}.${TEXT_FIELD[input.kind]}`, source: `event:${input.id}`, redaction: 'complete', license: { name: 'record', allows: [] } });
        if (put.status === 'stored') {
          prepared.evidence.push(put.evidence.sha256);
          // The record runs this put as the core, so the file is an event too, ahead of the event citing it.
          const ev = put.evidence;
          const ts = this.options.now();
          // Straight to appendNow: this append is already counted in flight, so a close waits for both.
          await this.appendNow(asCore(connection), {
            v: 1, id: ulid(ts), kind: 'evidence.stored', ts,
            data: { sha256: ev.sha256, kind: ev.kind, type: ev.type, size: ev.size, origin: ev.origin, redaction: ev.redaction, license: ev.license.name, derived_from: [...ev.derivedFrom], step_times: [] },
          });
        } else failure = put.reason;
      } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
      }
      if (failure !== undefined) {
        if (prepared.session) this.markLost(prepared.session);
        throw new RecordError('storage', `the evidence store refused the whole text of ${input.id}: ${failure}`, { id: input.id });
      }
    }
    this.sealed(prepared);
    if (CORE_ONLY.has(input.kind) || this.options.commitEach || (this.options.batched && this.resumes([prepared]))) {
      // FULL appends made in one turn sync once, so an answer and the decision it saves cost one sync, not two (#22).
      if (CORE_ONLY.has(input.kind) || this.resumes([prepared])) {
        if (this.options.batched && this.queue.length) this.flushNow();
        return new Promise<Appended>((resolve, reject) => {
          this.fulls.push({ prepared, resolve, reject });
          if (this.fulls.length === 1) queueMicrotask(() => this.commitFulls(this.takeFulls()));
        });
      }
      // The FULL appends that arrived before it take their place in the line just before it (#22).
      this.commitFulls(this.takeFulls());
      const me = this.arrive(prepared.session, () => this.resumes([prepared]));
      try {
        // Its mode is read once the commits before it landed, from the log they left: a stop committed ahead of it can
        // make it resume a session.
        for (let wait = this.earlier(me); wait; wait = this.earlier(me)) await wait;
        const mode = me.resumes() ? 'full' : 'normal';
        const synced = this.evidenceSynced([prepared], mode);
        if (synced) await synced;
        this.committing = me;
        const [outcome] = this.commit([prepared], mode);
        if (!outcome!.ok) throw outcome!.error;
        return outcome!.appended;
      } finally {
        this.landed(me);
      }
    }
    // The core reads what a learned change cites in the evidence store before it is in force; a refusal is its
    // event, queued right behind the change so both land in one commit, and the projection never reads bytes.
    // A retry of a change already in the log isn't read again.
    let checked: Prepared | undefined;
    // A rollback by rule is read too: the replays it cites decide whether it revokes anything (#112).
    const byRule = input.kind === 'learn.rolled_back' && !YOURS.has(connection.writer);
    if ((CHECKED.has(input.kind) || byRule) && !this.stmt('SELECT 1 FROM events WHERE id = ?').get(input.id)) {
      const change = prepared.data as unknown as LearnedChange;
      // The reading must be of what the change's handles name at its place in the log: while anything is queued
      // (a transcript link, a change it cites), or a link moved or a change took effect during the read, it waits
      // for the queue and reads again.
      let found;
      for (;;) {
        if (this.queue.length) { await this.settle(); continue; }
        const before = dependsOn(this.db, change);
        found = await (async () => (CHECKED.has(input.kind) ? await readEvidence(this.db, this.options.evidence, change, this.transcripts) : undefined)
          ?? replayCheck(this.options.evidence, change, this.transcripts, input.kind, connection.writer))().catch((error: unknown) => {
          throw new RecordError('storage', `the evidence ${input.id} cites could not be read, so it isn't appended: ${error instanceof Error ? error.message : String(error)}`, { id: input.id });
        });
        if (!this.queue.length && dependsOn(this.db, change) === before) break;
      }
      if (found) {
        const ts = this.options.now();
        checked = this.sealed(this.prepare({ writer: 'core', actor: connection.actor, scope: connection.scope }, { v: 1, id: ulid(ts), kind: LEARN_CHECK, ts, data: { change: `doc:${input.id}`, reason: found.reason } }));
      }
    }
    return new Promise<Appended>((resolve, reject) => {
      // A rollback's refusal goes first, so the rollback never takes effect, even for a moment.
      if (checked && byRule) this.queue.push({ prepared: checked, resolve: () => undefined, reject: () => undefined });
      this.queue.push({ prepared, resolve, reject });
      if (checked && !byRule) this.queue.push({ prepared: checked, resolve: () => undefined, reject: () => undefined });
      if (this.options.batched) {
        if (this.queue.length >= BATCH_EVENTS) this.flushNow();
        else if (!this.window) {
          this.windowFrom = Date.now();
          this.windowSize = this.queue.length;
          this.window = setTimeout(() => this.windowEnded(), BATCH_MS);
        }
      } else if (!this.scheduled) {
        this.scheduled = true;
        setImmediate(() => void this.flush());
      }
    });
  }
  private windowEnded(): void {
    const grew = this.queue.length > this.windowSize;
    this.windowSize = this.queue.length;
    if ((grew || this.options.batched!.busy()) && Date.now() - this.windowFrom < BATCH_HELD_MS) this.window = setTimeout(() => this.windowEnded(), BATCH_MS);
    else this.flushNow();
  }
  private flushNow(): void {
    clearTimeout(this.window);
    this.window = undefined;
    void this.flush();
  }

  /**
   * Commits the queued stream events in one NORMAL batch, each taking its log_pos inside the commit, after the FULL
   * appends of this turn (#22). A FULL one waits for the evidence it names, still scheduled, so a read that settles the
   * queue waits for it too.
   */
  private async flush(): Promise<void> {
    this.flushing++;
    const queued = this.queue.splice(0);
    const fulls = this.takeFulls();
    try {
      this.commitFulls(fulls);
      await Promise.all(this.batches(queued).flatMap((batch) => {
        // A batch may hold several sessions' events, so it waits as an event of no session does; a read never waits for one held behind another commit (#2539).
        const me = this.arrive(null, () => this.resumes(batch.map((p) => p.prepared)), new Set(batch.map((p) => p.prepared.session)));
        const behind = this.earlier(me) !== undefined;
        const committed = this.commitPending(batch, false, me);
        return behind ? [] : [committed];
      }));
    } finally {
      this.flushing--;
      this.scheduled = false;
      if (this.queue.length && !this.options.batched) {
        this.scheduled = true;
        setImmediate(() => void this.flush());
      }
    }
  }

  private batches(queued: Pending[]): Pending[][] {
    if (!queued.length) return [];
    if (!this.options.batched || !this.waiting.length) return [queued];
    const held = new Map<string | null, Pending[]>();
    const free: Pending[] = [];
    for (const p of queued) {
      const s = p.prepared.session;
      if (s === null || this.waiting.some((w) => w.session === s || w.holds?.has(s) === true)) held.set(s, [...(held.get(s) ?? []), p]);
      else free.push(p);
    }
    const none = held.get(null) ?? [];
    held.delete(null);
    return [free, ...held.values(), none].filter((batch) => batch.length);
  }

  /**
   * The FULL appends that arrived so far, a batch for each session in the order its first one arrived, each taking its
   * place in the line as it is taken: a FULL append that arrives later never commits ahead of what arrived before it,
   * and one session's batch never waits on another's evidence sync (#2539). One of no session takes its place after
   * every batch holding an earlier append, so it lands after everything before it; a session's later append then
   * starts a batch of its own.
   */
  private takeFulls(): { batch: Pending[]; me: Waiting }[] {
    const taken: { batch: Pending[]; me: Waiting }[] = [];
    let open = new Map<string | null, Pending[]>();
    const place = (): void => {
      for (const batch of open.values()) taken.push({ batch, me: this.arrive(batch[0]!.prepared.session, () => this.resumes(batch.map((p) => p.prepared))) });
      open = new Map();
    };
    for (const p of this.fulls.splice(0)) {
      const session = p.prepared.session;
      if (session === null && [...open.keys()].some((k) => k !== null)) place();
      open.set(session, [...(open.get(session) ?? []), p]);
    }
    place();
    return taken;
  }

  /** Commits each session's FULL appends of one turn in one FULL commit, so an answer and its decision sync once (#22). */
  private commitFulls(batches: { batch: Pending[]; me: Waiting }[]): void {
    for (const { batch, me } of batches) void this.commitPending(batch, true, me);
  }

  /**
   * Commits a batch of appends in one commit, FULL when asked or when it resumes an ended session, and answers each.
   * It first waits for the commits before it in the line (`me`), then syncs the evidence a FULL one names (#1410).
   */
  private async commitPending(batch: Pending[], full: boolean, me: Waiting): Promise<void> {
    let outcomes: Outcome[];
    try {
      const items = batch.map((p) => p.prepared);
      for (let wait = this.earlier(me); wait; wait = this.earlier(me)) await wait;
      const mode = full || me.resumes() ? 'full' : 'normal';
      const synced = this.evidenceSynced(items, mode);
      if (synced) await synced;
      this.committing = me;
      outcomes = this.commit(items, mode);
    } catch (error) {
      for (const p of batch) p.reject(error as Error);
      return;
    } finally {
      this.landed(me);
    }
    for (const [i, outcome] of outcomes.entries()) {
      const pending = batch[i]!;
      if (outcome.ok) pending.resolve(outcome.appended);
      else pending.reject(outcome.error);
    }
  }

  /** A commit that may wait, at the end of the line; `earlier` is what it waits for, `landed` ends its turn there. */
  private arrive(session: string | null, resumes: () => boolean, holds?: ReadonlySet<string | null>): Waiting {
    let land!: () => void;
    const me: Waiting = { session, ...(holds ? { holds } : {}), resumes, done: new Promise<void>((resolve) => (land = resolve)), land: () => land() };
    this.waiting.push(me);
    return me;
  }
  /**
   * What a commit waits for before it reads its mode, or undefined, so a commit with nothing before it stays in this
   * turn: each earlier one of its session or holding its events, or every earlier one when it has none.
   */
  private earlier(me: Waiting): Promise<unknown> | undefined {
    const mine = me.holds ?? new Set([me.session]);
    const before = this.waiting.slice(0, this.waiting.indexOf(me)).filter((w) => mine.has(null) || mine.has(w.session) || [...mine].some((s) => w.holds?.has(s) === true));
    return before.length ? Promise.all(before.map((w) => w.done)) : undefined;
  }
  private landed(me: Waiting): void {
    if (this.committing === me) this.committing = undefined;
    this.waiting.splice(this.waiting.indexOf(me), 1);
    me.land();
  }
  /**
   * Before a commit: the evidence a FULL one names, synced with its folders (#1410), so a commit that survives a power
   * cut never names a file that didn't. The caller first waits for the commits before it (`earlier`), so its own mode
   * is read from the log they left. The sync runs off this thread. A record opened without a store holds no files to
   * sync. Undefined when there is nothing to wait for, so such a commit stays in this turn.
   */
  private evidenceSynced(items: readonly Prepared[], mode: Durability): Promise<void> | undefined {
    const named = mode === 'full' && this.options.evidence ? [...new Set(items.flatMap((p) => [...p.evidence, ...namedIn(p.data)]))] : [];
    return named.length ? this.syncNamed(items, named) : undefined;
  }
  private async syncNamed(items: readonly Prepared[], named: string[]): Promise<void> {
    // A hash the store doesn't hold, such as a decision's key, has no file to sync, so it is no sync to wait for. Asked
    // only to count it: one the store can't read counts as held, and the sync decides the commit as before.
    const held = (await Promise.all(named.map((sha) => this.options.evidence!.get(sha).catch(() => true)))).some(Boolean);
    if (held) {
      this.syncs++;
      for (const wake of this.syncStarts.splice(0)) wake();
    }
    try {
      await this.options.evidence!.sync(named);
    } catch (error) {
      // Nothing of the commit is in the log, as when the storage refuses it: its sessions have lost events.
      for (const p of items) if (p.session) this.markLost(p.session);
      throw new RecordError('storage', `the evidence a FULL commit names could not be synced: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      if (held) this.syncs--;
    }
  }

  /**
   * Whether a batch holds a prompt that resumes an ended session: it commits FULL, so recovery sees the
   * session active again, though every event after it is lost in a cut.
   */
  private resumes(items: readonly Prepared[]): boolean {
    const ended = this.stmt("SELECT 1 FROM sessions WHERE id = ? AND status IN ('finished', 'failed')");
    return items.some((p) => p.input.kind === 'user.ask' && p.session !== null && ended.get(p.session) !== undefined);
  }

  /** Writes the events in one commit of the durability asked for; a claim from a session that lost events gets its verdict at once. */
  private commit(items: Prepared[], mode: Durability, also?: () => void): Outcome[] {
    const outcomes: Outcome[] = [];
    try {
      // Each event, and a move.refused for each object it could move.
      this.reserve(items.reduce((n, p) => n + 1 + movable(p.input.kind, p.data), 0));
      const existing = this.stmt('SELECT log_pos, hash FROM events WHERE id = ?');
      const insert = this.stmt('INSERT INTO events (id, log_pos, v, ts, project_id, session_id, seq, agent, writer, actor, scope, kind, subject, data, evidence, hash, unverified, host) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      const write = (work: () => void) => (mode === 'full' ? this.full(work) : this.backend.commit(this.db, 'normal', work));
      write(() => {
        for (const p of items) {
          const found = existing.get(p.input.id) as { log_pos: number; hash: string } | undefined;
          if (found) {
            if (found.hash === p.hash) outcomes.push({ ok: true, appended: { log_pos: found.log_pos, existing: true }, prepared: p, log_pos: found.log_pos });
            else outcomes.push({ ok: false, error: new RecordError('conflict', `event ${p.input.id} is already in the log with other content`, { id: p.input.id }), prepared: p });
            continue;
          }
          const put = (q: Prepared): { log_pos: number; refused: Refusal[] } => {
            const log_pos = this.next++;
            insert.run(q.input.id, log_pos, q.input.v, q.input.ts, q.project, q.session, q.seq, q.agent, q.writer, q.actor, q.scope, q.input.kind, q.input.subject ?? null, JSON.stringify(q.data), q.evidence.length ? JSON.stringify(q.evidence) : null, q.hash, q.unverified ? 1 : 0, q.host);
            return { log_pos, refused: this.projector.apply(this.projected(q, log_pos)) };
          };
          const { log_pos, refused } = put(p);
          // A write's receipt lands with its first event, in this commit, or not at all (#1577).
          if (p.receipt) this.stmt('INSERT INTO receipts (device, request, method, params, log_pos) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').run(p.receipt.device, p.receipt.request, p.receipt.method, p.receipt.params, log_pos);
          // A move its lifecycle table doesn't allow is refused and recorded in the same commit; the event stays.
          for (const data of refused) {
            const ts = this.options.now();
            put(this.sealed(this.prepare({ writer: 'core', actor: p.actor, scope: p.scope }, { v: 1, id: ulid(ts), kind: 'move.refused', ts, data: { ...data } })));
          }
          outcomes.push({ ok: true, appended: { log_pos, existing: false }, prepared: p, log_pos });
        }
        also?.();
      });
    } catch (error) {
      // Nothing of the batch is in the log: the sessions it came from have lost events, and what the
      // projector cached while applying it is forgotten, so live state stays a function of the log.
      this.projector.forget();
      for (const p of items) if (p.session) this.markLost(p.session);
      const message = error instanceof Error ? error.message : String(error);
      throw error instanceof RecordError ? error : new RecordError('storage', `the storage refused the write: ${message}`);
    }
    for (const outcome of outcomes) {
      if (outcome.ok && !outcome.appended.existing && outcome.prepared.input.kind === 'claim.made' && outcome.prepared.session
        && (this.lost.has(outcome.prepared.session) || this.startCut(outcome.prepared.session))) this.invalidate(outcome.prepared.input.id);
    }
    return outcomes;
  }

  private projected(p: Prepared, log_pos: number): Projected {
    return {
      id: p.input.id, v: p.input.v, kind: p.input.kind, ts: p.input.ts, seq: p.seq, log_pos, session: p.session, project: p.project, agent: p.agent, host: p.host,
      writer: p.writer, actor: p.actor, scope: p.scope, subject: p.input.subject ?? null, data: this.migrate(p.input.kind, p.input.v, p.data), evidence: p.evidence,
    };
  }
  /** The data at the newest registered version of its kind, through the forward migrations. */
  private migrate(kind: string, v: number, data: JsonValue): JsonValue {
    let migration = this.migrations.get(`${kind}@${v}`);
    while (migration) {
      data = migration.up(data);
      migration = this.migrations.get(`${kind}@${migration.to}`);
    }
    return data;
  }

  // ---- Reads.

  async read({ after, limit = 1000, kinds, most, only }: { after: number; limit?: number; kinds?: readonly string[]; most?: boolean; only?: { through: number; of: readonly { kinds: readonly string[]; sessions: readonly string[] }[] } }): Promise<Event[]> {
    const of = kinds ? ` AND ${most ? '+' : ''}kind IN (SELECT value FROM json_each(?))` : '';
    const within = (only?.of ?? []).map(() => ` AND (${most ? '+' : ''}kind NOT IN (SELECT value FROM json_each(?)) OR session_id IS NULL OR session_id IN (SELECT value FROM json_each(?)) OR log_pos > ?)`).join('');
    const rows = this.stmt(`SELECT * FROM events WHERE log_pos > ?${of}${within} ORDER BY log_pos LIMIT ?`).safeIntegers(true)
      .all(after, ...(kinds ? [JSON.stringify(kinds)] : []), ...(only?.of ?? []).flatMap((f) => [JSON.stringify(f.kinds), JSON.stringify(f.sessions), only!.through]), limit) as StoredRow[];
    return rows.map(toEvent);
  }

  async table(name: string): Promise<Table> {
    const def = tableDef(name);
    if (!def) throw new RecordError('schema', `no projection ${name}`, { path: '/name' });
    // SQLite's own order for stored values: numbers as numbers, text by its bytes.
    const order = def.pk.map((k) => `"${k}"`).join(', ');
    const rows = this.db.prepare(`SELECT * FROM ${name} ORDER BY ${order}`).safeIntegers(true).all() as Row[];
    return { name, primaryKey: [...def.pk], rows };
  }

  async session(id: string): Promise<SessionView | undefined> {
    const row = this.db.prepare('SELECT status FROM sessions WHERE id = ?').get(id) as { status: string } | undefined;
    if (!row) return undefined;
    const turns = this.db.prepare('SELECT idx, number, stopped FROM turns WHERE session_id = ? ORDER BY idx').all(id) as { idx: number; number: number | null; stopped: number }[];
    const events = this.db.prepare('SELECT event_id, turn_idx FROM turn_events WHERE session_id = ? ORDER BY turn_idx, eff_seq, eff_id, log_pos').all(id) as { event_id: string; turn_idx: number }[];
    const readings = (this.db.prepare('SELECT reading FROM session_readings WHERE session_id = ? ORDER BY since').all(id) as { reading: string }[]).map((r) => r.reading);
    return {
      id, status: row.status, readings,
      turns: turns.map((t) => ({ turn: t.number, stopped: t.stopped !== 0, events: events.filter((e) => e.turn_idx === t.idx).map((e) => e.event_id) })),
    };
  }

  /** Drops every projection and replays the log in log_pos order, migrating each event first. */
  async rebuild(): Promise<void> {
    await this.replay();
  }

  /**
   * The open's rebuild, for a projection whose columns differ (#3544) or a fold whose digest does (#1591). `replaying` hears how far it is, and it leaves
   * one reading in `meta`, inside its one commit: the table, the events replayed and the time it took.
   */
  async rebuildStale(): Promise<void> {
    const { now, replaying } = this.options;
    const events = (this.db.prepare('SELECT count(*) AS n FROM events').get() as { n: number }).n;
    const began = now();
    await this.replay((replayed) => replaying?.({ replayed, events }), (replayed) => {
      replaying?.({ replayed, events });
      const kept = JSON.parse((this.stmt("SELECT value FROM meta WHERE key = 'rebuilds'").get() as { value: string } | undefined)?.value ?? '[]') as unknown[];
      this.stmt('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run('rebuilds', JSON.stringify([...kept, { table: this.stale ?? null, ...(this.refold ? { fold: true } : {}), events: replayed, ms: now() - began }]));
    });
    replaying?.();
  }

  /** `rebuild`'s one commit. `paged` hears the events replayed so far before each page is read, and `done` all of them once the last is applied. */
  private async replay(paged?: (replayed: number) => void, done?: (replayed: number) => void): Promise<void> {
    await this.settle();
    // A page at a time, read whole before it is applied: SQLite refuses writes while a cursor on the same
    // connection is open, and a million-event log must not be held in memory at once.
    const page = this.db.prepare('SELECT * FROM events WHERE log_pos > ? ORDER BY log_pos LIMIT ?').safeIntegers(true);
    try {
      this.backend.commit(this.db, 'normal', () => {
        this.projector.drop();
        const from = this.lifecycleFrom();
        let after = 0;
        let replayed = 0;
        for (;;) {
          paged?.(replayed);
          const rows = page.all(after, REPLAY_PAGE) as StoredRow[];
          for (const row of rows) {
            const e = toEvent(row);
            this.projector.apply({
              id: e.id, v: e.v, kind: e.kind, ts: e.ts, seq: e.seq ?? null, log_pos: e.log_pos, session: e.session ?? null, project: e.project ?? null, agent: e.agent ?? null, host: e.host ?? null,
              writer: e.writer, actor: e.actor, scope: e.scope, subject: e.subject ?? null, data: this.migrate(e.kind, e.v, e.data), evidence: e.evidence,
            }, e.log_pos >= from);
            after = e.log_pos;
          }
          replayed += rows.length;
          if (rows.length < REPLAY_PAGE) break;
        }
        done?.(replayed);
        this.stmt("INSERT INTO meta (key, value) VALUES ('fold', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(fold);
      });
    } finally {
      this.projector.forget();
    }
  }

  async sync(): Promise<void> {
    if (this.closing) throw new RecordError('closed', 'the record is closed');
    await this.settle();
    try {
      this.full(() => undefined);
    } catch (error) {
      throw new RecordError('storage', `the storage refused the write: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async keepReceipt(receipt: Receipt, outcome: JsonValue): Promise<void> {
    if (this.closing) throw new RecordError('closed', 'the record is closed');
    await this.settle();
    const keep = this.stmt('INSERT INTO receipts (device, request, method, params, outcome) VALUES (?, ?, ?, ?, ?) ON CONFLICT (device, request) DO UPDATE SET outcome = excluded.outcome');
    try {
      this.backend.commit(this.db, 'normal', () => keep.run(receipt.device, receipt.request, receipt.method, receipt.params, JSON.stringify(outcome)));
    } catch (error) {
      throw new RecordError('storage', `the storage refused the write: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Reads only: a statement that would write, the log's triggers and tables included, is refused. */
  async raw(sql: string, params: readonly (string | number | bigint | null)[] = []): Promise<unknown[]> {
    return this.reading(sql).all(...params);
  }
  rows(sql: string, params: readonly (string | number | bigint | null)[] = []): Iterable<unknown> {
    return this.reading(sql).iterate(...params);
  }
  private reading(sql: string): Statement<unknown[]> {
    // Refused before it is prepared: SQLite runs a PRAGMA while compiling it, so a check after prepare is too late.
    if (!/^\s*(SELECT|WITH)\b/i.test(sql) || /;\s*\S/.test(sql)) throw new RecordError('storage', 'raw SQL reads the record with one SELECT; it never writes it');
    let statement = this.reads.get(sql);
    if (statement) this.reads.delete(sql);
    else {
      statement = this.db.prepare(sql);
      if (!statement.readonly || !statement.reader) throw new RecordError('storage', 'raw SQL reads the record; it never writes it');
      if (this.reads.size >= READS_KEPT) this.reads.delete(this.reads.keys().next().value!);
    }
    // Most recently used last, so the oldest goes first.
    this.reads.set(sql, statement);
    return statement;
  }

  async startSlice(session: string): Promise<SliceEntry[]> {
    await this.settle();
    return startSlice(this.db, session);
  }

  async loadLearned(session: string): Promise<LearnedLoad> {
    await this.settle();
    return loadLearned(this.db, session);
  }

  async resolve(handle: string): Promise<Resolved | undefined> {
    await this.settle();
    return resolveHandle(this.db, this.options.evidence, this.transcripts, handle);
  }

  async transcript(session: string): Promise<Message[] | undefined> {
    await this.settle();
    const [row] = this.db.prepare('SELECT transcript FROM sessions WHERE id = ?').all(session) as { transcript: string | null }[];
    return row?.transcript ? placingTranscript(this.options.evidence, this.placing, row.transcript) : undefined;
  }

  indexTranscripts(): Promise<void> {
    this.indexing = this.indexing.catch(() => undefined).then(() => refreshIndex(this.db, { parts: (sha) => copyParts(this.options.evidence, sha), lines: (parts, from, lines) => copyLines(this.options.evidence!, this.options.readers ?? [], parts, from, lines) }, (work) => this.backend.commit(this.db, 'normal', work), () => this.closing !== undefined));
    return this.indexing;
  }

  async findMessages(terms: readonly (readonly string[])[], sessions?: readonly string[], selection?: MessageSelection): Promise<FoundMessage[]> {
    await this.settle();
    return findMessages(this.db, terms, sessions, (session) => this.transcript(session), selection);
  }

  async touched(file: string, cwd?: string): Promise<{ session: string; path: string }[]> {
    await this.settle();
    return touched(this.db, file, cwd);
  }

  async keep(connection: Connection, file: { bytes: Uint8Array; kind: string; source: string }): Promise<string> {
    if (!this.evidenceWriter) throw new RecordError('storage', 'the record was opened without an evidence store');
    const put = await this.evidenceWriter.put({ bytes: file.bytes, kind: file.kind, source: file.source, redaction: 'complete', license: { name: 'own', allows: [] } });
    if (put.status !== 'stored') throw new RecordError('storage', `the evidence store refused ${file.source}: ${put.reason}`);
    const ev = put.evidence;
    const ts = this.options.now();
    await this.append({ writer: 'core', actor: connection.actor, scope: connection.scope, ...(connection.project ? { project: connection.project } : {}) }, {
      v: 1, id: ulid(ts), kind: 'evidence.stored', ts,
      data: { sha256: ev.sha256, kind: ev.kind, type: ev.type, size: ev.size, origin: ev.origin, redaction: ev.redaction, license: ev.license.name, derived_from: [...ev.derivedFrom], step_times: [] },
    });
    return `ev:${ev.sha256}`;
  }

  rollBack(connection: Connection, what: { change: string } | { since: number }): Promise<string[]> {
    // Only you, through the app or the CLI, and the core roll back: the projection honors no one else's.
    if (!ROLLERS.has(connection.writer)) return Promise.reject(new RecordError('writer', `learn.rolled_back takes a change out of force only from the app, the CLI or the core, not ${connection.writer}`, { kind: 'learn.rolled_back' }));
    // One rollback at a time: each picks what is in force after the one before it committed, so none is compensated twice.
    const run = this.rolling.catch(() => undefined).then(() => this.rollBackNow(connection, what));
    this.rolling = run;
    return run;
  }
  private async rollBackNow(connection: Connection, what: { change: string } | { since: number }): Promise<string[]> {
    await this.settle();
    const rolled: string[] = [];
    for (const change of toRollBack(this.db, what)) {
      const ts = this.options.now();
      // The compensating change: the same target and scope, its diff inverted, naming the change it undoes.
      const diff = change.diff.split('\n').map((l) => (l.startsWith('+') ? `-${l.slice(1)}` : l.startsWith('-') ? `+${l.slice(1)}` : l)).join('\n');
      await this.append(connection, {
        v: /^(you|person:)/.test(change.scope) ? 2 : 1, id: ulid(ts), kind: 'learn.rolled_back', ts,
        data: { layer: change.layer, target: change.target, diff, evidence: [], scope: change.scope, replay: null, applied_by: 'you', supersedes: change.handle },
      });
      rolled.push(change.id);
    }
    if (process.env.DEEP_HUB_PLANT === 'rollback-deletes-events') {
      this.db.exec('DROP TRIGGER IF EXISTS events_no_delete');
      for (const id of rolled) this.db.prepare('DELETE FROM events WHERE id = ?').run(id);
      this.db.exec("CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'events is append-only: no DELETE'); END;");
    }
    return rolled;
  }

  async backup(path: string): Promise<void> {
    if (this.closing) throw new RecordError('closed', 'the record is closed');
    await this.db.backup(path);
  }

  async storage(): ReturnType<RecordStore['storage']> {
    if (this.closing) throw new RecordError('closed', 'the record is closed');
    const bytes = (file: string) => statSync(file, { throwIfNoEntry: false })?.size ?? 0;
    const free = Number(this.db.pragma('freelist_count', { simple: true })) * Number(this.db.pragma('page_size', { simple: true }));
    return { ledger_bytes: bytes(this.options.path), dead_bytes: free, wal_bytes: bytes(`${this.options.path}-wal`) };
  }

  async compact(): ReturnType<RecordStore['storage']> {
    if (this.closing) throw new RecordError('closed', 'the record is closed');
    if (this.window) this.flushNow();
    while (this.inFlight || this.queue.length || this.fulls.length || this.scheduled || this.flushing || this.waiting.length) await new Promise<void>((resolve) => setImmediate(resolve));
    const tip = () => JSON.stringify(this.db.prepare('SELECT count(*) AS n, (SELECT seq FROM events ORDER BY log_pos DESC LIMIT 1) AS seq FROM events').safeIntegers(true).get(), (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));
    const before = tip();
    this.db.pragma('wal_checkpoint(TRUNCATE)');
    this.db.exec('VACUUM');
    this.db.pragma('wal_checkpoint(TRUNCATE)');
    const after = tip();
    if (after !== before) throw new RecordError('storage', `the log read ${before} before compaction and ${after} after`);
    return this.storage();
  }

  /**
   * Closes a record put back from a backup as one after a power cut (#572): its state running and nothing durable,
   * so the next start judges every claim open in it INVALID, cause events lost, at `generation`; its next log
   * position at `next`, above any the replaced record handed out. It closes out of WAL mode, as one file any storage
   * opens; the record's own storage puts it back in WAL at its next open.
   */
  sealRestored(generation: number, next: number): void {
    const put = this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
    this.backend.commit(this.db, 'full', () => {
      put.run('generation', String(generation));
      put.run('state', 'running');
      put.run('durable', '0');
      put.run('log_block_end', String(next));
    });
    this.db.pragma('journal_mode = DELETE');
    this.backend.close(this.db);
  }

  /** Waits for every queued stream event to commit or be refused. */
  private async settle(): Promise<void> {
    if (this.window) this.flushNow();
    while (this.queue.length || this.fulls.length || this.scheduled || this.flushing) await new Promise<void>((resolve) => setImmediate(resolve));
  }

  /** A clean stop: no new appends, every one accepted committed or refused, the state recorded FULL. */
  close(): Promise<void> {
    this.closing ??= this.stop();
    return this.closing;
  }
  private async stop(): Promise<void> {
    await this.indexing.catch(() => undefined);
    while (this.inFlight || this.queue.length || this.fulls.length || this.scheduled || this.flushing || this.window) await new Promise<void>((resolve) => setImmediate(resolve));
    const lost = this.db.prepare('INSERT OR IGNORE INTO lost_sessions (session) VALUES (?)');
    const put = this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
    this.full(() => {
      for (const session of this.lost) lost.run(session);
      put.run('state', 'stopped');
      put.run('log_block_end', String(this.next));
    });
    this.backend.close(this.db);
  }
}

interface StoredRow {
  id: string; log_pos: bigint; v: bigint; ts: bigint; project_id: string | null; session_id: string | null; seq: bigint | null; agent: string | null;
  writer: string; actor: string; scope: string; kind: string; subject: string | null; data: string; evidence: string | null; hash: string; unverified: bigint; host: string | null;
}
function toEvent(row: StoredRow): Event {
  const event: Event = {
    v: Number(row.v), id: row.id, kind: row.kind, writer: row.writer, actor: row.actor, scope: row.scope, ts: Number(row.ts), log_pos: Number(row.log_pos),
    data: JSON.parse(row.data) as JsonValue, evidence: row.evidence ? (JSON.parse(row.evidence) as string[]) : [],
  };
  if (row.subject !== null) event.subject = row.subject;
  if (row.seq !== null) event.seq = row.seq;
  if (row.session_id !== null) event.session = row.session_id;
  if (row.project_id !== null) event.project = row.project_id;
  if (row.agent !== null) event.agent = row.agent;
  if (row.host !== null) event.host = row.host;
  if (row.unverified) event.unverified = true;
  return event;
}
/**
 * The record as a process other than the hub reads it (#63): one read-only connection, so it never writes the log,
 * its projections or its state, and runs beside the hub.
 */
export interface RecordReader {
  resolve(handle: string): Promise<Resolved | undefined>;
  /** A session's archived transcript, through its newest transcript.archived link; undefined for a session none links. */
  transcript(session: string): Promise<Message[] | undefined>;
  /** The sessions a transcript.archived event links, by ID. */
  archived(): Promise<string[]>;
  /** The same sessions with their agent, worktree and branch, and the SHA-256 of the newest transcript copy (#112). */
  sessions(): Promise<{ id: string; agent: string | null; worktree: string | null; branch: string | null; transcript: string }[]>;
  /** Handles `deep find` searches besides transcripts: your decisions in force, and evidence that is neither media, a transcript nor held out from a session (#3229). */
  findable(): Promise<string[]>;
  /** As RecordStore's: through the index the hub keeps, and each session it doesn't hold from its transcript (#1515). */
  findMessages(terms: readonly (readonly string[])[], sessions?: readonly string[], selection?: MessageSelection): Promise<FoundMessage[]>;
  touched(file: string, cwd?: string): Promise<{ session: string; path: string }[]>;
  raw(sql: string, params?: readonly (string | number | null)[]): Promise<unknown[]>;
  backup(path: string): Promise<void>;
  close(): void;
}
export function openRecordReader(options: { path: string; evidence?: EvidenceStore; readers?: readonly TranscriptReader[] }): RecordReader {
  const db = openReadOnly(options.path);
  const transcripts = new Transcripts(options.readers ?? []);
  return {
    resolve: (handle) => resolveHandle(db, options.evidence, transcripts, handle),
    transcript: (session) => sessionTranscript(db, options.evidence, transcripts, session),
    archived: async () => (db.prepare('SELECT id FROM sessions WHERE transcript IS NOT NULL ORDER BY id').all() as { id: string }[]).map((r) => r.id),
    sessions: async () => db.prepare('SELECT id, agent, worktree, branch, transcript FROM sessions WHERE transcript IS NOT NULL ORDER BY id').all() as Awaited<ReturnType<RecordReader['sessions']>>,
    findable: async () => [
      ...(db.prepare("SELECT id FROM decisions WHERE state = 'active' ORDER BY created, id").all() as { id: string }[]).map((r) => `decision:${r.id}`),
      ...(db.prepare("SELECT hash FROM evidence WHERE type NOT IN ('png', 'jpeg', 'mp4', 'webm') AND kind NOT IN ('transcript', 'transcript-copy', 'held-out') ORDER BY hash").all() as { hash: string }[]).map((r) => `ev:${r.hash}`),
    ],
    findMessages: (terms, sessions, selection) => findMessages(db, terms, sessions, (session) => sessionTranscript(db, options.evidence, transcripts, session), selection),
    touched: async (file, cwd) => touched(db, file, cwd),
    raw: async (sql, params = []) => db.prepare(sql).all(...params),
    backup: async (path) => { await db.backup(path); },
    close: () => db.close(),
  };
}

export async function openRecord(options: RecordOptions): Promise<RecordStore> {
  const storage = options.storage ?? fileStorage();
  if (!isBackend(storage)) throw new RecordError('storage', `storage ${storage.name} is not one the record can write through`);
  const record = new SqliteRecord(options, storage);
  // A projection remade with new columns is filled again from the log, before recovery reads the tables.
  if (record.stale || record.refold) await record.rebuildStale();
  record.start();
  return record;
}

/** Syncs a folder, so the names a rename put in it last. */
function syncFolder(dir: string): void {
  if (process.platform === 'win32') return;
  const fd = openSync(dir, 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** A backup made ready to put in place of the record: `put` swaps it in, `discard` drops it and leaves the record. */
export interface PreparedRestore { generation: number; put(): void; discard(): void }

export function newerSchema(path: string): number | undefined {
  if (!existsSync(path)) return undefined;
  const db = openReadOnly(path);
  try {
    const hasMeta = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'meta'").get() !== undefined;
    const schema = hasMeta ? Number((db.prepare("SELECT value FROM meta WHERE key = 'schema'").get() as { value: string } | undefined)?.value ?? SCHEMA_VERSION) : SCHEMA_VERSION;
    return schema > SCHEMA_VERSION ? schema : undefined;
  } finally {
    db.close();
  }
}

export type RestoreLoss = { kind: 'none' } | { kind: 'later'; events: number; newest?: number } | { kind: 'earlier' } | { kind: 'other'; events: number };
type Last = { id: string; log_pos: number } | undefined;
const lastOf = (db: Db): Last => db.prepare('SELECT id, log_pos FROM events ORDER BY log_pos DESC LIMIT 1').get() as Last;
const holds = (db: Db, e: NonNullable<Last>): boolean => db.prepare('SELECT 1 FROM events WHERE id = ? AND log_pos = ?').get(e.id, e.log_pos) !== undefined;
export function restoreLoss(from: string, to: string): RestoreLoss {
  if (!existsSync(to)) return { kind: 'none' };
  const hasEvents = (db: Db) => db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'events'").get() !== undefined;
  const made = [`${from}-wal`, `${from}-shm`].filter((f) => !existsSync(f));
  let backup: Db | undefined;
  try {
    try {
      backup = openReadOnly(from);
      if (!hasEvents(backup)) throw new RecordError('storage', `${from} isn't a DeepBuild record: it holds no events table`);
    } catch (error) {
      throw error instanceof RecordError ? error : new RecordError('storage', `the backup at ${from} can't be read (${error instanceof Error ? error.message : String(error)})`);
    }
    const last = lastOf(backup);
    try {
      const record = openReadOnly(to);
      try {
        if (!hasEvents(record)) return { kind: 'none' };
        if (last && !holds(record, last)) {
          const theirs = lastOf(record);
          if (theirs && holds(backup, theirs)) return { kind: 'earlier' };
          return { kind: 'other', events: Number((record.prepare('SELECT count(*) AS n FROM events').get() as { n: number }).n) };
        }
        const after = last?.log_pos ?? 0;
        const past = Number((record.prepare('SELECT count(*) AS n FROM events WHERE log_pos > ?').get(after) as { n: number }).n);
        const newest = record.prepare('SELECT ts FROM events WHERE log_pos > ? ORDER BY log_pos DESC LIMIT 1').get(after) as { ts: number } | undefined;
        return { kind: 'later', events: past, ...(newest ? { newest: Number(newest.ts) } : {}) };
      } finally {
        record.close();
      }
    } catch (error) {
      throw new RecordError('storage', `the record at ${to} can't be read (${error instanceof Error ? error.message : String(error)}): move it aside, then restore again`);
    }
  } finally {
    backup?.close();
    for (const f of made) rmSync(f, { force: true });
  }
}

const readied = (to: string, tmp: string, generation: number, discard: () => void): PreparedRestore => ({
  generation,
  put() {
    for (const f of [`${to}-wal`, `${to}-shm`]) rmSync(f, { force: true });
    renameSync(tmp, to);
    syncFolder(dirname(to));
  },
  discard,
});

export function resumeRestore(to: string): PreparedRestore {
  const tmp = `${to}.restoring`;
  const discard = () => { for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`]) rmSync(f, { force: true }); };
  if (existsSync(tmp)) return readied(to, tmp, metaOf(tmp).generation, discard);
  return { generation: metaOf(to).generation, put() {}, discard() {} };
}

/**
 * Readies the backup at `from` to take the place of the record at `to` (#572), with the hub stopped and its lock held:
 * the copy checked whole, every projection rebuilt from its log, the generation raised above the backup's and the
 * replaced record's, and log positions kept above any the replaced record handed out. It counts as a record after a
 * power cut, so the next start judges each claim open in it INVALID. Nothing of `to` changes before `put`, and the
 * backup's files are only read.
 */
export async function prepareRestore(from: string, to: string): Promise<PreparedRestore> {
  const tmp = `${to}.restoring`;
  const discard = () => { for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`]) rmSync(f, { force: true }); };
  discard();
  try {
    let replaced = { generation: 0, next: 1 };
    if (existsSync(to)) {
      try {
        // A crashed hub leaves its last commits in the WAL, which `put` drops: into the file with them first, so a
        // rerun after a cut inside `put` still reads every log position handed out.
        const replacedDb = new Database(to, { fileMustExist: true });
        try {
          replacedDb.pragma('wal_checkpoint(TRUNCATE)');
        } finally {
          replacedDb.close();
        }
        replaced = metaOf(to);
      } catch (error) {
        throw new RecordError('storage', `the record at ${to} can't be read (${error instanceof Error ? error.message : String(error)}), so its generation is unknown: move it aside, then restore again`);
      }
    }
    copyFileSync(from, tmp);
    if (existsSync(`${from}-wal`)) copyFileSync(`${from}-wal`, `${tmp}-wal`);
    const check = new Database(tmp, { fileMustExist: true });
    try {
      const said = (check.pragma('integrity_check') as { integrity_check: string }[]).map((r) => r.integrity_check).join('; ');
      if (said !== 'ok') throw new RecordError('storage', `the backup at ${from} fails PRAGMA integrity_check: ${said.slice(0, 600)}`);
      // A healthy database that isn't a record would open as a new, empty one in its place.
      const tables = check.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table' AND name IN ('meta', 'events')").get() as { n: number };
      if (tables.n !== 2) throw new RecordError('storage', `${from} isn't a DeepBuild record: it holds no meta and events tables`);
    } finally {
      check.close();
    }
    const copy = metaOf(tmp);
    const generation = Math.max(copy.generation, replaced.generation) + 1;
    const record = new SqliteRecord({ path: tmp, now: Date.now }, fileStorage());
    await record.rebuild();
    record.sealRestored(generation, Math.max(copy.next, replaced.next));
    return readied(to, tmp, generation, discard);
  } catch (error) {
    discard();
    throw error;
  }
}
