// What crosses the socket and the threads: every socket line is one JSON object with `v`, and every refusal
// is error@3's shape. Shared by the main thread, the parser workers and the core.
import { execFile } from 'node:child_process';
import { ulid as eventId } from '@deepbuild/record/ids';
export { ulidTime } from '@deepbuild/record/ids';

export const VERSION = 1;
export const MAX_LINE = 64 << 20;
/** The features the hub lists in its hello; a client turns off any of its own the hub doesn't list. */
export const FEATURES: readonly string[] = [
  // Every method the app calls (#41): crates/deep-app/src/hub.rs NEEDS checks this hello against them.
  'inbox.read', 'stream.subscribe', 'events.read', 'notifications.report', 'app.focus', 'views.shown', 'views.hidden', 'row.read', 'canvas.drawn', 'canvas.user', 'find.read',
  'device.pair', 'ask.answer', 'ask.undo', 'ask.confirm', 'ask.later', 'ask.hand_on', 'ask.card', 'views.installed', 'command.run', 'agents.read',
  'session.pause', 'session.rename', 'signin.open', 'box.say', 'box.read', 'session.note', 'doctor.fix', 'card.used', 'memory.list', 'numbers.read', 'view.crashed', 'agents.subscribe', 'terminal.subscribe',
  // A hub that restarts on the token alone and asks the OS inside itself before a stop (#1865): the CLI's stop reads it.
  'hub.restart',
];
/** The hub's contract version, "major.minor": a client needing a newer one shows the hub as older (compat.ts). */
export const CONTRACT = '1.0';
/** Whether two contracts, each major.minor, are a major apart: neither side then reads the other's lines (design: Version skew). */
export const majorsApart = (a: string | null | undefined, b: string | null | undefined): boolean => Boolean(a && b && a.split('.')[0] !== b.split('.')[0]);
/** A host's deep-hook a contract major apart from the hub (#999), in the words its sessions' rows and `deep doctor` say, naming both. */
export const outsideContract = (host: string, hookVersion: string | null, hookContract: string, hubVersion: string | null, hubContract: string): string =>
  `${host}'s deep-hook ${hookVersion ?? 'of no version it reports'} speaks contract ${hookContract} and the hub ${hubVersion ?? ''} speaks contract ${hubContract}, a major apart, so its hooks send the hub nothing`.replace('  ', ' ');
/** The contract a hub says it speaks: the planted hub of #1334 speaks one a major ahead and #999's one a minor ahead, so every deep-hook is the older side, outside the contract or within it. */
export function contractOf(plant: string | undefined): string {
  const [major, minor] = CONTRACT.split('.').map(Number) as [number, number];
  return plant === 'contract-major-ahead' ? `${major + 1}.0` : plant === 'contract-minor-ahead' ? `${major}.${minor + 1}` : CONTRACT;
}
/** What a stream subscribe asks for (#1575): one session's events, or the list's rows; with none, every event, as the app subscribes. */
export type Scope = { kind: 'session'; session: string } | { kind: 'list' };

type Next = { tool: string; example_args: Record<string, unknown> } | { code_page: string };
/**
 * error@5: one refusal. `missing_field` carries the tool's input schema; `not_ready` what loaded of the total and when to
 * call again (#1415).
 */
export interface Refusal {
  code: string; retryable: boolean; remediation: string; path: string; actual: string; evidence: string[];
  schema?: Record<string, unknown>; loaded?: number; total?: number; retry_after_ms?: number; next?: Next;
}
const actualText = (actual: unknown): string => (typeof actual === 'string' ? actual : actual === undefined ? '' : JSON.stringify(actual) ?? String(actual));
export const nextBlock = (next: Next) => ({ type: 'resource', resource: { uri: 'deep://next', mimeType: 'application/json', text: JSON.stringify({ next }) } });
export const refusedLine = (id: unknown, { next, ...error }: Refusal) => ({ id, error, ...(next ? { next } : {}) });
export function refusal(code: string, path: string, remediation: string, actual: unknown = '', retryable = false, next?: Next): Refusal {
  return { code, retryable, remediation, path, actual: actualText(actual).slice(0, 8192), evidence: [], ...(next ? { next } : {}) };
}
/**
 * A refusal thrown through the core or the server, carried to the reply line as is. `whole` is the refused value
 * before the cut, for a reply to an agent, whose `actual` is scrubbed whole before it is cut.
 */
export class Refused extends Error {
  constructor(readonly refusal: Refusal, readonly whole?: string) {
    super(refusal.remediation);
  }
}
/** A refusal that keeps the whole refused value beside the cut one. */
export const refuse = (code: string, path: string, remediation: string, actual: unknown = '', retryable = false, next?: Next): Refused =>
  new Refused(refusal(code, path, remediation, actual, retryable, next), actualText(actual));

/** The settled asks or sessions one page of a list read holds, newest first, after every open one (#1576). */
export const SETTLED_PAGE = 25;
/**
 * A read's `next` (#1576): where the last item its page held stands (when it settled, or its log_pos) and its ID; the
 * read's `page` takes it back.
 */
export const cursorOf = (at: number, id: string): string => `${at}:${id}`;
export function cursorAt(page: unknown): { at: number; id: string } {
  const m = typeof page === 'string' ? /^(\d+):(.+)$/.exec(page) : null;
  if (!m) throw new Refused(refusal('pattern', '/params/page', 'Read the next page with the `next` the read before gave.', page));
  return { at: Number(m[1]), id: m[2]! };
}

/** One socket line: the object with the protocol version first; a bigint (a seq) is written as its decimal string. */
export const line = (o: object): string => `${JSON.stringify({ v: VERSION, ...o }, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v))}\n`;

/**
 * A process's start time, as `ps -o lstart=` prints it: how a process is told apart from a reused PID.
 * Undefined when it can't be read.
 */
export const startOf = (pid: number): Promise<string | undefined> => new Promise((done) => {
  try {
    if (process.platform === 'win32') {
      void import('@deepbuild/supervisor').then(({ HELPER }) => execFile(HELPER, ['procs', String(pid)], { windowsHide: true }, (error, stdout) => done(error ? undefined : stdout.trim().split(/\s+/)[3])), () => done(undefined));
      return;
    }
    execFile('ps', ['-o', 'lstart=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' } }, (error, stdout) => done(error ? undefined : stdout.trim() || undefined));
  } catch {
    done(undefined);
  }
});
export const thisProcess = async (): Promise<{ pid: number; start: string }> => ({ pid: process.pid, start: (await startOf(process.pid)) ?? '' });

/** Preserve the hook clock's normalization, then use the database-free event-ID entry. */
export function ulid(ms: number, hex = process.getBuiltinModule('node:crypto').randomBytes(10).toString('hex')): string {
  return eventId(Math.max(0, Math.floor(ms)), hex);
}
/** A ULID at `ms` whose random part is a hash of `key`, so the same source always gets the same ID and the record holds it once. */
export const derivedId = (ms: number, key: string): string => ulid(ms, process.getBuiltinModule('node:crypto').createHash('sha256').update(key).digest('hex').slice(0, 20));

/** An event a hook request maps to, its data held to its kind's catalogue fields; the core fills the counters. */
export interface Draft { kind: string; v: number; id: string; ts: number; seq?: string; subject?: string; data: Record<string, unknown>; fill?: 'msg' | 'turn' | 'loads'; queued?: boolean }
/** What a provider's facts say of the mode a turn started in (#3429): the reading, and its code. */
export interface ModeRead { code: ModeCode; reading: string }

/** What the parser read of a hook request that the core needs to check and bind it. */
export interface HookMeta {
  /** A Claude Code network stop's try of the host its API calls go to (#85), made before it queues. */
  network?: { host: string; reached: boolean };
  /** The session this one replaced in the same process, where its agent says. */
  parent?: string;
  id: string;
  /** The hook's original nanosecond stamp, shared by event and reply ownership classification. */
  seq?: string;
  agent: string;
  event: string;
  session: string;
  cwd: string;
  transcript: string;
  pid: number;
  ppid: number;
  /** A tool hook's tool_use_id: the transcript's tool calls a hook reached the hub for. */
  toolUse?: string;
  /** For a PreToolUse of a deep_* tool: the tool, and the RFC 8785 digest of its input, which a deep mcp call binds by. */
  stamp?: { tool: string; digest: string };
  /** The guard entries in rules.json the call matched, by name, as deep-hook read them. */
  matched: string[];
  /** What deep-hook read of the call for a matched entry, by name, shown with that entry's denial. */
  notes?: Record<string, string>;
  /** What the hub stages before the call runs, by the entry that matched it: the folders a delete whose reach can't be worked out names (#347), the paths a discard of tracked edits reaches, the stash a drop names (#1294). */
  stage?: Record<string, string[]>;
  /** The heavy.command@1 entry a shell call matched in deep-hook (#1015): the hub runs it under `deep lease` with its kinds. */
  heavy?: { name: string; kinds: string[]; form: string };
  head?: { sha: string; branch: string | null };
  reach?: { writes: string[]; known: boolean };
  /** A spooled call deep-hook let through because the hub was late, and the guard entries it matched. */
  late?: { matched: string[] };
  /** Only the writer-from-payload plant reads it. */
  payloadWriter?: string;
  /** The person whose credential the hook's connection presented (#1337), set by the event loop alone; none for the owner. */
  person?: string;
  /** Only the actor-from-payload plant reads it. */
  payloadActor?: string;
  /** The host whose forwarded socket the hook came over (#999), set by the event loop alone; none for this machine. */
  host?: string;
  machine?: string;
  /** Why the adapter can't read this patch's paths, so its PreToolUse is denied before it runs (#39). */
  denied?: string;
  prUnchecked?: string;
  /** Set by the server on a PreToolUse its guard entries blocked: the entries, by name, for a PostToolUse that shows it ran anyway (#1033). */
  blockedBy?: string[];
  /** What a hook said beside its turn, for the core to append as a session.reading (#39). */
  reading?: string;
  /** The reading's code (#1456): what it is, which its session's state reads. */
  readingCode?: ReadingCode;
  /** The hook ends a turn you interrupted, its facts' turn.interrupted (#39, #3430): no stop, no claim. */
  interrupted?: boolean;
  /** A reading naming a payload value the facts don't list (#3430), for the core to record the hook unverified. */
  unlisted?: string;
  drift?: { version: string; lacks: Record<string, string>; watched?: boolean };
  /** A caller name the payload's own fields contradict, for the core to append once per session as a reading (#993). */
  caller?: string;
  /** Set by the server on a hook whose agent's hook program the last check found can't run (#993): its gates watch-only. */
  cantRun?: boolean;
  /**
   * Set by the server on a PreToolUse (#344): an edited rule file's rules before the call ran, for the core to compare
   * after the call.
   */
  rulesBefore?: { file: string; scope: string; rules: string[] }[];
  /** A shell call's command line; only the matches-text plant reads it. */
  command?: string;
  inbox?: string;
  /** The agent version the session's transcript names; unset until it holds an entry. */
  version?: string;
  /** Set for a session on a version its facts don't cover: recorded unverified, its holds and every block but the floor watch-only (#1501). */
  watchOnly?: boolean;
  /**
   * A line from paseo's plugin (#55): the agent's provider and paseo's own agent ID, the token its DeepBuild MCP server
   * binds by, a permission request's ID and kind, an answer's source; for a provider the facts don't cover, what
   * they lack; and, at a turn's start of a provider the plugin gates, what its facts say of the mode it starts in (#3429).
   */
  paseo?: { provider: string; agent: string; bind: string; request?: string; kind?: string; behavior?: string; from?: string; lacks?: string; mode?: ModeRead };
  /**
   * What the core joins to the transcript or reads loop facts from: the payload's prompt ID, prompt, error and
   * subagent, a stop's last message, Codex's turn, and a FileChanged hook's path.
   */
  fields?: { prompt_id?: string; prompt?: string; error?: string; agent_id?: string; source?: string; last_assistant_message?: string; turn_id?: string; file_path?: string; session_title?: string; model?: string };
  /**
   * A tool call's own fields, for a PreToolUse, a PermissionRequest or a PostToolUse (#23): the session's permission
   * mode, the tool, its input, and the options the agent offers in its own permission dialog.
   */
  call?: { mode: string; tool: string; input: Record<string, unknown>; suggestions: unknown[] };
  /**
   * The hunks an edit's PostToolUse reports (#352): one per run of changed lines, its context and its common head and
   * tail taken off, in order down the file. Numbers only: no line's text leaves the parser.
   */
  hunks?: Hunk[];
  /** The pull request a `gh pr create` call opened, from its PostToolUse's response (#83). */
  pr?: string;
  /** A shell call that ran, with what it printed, read against the repo's outside resources (#342). */
  ran?: { command: string; stdout: string };
  /** All a shell call printed, its stdout, stderr and error, failed or not: what a started session's sandbox refused (#1330). */
  printed?: string;
  /**
   * A loop fact the call carries (#29): a wake-up or cron job scheduled, one cancelled, a background subagent or
   * command (#907) started, by its call, or a monitor's watch armed or stopped, by its ID (#997).
   */
  loop?: { scheduled: number | null } | { cron: string; due: number | null; recurring: boolean } | { cancelled: string } | { background: 'subagent' | 'command'; call: string; what: string }
    | { monitor: string; what: string; command: string; timeout: number | null } | { stopped: string };
}
export type HookRef = Pick<HookMeta, 'session' | 'id' | 'event'>;
/** One run of an edit's changed lines (#352): where it starts once the runs above it are applied, the lines it removes and adds there, and the new lines it changed. */
export interface Hunk { oldStart: number; oldLines: number; newLines: number; changed: number[] }
/** The effect classes no "proceed" covers (#321). */
export const AUTHORITY = new Set(['push', 'merge', 'dispatch', 'send', 'delete']);
/** What the event loop hands the core of a PreToolUse it holds for the gate: the call as a person reads it, its effect classes and MCP tool. */
/**
 * A PreToolUse held for the core: its label, the effect classes that need your authority, an MCP tool, and the
 * classes a standing rule decides (#23) with the shell command they're read from.
 */
/** The prefix of Claude in Chrome's tools, whose steps act in your own Chrome (#332). */
export const CHROME = 'mcp__claude-in-chrome__';
/** The prefixes of the agent's tools whose steps act on a screen or in your own browser (#332). */
export const SCREEN_TOOLS = ['mcp__computer-use__', 'mcp__remote-devices__computer_', CHROME];
/** What a destructive call reaches; each is null when the line names one nobody can know. */
export interface StageReach {
  /** The folders a delete whose reach can't be worked out names (#347). */
  folders?: string[] | null;
  /** What a delete whose reach is known reaches past its worktree, or the folder a `git clean` that deletes works in (#1507). */
  past?: string[] | null;
  /** The paths under which a command discards tracked edits (#1294). */
  edits?: string[] | null;
  /** The stash a drop names: the folder it works in, then the entry, or no entry for all of them (#1294). */
  stash?: string[] | null;
}
export interface Gated {
  label: string; classes: string[]; mcp?: { server: string; tool: string; source?: string }; decided?: string[]; command?: string;
  /** The push, PR and merge defaults this call meets (#84), each with what it does; `merge` is what a merge names. */
  named?: { rule: string; effect: 'push' | 'pr' | 'merge' | 'commit' | 'split' | 'send' | 'delete' | 'close' }[];
  merge?: { head?: string; pr?: string; auto?: boolean; disable?: boolean; blind?: boolean };
  /** A question card's questions (#84), sorted as a stop's question is. */
  card?: Record<string, unknown>[];
  /** A computer-use step: allowed only on what its session leases (#332). */
  screen?: boolean;
  /** What is staged before it runs (#347, #1294). */
  stage?: StageReach;
  /** A `gh pr create` (#322): its body's `Closes #n` is checked against the issue's task before it runs. */
  pr?: boolean;
  /** A call in a session whose cut-off turn started a send with no recorded end (#85): checked against it first. */
  resend?: boolean;
  writes?: { writes: string[]; known: boolean };
  forced?: string[];
  asks?: { rule: string; words: string; source: 'effect.dispatch' | 'production.write' | 'workflow.cost'; target: string; question: string; local?: { command: string; words: string } }[];
}
/**
 * How long the hub holds a call it stages (#347): under Claude Code's 60 s PreToolUse timeout with room for the reply,
 * so the stage or the ask comes before the agent runs the call anyway. The seconds ceiling is held below it.
 */
export const STAGE_HOLD_MS = 45_000;
/**
 * What a PreToolUse's paths meet of your rules (#344), read on the parser's thread: the scoped rules that cover them,
 * and an edited rule file's rules before the call runs.
 */
export interface Scoped { rules: { id: string; scope: string; file: string; text: string; path: string }[]; before: { file: string; scope: string; rules: string[] }[] }
/** A parser's answer for one line. */
export type Parsed =
  | { kind: 'control'; value: Record<string, unknown> }
  | { kind: 'hook'; drafts: Draft[]; meta: HookMeta; scoped?: Scoped }
  | { kind: 'refused'; id: string | null; error: Refusal };

import type { Plant } from './plant.js';
import type { ModeCode, ReadingCode } from './reading-codes.js';
export { activePlant, plantOf, type Plant } from './plant.js';

/**
 * An error signature: the same for the same failure in any session. IDs, hex runs, numbers past three digits and the
 * session's own folder are taken out of the text first, so it names the failure, never the session or the call.
 */
export function signature(what: string, text: string, cwd = ''): string {
  let plain = cwd ? text.replaceAll(cwd, '<cwd>') : text;
  plain = plain.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>').replace(/\b(toolu|msg|req)_[0-9A-Za-z]+/g, '<id>')
    .replace(/\b[0-9a-f]{8,}\b/gi, '<hex>').replace(/\d{4,}/g, '<n>');
  return `sig:${process.getBuiltinModule('node:crypto').createHash('sha256').update(`${what}\0${plain}`).digest('hex').slice(0, 16)}`;
}

/** What the agent gets of the extensions' joined tool.before reply (#350): their denies and their context blocks. */
export interface ExtensionReply { denies: { extension: string; reason: string }[]; context: { extension: string; text: string }[] }
/** How long each extension's tool.before handler has to reply; past it, it is recorded as failed and its reply dropped. */
export const EXTENSION_HOOK_MS = 500;
/**
 * The hold the hub acknowledges for a hook some extension handles: the handlers' deadline, the host's grace for the
 * trip back, and room for the core's answer to cross to the socket. A reply past it is the hook's fail-open one.
 */
export const EXTENSION_HOLD_MS = EXTENSION_HOOK_MS + 500;

/** The test VFS's settings, from DEEP_HUB_TEST_VFS. */
export interface VfsSettings { points?: string; cutAfter?: number; syncDelayMs?: number; refuse?: string; /** Cut right after the nth point of one kind (#148). */ cutAt?: { kind: string; nth: number } }

/** What the core is started with, in its worker or inline. */
export interface CoreOptions {
  root: string;
  /** The hub's clock at start and the real time it was read, so the clock moves with real time from a test's start. */
  clock: { start: number; real: number };
  /** The values the hub holds: every text it keeps is scrubbed of them. */
  held: string[];
  plant?: Plant;
  vfs?: VfsSettings;
  /** Safe mode, from `deep hub run --safe`: the extension host loads no extension. */
  safe?: boolean;
  /** A module whose default export takes the local host and returns the host@1 the hub uses instead, from DEEP_HUB_TEST_HOST; only tests set it. */
  host?: string;
  /** The term of every lease the hub grants, from DEEP_HUB_TEST_LEASE_MS; only tests set it. */
  leaseMs?: number;
  triple?: string;
  /** Where the hub kills itself in a stack process's start, from DEEP_HUB_TEST_CRASH; only tests set it. */
  crash?: 'start-recorded' | 'spawned';
  /** The file that stands for the OS confirming you, from DEEP_HUB_TEST_CONFIRM; only tests set it. */
  confirm?: string;
  /** The program run in pkcheck's place, from DEEP_HUB_TEST_POLKIT; only tests set it. */
  polkit?: string;
  hello?: string;
  /** A module whose default export returns the index@1 fill deep_search reads the wiki through, from DEEP_HUB_TEST_INDEX; only tests set it. */
  index?: string;
  /** The forge's REST API the archive copies CI runs from, from DEEP_HUB_TEST_FORGE; only tests set it. */
  forge?: string;
  /** The package registry a dependency's reading is read from in place of the public ones, from DEEP_HUB_TEST_REGISTRY; only tests set it (#1509). */
  registry?: string;
  /** The planted sorter, from DEEP_HUB_TEST_SORTER: JSON, or a file's absolute path holding it (its rule, and "answer": "proceed" for every question or the questions it answers "proceed"), else the rule for every question; only tests set it. */
  sorter?: string;
  /** The definitions handed to the kernel, from DEEP_HUB_TEST_DRAFTS: by a prompt's text or a work item's ID; only tests set it. */
  drafts?: string;
  /** The changes you accepted, a file named by DEEP_HUB_TEST_ACCEPTED: by repo, kind, base and commit; only tests set it (#324). */
  accepted?: string;
  /** The test work source's work.item@1 readings, from DEEP_HUB_TEST_WORK; only tests set it. */
  work?: string;
  /** Paid checks' prices and their runs' cost readings, a file named by DEEP_HUB_TEST_PRICES; only tests set it (#325). */
  prices?: string;
  /** The GitHub API's recorded answers, a file named by DEEP_HUB_TEST_GITHUB; only tests set it (#322). */
  github?: string;
  /** A file of runs for the background job `test` (#909), from DEEP_HUB_TEST_FAIL_JOB: a line `fail` throws, `ok` passes; only tests set it. */
  failJob?: string;
  /** A JSON file of release entries `[{ id, version, digest }]` the extension host loads in the hub, from DEEP_HUB_TEST_RELEASE; only tests set it (#2402). */
  release?: string;
}

export const DRIFT_WORDS: Record<string, (field: string, at: string) => string> = {
  missing_field: (field, at) => `lacks ${field}, which every payload its facts record for ${at} carries`,
  wrong_type: (field, at) => `carries ${field} as a type no payload its facts record for ${at} has`,
  unknown_event: (field, at) => `names in ${field} an event its facts don't list for ${at}`,
};

export class PayloadDrifts {
  private readonly lacking = new Set<string>();
  private readonly told = new Set<string>();
  private readonly pending = new Map<string, string[]>();
  private readonly named = new Map<string, string>();
  private readonly marked = new Set<string>();
  private readonly judged = new Set<string>();
  private readonly driftedUnread = new Map<string, string>();

  settle(meta: HookMeta, heard?: { version?: string; covered?: boolean }): void {
    const lacks = Object.keys(meta.drift?.lacks ?? {}).length > 0, version = heard && (heard.version || !lacks) ? (heard.covered ? heard.version : undefined) : meta.version ?? meta.drift?.version;
    if (meta.event === 'SessionStart' && meta.session) this.driftedUnread.delete(meta.session);
    const waiting = heard && !heard.version && meta.session ? meta.session : undefined, drifted = meta.session && this.driftedUnread.get(meta.session);
    if (drifted && !lacks) return void Object.assign(meta, { drift: { version: drifted, lacks: {}, watched: true }, watchOnly: true });
    if (waiting && !lacks && meta.drift) return void (meta.drift = { version: meta.drift.version, lacks: {}, watched: false });
    if (!meta.drift || !version) return void delete meta.drift;
    if (waiting && lacks) this.driftedUnread.set(waiting, version);
    const at = `${meta.agent}\0${version}`;
    if (Object.keys(meta.drift.lacks).length) this.lacking.add(at);
    meta.drift = { ...meta.drift, version, watched: this.lacking.has(at) };
    if (meta.drift.watched) meta.watchOnly = true;
  }

  drifted(meta: HookMeta, replayed: boolean): boolean {
    if (meta.event === 'SessionStart' && meta.session && !replayed) {
      this.judged.delete(meta.session);
      for (const key of this.marked) if (key.startsWith(`${meta.session}\0`)) this.marked.delete(key);
    }
    const drifted = Boolean(meta.drift && (meta.drift.watched || Object.keys(meta.drift.lacks).length));
    if (drifted) meta.watchOnly = true;
    return drifted;
  }

  watched(meta: HookMeta): { version: string; field?: string } | undefined {
    if (!meta.drift) return undefined;
    const at = `${meta.agent}\0${meta.drift.version}`;
    const field = Object.keys(meta.drift.lacks)[0];
    if (field && !this.named.has(at)) this.named.set(at, field);
    if (!meta.session || this.marked.has(`${meta.session}\0${at}`)) return undefined;
    this.marked.add(`${meta.session}\0${at}`);
    return { version: meta.drift.version, ...(this.named.has(at) ? { field: this.named.get(at)! } : {}) };
  }

  verified(meta: HookMeta, verified: boolean): boolean {
    if (!meta.session || !meta.drift || this.judged.has(meta.session)) return false;
    const drifts = meta.drift.watched === true || Object.keys(meta.drift.lacks).length > 0;
    if (!drifts && (!verified || meta.drift.watched === undefined)) return false;
    this.judged.add(meta.session);
    return !drifts;
  }

  readings(meta: HookMeta): (readonly [text: string, hook: string | undefined, code: ReadingCode])[] {
    const unlisted = meta.unlisted && meta.session ? [[meta.unlisted, meta.id, 'other'] as const] : [];
    if (!meta.drift || !(meta.drift.watched || Object.keys(meta.drift.lacks).length)) return unlisted;
    const { version, lacks } = meta.drift;
    const at = `${meta.agent}\0${version}`, by = `${meta.agent} ${version}`;
    const floor = 'its fail_closed guard entries deny as they do with the hub stopped';
    const sent = Object.entries(lacks).filter(([field]) => !this.told.has(`${meta.session}\0${at}\0${field}`));
    for (const [field] of sent) this.told.add(`${meta.session}\0${at}\0${field}`);
    if (!meta.session) {
      this.pending.set(at, [...(this.pending.get(at) ?? []), ...sent.map(([field, code]) => `A ${by} ${meta.event} hook with no session ${DRIFT_WORDS[code]!(field, by)}: this session's events are recorded unverified, and its holds and every block but the floor are watch-only. The floor still holds: ${floor}.`)]);
      return unlisted;
    }
    const said = sent.map(([field, code]) => `This ${meta.event} hook ${DRIFT_WORDS[code]!(field, by)}: it is recorded unverified, and ${by}'s holds and every block but the floor are watch-only. The floor still holds: ${floor}.`);
    const handed = this.pending.get(at) ?? [];
    this.pending.delete(at);
    const first = !this.told.has(`${meta.session}\0${at}`);
    this.told.add(`${meta.session}\0${at}`);
    const watched = said.length || handed.length || !first ? [] : [`${by}'s payloads differ from the ones its facts record, so this session's events are recorded unverified, and its holds and every block but the floor are watch-only until its facts read the new shape. The floor still holds: ${floor}.`];
    return [...unlisted, ...[...said, ...handed, ...watched].map((text) => [text, undefined, 'watch_only'] as const)];
  }
}
