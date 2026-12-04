// The hub on its socket (#16): one process per user, listening on <root>/hub.sock, mode 0600, and on no network
// port. The event loop only reads lines, acknowledges, routes and writes replies: parser workers parse and scrub
// each line, and the core, in a worker of its own, owns the record. Every connection takes one role from the
// credential it presents in its first line, and every event takes its writer from that role.
import { RECORD_FLOOR, recordRoom } from './disk.js';
import { execFileSync } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import net from 'node:net';
import type tls from 'node:tls';
import { basename, dirname, join } from 'node:path';
import type { HookRequestLine } from '@deepbuild/adapters';
import { writerGeneration } from '@deepbuild/record/meta';
import { claudeSettings, readJson, relations, HOLD_MARGIN_MS, STOP_HOLD_MS, type Relation } from './claude-settings.js';
import { stopTimeoutS } from './codex-settings.js';
import { Conn, type Role } from './connection.js';
import { contractAdapter, rpcTable, type DeprecatedNotice } from './contracts.js';
import { coreInline, coreWorker, type CoreLink } from './core-link.js';
import { prCommands } from './pr-commands.js';
import { adapterOf, FOREIGN, registry, takesContext } from './socket-adapters.js';
import { agentReply, allowReply, contextParts, coreReplyLine, EMPTY_REPLY, heavyReply, withWaits } from './hook-replies.js';
import { takeLock, type Lock } from './lock.js';
import { FileWatch } from './file-watch.js';
import { reaches } from './memory.js';
import { ASKING, asksOf } from './rule-asks.js';
import { handleOf as ruleHandle, noticeText } from './rules.js';
import { listenOnlyToYou } from './local-socket.js';
import { dropTestSettings, endpoint, installedRoot, real, repoOf, rootOf, type Root } from './paths.js';
import { shedStartup } from './settle.js';
import { processHealth } from './process-health.js';
import { ProcessVersions } from './process-versions.js';
import { replay } from './replay.js';
import { Waits, type HookSeen, type OpenCall, type Restored } from './waits.js';
import { waiterHello } from './waiter-hello.js';
import { People } from './people.js';
import { McpGateway } from './gateway.js';
import type { GatewayScope } from './gateway-tokens.js';
import { identityAt, idOf, type Identity } from './identity.js';
import { plantedStart } from './plant.js';
import { toolList } from './tools.js';
import { gatesOff } from './watch.js';
import { HostLinks } from './host-link.js';
import { AUTHORITY, contractOf, EXTENSION_HOLD_MS, FEATURES, line, plantOf, refuse, refusal, Refused, refusedLine, STAGE_HOLD_MS, ulid, VERSION, type CoreOptions, type Draft, type ExtensionReply, type Gated, type HookMeta, type Parsed, type Plant, type Refusal, type Scope, type Scoped, SCREEN_TOOLS, type StageReach, type VfsSettings } from './wire.js';
import { isRecord as isObj } from '@deepbuild/contracts/json';
import { disk, testVfs, writeSynced } from './vfs.js';
import { endPromotion, type Notice, settlePromotion, versionsOf } from './promotion.js';
import { restoreShippedEntries, writeHookTables } from './guards.js';
import { ASKED, CLOSE_AFTER_PASS, mayBreakForm, ONE_PR } from './rule-drafts.js';
import { budgetFile, readBudget, spend, spentWhy } from './restart-budget.js';
import { parserInline, parserPool, type Parsers } from './parser-pool.js';

/** How often the hub checks that its lock file is still the one it holds (#909): the design says at least once a minute. */
const MAX_LINE = 64 << 20;
/**
 * A consumer more than this many frames behind is cut off with fell_behind, never dropped silently (#34): the
 * socket holds at most this many of its frames, and one that takes none of them for STALL_MS while more wait is cut.
 * Bytes count too (#1575): one frame can be as large as an event, so the socket holds at most BEHIND_BYTES of them.
 */
const BEHIND = 10_000;
const BEHIND_BYTES = 8 << 20;
/** A restart's exit (#1865): not 0 to launchd (KeepAlive's SuccessfulExit false) and forced to restart by systemd (RestartForceExitStatus), so the login service starts the hub again. */
const RESTART_EXIT = 75;
/** How long a hub stays up before a restart (#1865): past launchd's 10 s throttle and systemd's 10 s start-limit window. */
const RESTART_AFTER_MS = 15_000;
const STALL_MS = 100;

/** Which roles may call each method. A hook connection may only send its one request. */
const ALLOWED = new Map<string, readonly Role[]>([
  // A promotion (#1334): the drain, the health check's fixture claim and the rollback's one notice.
  ['hub.drain', ['cli']], ['hub.check', ['cli']], ['build.rolled_back', ['cli']],
  ['hub.health', ['app', 'cli', 'person']], ['health', ['app', 'cli', 'person']], ['events.read', ['app', 'cli', 'person']], ['stream.subscribe', ['app', 'cli']], ['ask.answer', ['app', 'cli', 'person']], ['ask.hand_on', ['app', 'cli', 'person']], ['definition.add', ['app', 'cli']], ['ask.confirm', ['app']], ['views.installed', ['app']], ['command.run', ['app']],
  // The App API (#34): its reads, each with the log_pos it reflects and the hub's start ID, an overrule and pairing a device.
  ['inbox.read', ['app', 'cli', 'person']], ['ask.card', ['app', 'cli', 'person']], ['sessions.read', ['app', 'cli', 'person']], ['session.page', ['app', 'cli', 'person']], ['changes.read', ['app', 'cli']], ['evidence.read', ['app', 'cli']],
  // One slice of what a handle names, or one find, for a session whose sandbox closes the evidence store (#3229).
  ['handle.read', ['cli']],
  ['numbers.read', ['app', 'cli']], ['numbers.baseline', ['cli']], ['race.start', ['cli']], ['numbers.refresh', ['cli']], ['numbers.sample', ['cli']], ['decision.overrule', ['app', 'cli']], ['ask.undo', ['app', 'cli']], ['ask.take_over', ['app', 'cli']], ['device.code', ['cli']], ['device.pair', ['app', 'cli']], ['device.unpair', ['app', 'cli']], ['channel.link', ['app', 'cli']], ['confirm.enroll', ['app']],
  // A permission you said yes to in the terminal, offered back, saved as a decision with one click (#23).
  ['offer.save', ['app', 'cli']],
  // A run of a destructive command undone from the copy staged before it ran (#347).
  ['staged.undo', ['app', 'cli']],
  // The Agents page (#148): a server or a skill proposed for the agents you choose, the page's model, Codex's daemon
  // restarted through an ask, a sync undone; and `deep mcp-exec`, a synced server's command with its secrets by handle.
  ['agents.propose', ['app', 'cli']], ['agents.read', ['app', 'cli']], ['agents.restart', ['app', 'cli']], ['agents.undo', ['app', 'cli']], ['box.say', ['app', 'cli']], ['box.read', ['app']], ['mcp.exec', ['cli']],
  ['gates.off', ['app', 'cli']], ['gates.on', ['app', 'cli']], ['you.confirm', ['cli']], ['status.read', ['app', 'cli', 'person']], ['rows.read', ['app', 'cli', 'person']], ['row.read', ['app']], ['card.used', ['app']], ['find.read', ['app']], ['hub.stop', ['app', 'cli']], ['hub.restart', ['cli']], ['run.start', ['app', 'cli']], ['run.output', ['app', 'cli']], ['host.list', ['app', 'cli']], ['host.facts', ['app', 'cli']], ['host.plan', ['cli']], ['host.ran', ['cli']], ['host.changes', ['app', 'cli']], ['host.remove', ['cli']], ['host.add', ['cli']], ['test.load', ['app', 'cli']],
  // A new secret, on the trusted path, and which are held; values never come back (#70).
  ['secret.enter', ['cli']], ['secret.list', ['app', 'cli']],
  // A hosted terminal the hub reattaches after a restart (#70).
  ['terminal.open', ['app']], ['terminal.tab', ['app']], ['terminal.input', ['app']],
  ['env.up', ['app', 'cli']], ['env.down', ['app', 'cli']],
  // Sessions started without your Send (#1330): a run you approve, and a start under it, from your own terminal.
  ['start.approve', ['cli']], ['start.session', ['cli']],
  // A person added to a project, with a credential of their own (#1337).
  ['person.add', ['cli']],
  // An online model library turned on or off, and your standing rule for it (#1731).
  ['library.on', ['cli']], ['library.off', ['cli']], ['library.rule', ['cli']], ['pack.rule', ['cli']], ['job.rule', ['cli']], ['job.export', ['cli']], ['job.import', ['cli']],
  // A one-time invite to a project, and a person's credentials revoked (#1338).
  ['person.invite', ['cli']], ['person.revoke', ['cli']],
  ['mcp.pair', ['cli']], ['mcp.revoke', ['cli']],
  // `deep lease` (#1015): a heavy command's place in the queue, its process group once it starts, and its first process's exit.
  ['lease.wait', ['cli']], ['lease.started', ['cli']], ['lease.exited', ['cli']], ['lease.gpu', ['cli']], ['lease.release', ['cli']], ['extension.install', ['cli']], ['extension.restart', ['cli']], ['extension.disable', ['cli']], ['project.trust', ['cli']], ['extension.stage', ['cli']], ['extension.verify', ['cli']], ['extension.activate', ['cli']], ['extension.rollback', ['cli']], ['view.crashed', ['app']], ['guard.add', ['cli']], ['record.backup', ['cli']], ['test.verdict', ['cli']], ['test.run', ['cli']],
  ['hub.maintain', ['app', 'cli']], ['telemetry.start', ['cli']],
  ['mcp.call', ['mcp']], ['mcp.cancel', ['mcp']], ['mcp.tools', ['mcp']], ['evidence.paste', ['app']], ['eval.report', ['cli']],
  // Setup reads your history into the wiki (#356), and records the steps it took (#1100).
  ['wiki.build', ['cli']], ['setup.report', ['cli']],
  // Every agent's memory: the ranked list, and your keep or remove of a lesson (#111).
  ['memory.list', ['app', 'cli', 'person']], ['memory.act', ['cli']], ['learn.history', ['cli', 'person']], ['quote.pending', ['person']], ['quote.result', ['person']],
  // The rules page (#344): written from your rule files, a scope's reach before you save it, who a rule reached, a session's set.
  ['rules.sync', ['app', 'cli']], ['rules.draft', ['app', 'cli']], ['rules.reach', ['app', 'cli']], ['rules.credit', ['app', 'cli']], ['session.rules', ['app', 'cli']],
  // The blind acceptance job (#1328).
  ['acceptance.start', ['cli']], ['acceptance.status', ['app', 'cli']], ['acceptance.dispute', ['cli']], ['acceptance.ended', ['cli']],
  // Landing in turn (#1331): from your own terminal only.
  ['land.judge', ['cli']], ['land.round', ['cli']], ['work.once', ['cli']], ['work.approve', ['cli']], ['work.show', ['cli']], ['work.pause', ['cli', 'person']],
  ['job.submit', ['app', 'cli']], ['job.status', ['app', 'cli']], ['job.list', ['app', 'cli']], ['checks.kinds', ['app', 'cli']], ['job.output', ['app', 'cli']],
  // A window reading comes from the app, the CLI, or deep-hook's status line forwarder, which connects as a hook does.
  ['windows.report', ['app', 'cli', 'hook']],
  // `deep workspace` (#67), and the views of the projects you're in.
  ['work.fix', ['cli']], ['workspace.new', ['cli']], ['workspace.move', ['cli']], ['workspace.revert', ['cli']], ['workspace.diff', ['cli']], ['workspace.drift', ['cli']], ['workspace.task', ['cli']], ['project.views', ['app', 'cli']],
  // The app API's views/shown and views/hidden (#262): the views the app shows, repeated every 5 s while shown.
  ['views.shown', ['app']], ['views.hidden', ['app']],
  // What macOS says of the app's notifications (#994), when the app connects and when it changes.
  ['notifications.report', ['app']],
  // The canvas side (#806): `deep show` from the CLI; revisions and messages read; the app's input and what it draws.
  ['canvas.show', ['cli']], ['canvas.export', ['cli']], ['canvas.revisions', ['app', 'cli']], ['canvas.messages', ['app', 'cli']], ['canvas.user', ['app']], ['canvas.drawn', ['app']],
  // Our waiter, run by Claude Code's Stop entry as you, holds until an answer for its session is ready (#18, #25).
  // The pi package holds the same wait on its own connection, and says what became of each answer it took (#40).
  ['session.wait', ['cli', 'mcp', 'waiter']], ['session.delivered', ['mcp']], ['session.stop_waiting', ['mcp']],
  // Your words into a session from the app, a note or a page's box, recorded from: app by their request ID (#340).
  ['session.note', ['app', 'person']], ['ask.later', ['app']], ['session.pause', ['app']],
  // A session's name from the Session menu's Rename, and why a session reads as it does, for `deep status <session> --why` (#2018).
  ['session.rename', ['app']], ['row.why', ['app', 'cli', 'person']],
  // A sign-in task's one button (#1349): the agent's own sign-in command, started from the app alone.
  ['signin.open', ['app']], ['doctor.fix', ['app', 'mcp']],
  // A send-back planted for a session's next stop, served only to a hub a test started with DEEP_HUB_TEST_SEND_BACK=1 (#25).
  ['test.send_back', ['cli']],
  // The hub's clock stepped forward, served only to a hub a test started with DEEP_HUB_TEST_CLOCK_STEPS=1 (#965).
  ['test.clock', ['cli']],
]);

/** How long before an acknowledged hold the extensions' reply must be on the socket, so it reaches deep-hook in time. */
const HOLD_MARGIN = 100;
/** How long a session's start or a prompt is held for the core's context: the briefing, or answers waiting for it. */
const CONTEXT_HOLD_MS = 2000;
/** A Claude Code stop's hold; DEEP_HUB_TEST_STOP_HOLD_MS, which only tests set, shortens it so an unanswered hold ends in seconds. */
const STOP_HOLD = Math.min(STOP_HOLD_MS, Number(process.env.DEEP_HUB_TEST_STOP_HOLD_MS) || STOP_HOLD_MS);
/** How long a call that may need your authority is held for the core's gate (#321); one not decided by then is denied. */
const GATE_HOLD_MS = 10_000;
/** A permission request paseo's plugin gates waits for your answer, up to a day (#55). */
const PASEO_PERMISSION_HOLD_MS = 24 * 3600_000;
/** Claude Code's own timeout for a PermissionRequest entry that sets none. */
const PERMISSION_TIMEOUT_MS = 60_000;
/** The guard entries a standing rule decides with the hub up (#23): dependencies and cloud resources the plan doesn't name. */
const DECIDED_MATCH = /^effect:(dependency|cloud-resource)$/;
/** The guard entries whose calls the hub stages before they run with the hub up, or asks about (#347, #1294, #1507). */
const STAGED_MATCH = 'effect:unknown-reach-delete';
const PAST_MATCH = 'effect:unrestorable-delete';
const DISCARD_MATCH = 'effect:discard-edits';
const STASH_MATCH = 'effect:drop-stash';
const STAGED_MATCHES: unknown[] = [STAGED_MATCH, PAST_MATCH, DISCARD_MATCH, STASH_MATCH];
const FORCED_MATCH = 'effect:force-push';
/** The permission modes in which Claude Code denies what isn't allowed already: a standing rule never allows past them. */
const DENYING_MODES = new Set(['dontAsk', 'plan']);
/** The App API's reads beside events.read: each result carries the hub's start ID beside the log_pos it reflects. */
const READS = new Set(['inbox.read', 'sessions.read', 'session.page', 'changes.read', 'evidence.read', 'numbers.read']);

type Obj = Record<string, unknown>;
/**
 * The connection as one call of a deprecated method sees it: its reply line carries the notice beside its result.
 * Every other property reads and writes through to the connection itself.
 */
function noticed<C extends object>(conn: C & { write(value: Obj): void }, id: unknown, notice: DeprecatedNotice): C {
  const write = (value: Obj): void => conn.write(value.id === id && 'result' in value ? { ...value, deprecated: notice } : value);
  return new Proxy(conn, {
    get: (target, key) => (key === 'write' ? write : Reflect.get(target, key, target)),
    set: (target, key, value) => Reflect.set(target, key, value, target),
  });
}
/** A file's identity, size and times, so a change is read once, one to its mode alone included; 'none' while it is missing. */
const fileKey = (file: string): string => { try { const s = statSync(file); return `${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`; } catch { return 'none'; } };
const versionRefusal = (value: Obj): Refusal =>
  refusal('v' in value ? 'const' : 'required', '/v', 'Send every line with "v": 1, the socket protocol version.', value.v);
/** A subscribe's scope (#1575): none, as the app subscribes; one session; or the list's rows. Anything else is refused, never read as none. */
function scopeOf(given: unknown): Scope | undefined | Refused {
  if (given === undefined) return undefined;
  if (isObj(given) && given.kind === 'list') return { kind: 'list' };
  if (!isObj(given) || given.kind !== 'session') return refuse('enum', '/params/scope/kind', 'Scope the stream to one session, {"kind": "session", "session": <its ID>}, or to the list\'s rows, {"kind": "list"}.', isObj(given) ? given.kind : given);
  if (typeof given.session !== 'string' || !given.session) return refuse('required', '/params/scope/session', 'Name the session the stream is scoped to by its ID.', given.session);
  return { kind: 'session', session: given.session };
}


/**
 * One subscription: how many of its frames the socket holds and hasn't taken, and their bytes, the frames waiting
 * beyond those, and since when it has taken none.
 */
interface Sub { conn: Conn; id: unknown; queued: number; bytes: number; held: string[]; next: number; since: number; watch?: NodeJS.Timeout | undefined }
/** What the hub reads of a guard@1 entry in rules.json. */
/** The defaults the core decides from the thread's prompts (#84), each with what it does. */
const NAMED_RULES: Record<string, 'push' | 'pr' | 'merge' | 'commit' | 'send' | 'delete'> = { 'push-needs-ask': 'push', 'pr-needs-ask': 'pr', 'merge-needs-ask': 'merge', 'merge-names-head': 'merge', 'send-needs-ask': 'send', 'delete-needs-ask': 'delete', ...ASKED };
const namedEffect = (n: string): NonNullable<Gated['named']>[number]['effect'] | undefined => NAMED_RULES[n] ?? (n === ONE_PR ? 'pr' : n === CLOSE_AFTER_PASS ? 'close' : undefined);
/** What a merge names (#84): deep-hook's read of a shell call, or the MCP tool's own `sha` and pull request number. */
function mergeNamed(meta: HookMeta, data: Obj): NonNullable<Gated['merge']> {
  const read = Object.values(meta.notes ?? {}).find((n) => n.startsWith('merge'));
  if (read !== undefined) {
    const part = (name: string) => new RegExp(`\\b${name}=(\\S+)`).exec(read)?.[1];
    const [pr, head] = [part('pr'), part('head')];
    return { ...(pr ? { pr } : {}), ...(head ? { head } : {}), ...(/ auto\b/.test(read) ? { auto: true } : {}), ...(/ disable\b/.test(read) ? { disable: true } : {}), ...(/ blind\b/.test(read) ? { blind: true } : {}) };
  }
  const input = isObj(meta.call?.input) ? meta.call.input : {};
  const pr = input.pullNumber ?? input.pull_number;
  return data.effect === 'merge' ? { ...(typeof input.sha === 'string' ? { head: input.sha } : {}), ...(pr !== undefined ? { pr: String(pr) } : {}) } : {};
}
interface Guard { match?: unknown; scope?: unknown; mode?: unknown; reason?: unknown; next_step?: unknown; fail_closed?: unknown }

class Hub {
  private readonly server = net.createServer({ allowHalfOpen: false });
  private readonly conns = new Set<Conn>();
  private readonly personConns = new Map<string, Set<Conn>>();
  /** The connection that last reported the app's notification setting. */
  private notifier: Conn | undefined;
  private readonly subs = new Map<string, Sub>();
  private core!: CoreLink;
  private parsers!: Parsers;
  private ids = 0;
  private ino = 0;
  /** When the socket started listening: a restart waits until the hub has been up RESTART_AFTER_MS (#1865). */
  private listening = 0;
  /** The installed hub's stops waiting on the OS to confirm you (#1865): a restart then would throw your answer away. */
  private confirming = 0;
  /** A restart on the token alone is waiting out RESTART_AFTER_MS (#2973): one more asked for is that one. */
  private restarting = false;
  private stopping = false;
  /** The lock file was removed or replaced under this hub (#909): another start can take it, so no hook is acknowledged. */
  private lost = false;
  private watching: FileWatch | undefined;
  /** The hook kinds some extension handles: only such a hook is held for the extensions' reply. */
  private hooks = new Set<string>();
  /** Whether the core has started: until then a deep mcp's hello is answered at once and bound once it has (#1415). */
  private coreUp = false;
  /** The sessions with an ask still to deliver, as the core last said: only their stops are held (#18, #19). */
  private asking = new Set<string>();
  /** The sessions whose cut-off turn started a send with no recorded end (#85), as the core tells it: their shell and MCP calls are checked at the gate first. */
  private resend = new Set<string>();
  private pathsLeased = false;
  /** The sessions with a message typed mid-turn to acknowledge (#340): the next tool call's hook is held for it. */
  private readonly acking = new Set<string>();
  /** Each session's last failed call as its tool.after read: a failure alike to it is held for the core's reply (#2019). */
  private readonly lastFailed = new Map<string, string>();
  /** Whether a hook's call failed alike to its session's last failed call, which a passing call forgets. */
  private failedAgain(meta: HookMeta, drafts: readonly Draft[]): boolean {
    const after = drafts.find((d) => d.kind === 'tool.after');
    if (!after || meta.event === 'SessionEnd') { if (meta.event === 'SessionEnd') this.lastFailed.delete(meta.session); return false; }
    const d = after.data;
    if (d.outcome !== 'failed') { this.lastFailed.delete(meta.session); return false; }
    const key = JSON.stringify([d.kind, d.command, d.server, d.tool, d.args, d.exit_code, d.signature]);
    const again = this.lastFailed.get(meta.session) === key;
    this.lastFailed.set(meta.session, key);
    return again;
  }
  /** `deep off` in effect (#19): every gate watch-only, while the floor (the fail_closed entries) holds. */
  private off = false;
  /** The agents whose hook entries run a program that can't run, as the core's last check found (#993): their gates are watch-only. */
  private cantRun = new Set<string>();
  private readonly versions = new ProcessVersions('codex', (session, text) => this.core.post({ op: 'line', session, agent: 'codex', text }));
  /** The published JSON-RPC methods: a deprecated one is served through its replacement, with a notice (#139). */
  private readonly adapter = contractAdapter(rpcTable());
  readonly start = ulid(Date.now());
  private helloLine = '';
  /** The long waits (#120): expected times, overruns and the lines they show; one timer for the earliest due. */
  private readonly waits: Waits;
  private waitTimer: NodeJS.Timeout | undefined;
  /** The hub's clock (the test clock, moved on by a restart): what the waits measure by, like the record's `ts`. */
  private now: () => number = Date.now;

  /** The people this hub holds credentials for (#1337), read again when one is added. */
  private readonly people: People;
  /** The hub's own key (#1338): its ID is in every hello, and the network listener's certificate carries it. */
  private identity!: Identity;
  /** The network listener (#1338), open only while a project here has a member. */
  private network: tls.Server | undefined;
  /** Each added host's link (#999): its listener here and the ssh that forwards the host's socket to it. */
  private links: HostLinks | undefined;
  private gateway: McpGateway | undefined;
  constructor(private readonly root: Root, private readonly token: string, private readonly appToken: string, private readonly lock: Lock, private readonly plant: Plant | undefined, private readonly vfs: VfsSettings | undefined, private readonly safe: boolean) {
    this.people = new People(root.dir);
    this.waits = new Waits({ rewrites: (agent) => this.rewrites(agent), ...(plant ? { plant } : {}) });
  }

  async open(clock: CoreOptions['clock']): Promise<void> {
    this.now = () => clock.start + (Date.now() - clock.real);
    const held = [this.token, this.appToken, ...testHeld()];
    this.off = gatesOff(this.root.dir);
    const options: CoreOptions = { root: this.root.dir, clock, held, ...(this.plant ? { plant: this.plant } : {}), ...(this.vfs ? { vfs: this.vfs } : {}), ...(this.safe ? { safe: true } : {}),
      ...(process.env.DEEP_HUB_TEST_HOST ? { host: process.env.DEEP_HUB_TEST_HOST } : {}),
      ...(Number(process.env.DEEP_HUB_TEST_LEASE_MS) > 0 ? { leaseMs: Number(process.env.DEEP_HUB_TEST_LEASE_MS) } : {}),
      ...(process.env.DEEP_HUB_TEST_TRIPLE ? { triple: process.env.DEEP_HUB_TEST_TRIPLE } : {}),
      ...(process.env.DEEP_HUB_TEST_CRASH === 'start-recorded' || process.env.DEEP_HUB_TEST_CRASH === 'spawned' ? { crash: process.env.DEEP_HUB_TEST_CRASH } : {}),
      ...(process.env.DEEP_HUB_TEST_CONFIRM ? { confirm: process.env.DEEP_HUB_TEST_CONFIRM } : {}),
      ...(process.env.DEEP_HUB_TEST_POLKIT ? { polkit: process.env.DEEP_HUB_TEST_POLKIT } : {}),
      ...(process.env.DEEP_HUB_TEST_HELLO ? { hello: process.env.DEEP_HUB_TEST_HELLO } : {}),
      ...(process.env.DEEP_HUB_TEST_INDEX ? { index: process.env.DEEP_HUB_TEST_INDEX } : {}),
      ...(process.env.DEEP_HUB_TEST_FORGE ? { forge: process.env.DEEP_HUB_TEST_FORGE } : {}),
      ...(process.env.DEEP_HUB_TEST_REGISTRY ? { registry: process.env.DEEP_HUB_TEST_REGISTRY } : {}),
      ...(process.env.DEEP_HUB_TEST_SORTER ? { sorter: process.env.DEEP_HUB_TEST_SORTER } : {}),
      ...(process.env.DEEP_HUB_TEST_DRAFTS ? { drafts: process.env.DEEP_HUB_TEST_DRAFTS } : {}),
      ...(process.env.DEEP_HUB_TEST_ACCEPTED ? { accepted: process.env.DEEP_HUB_TEST_ACCEPTED } : {}),
      ...(process.env.DEEP_HUB_TEST_WORK ? { work: process.env.DEEP_HUB_TEST_WORK } : {}),
      ...(process.env.DEEP_HUB_TEST_PRICES ? { prices: process.env.DEEP_HUB_TEST_PRICES } : {}),
      ...(process.env.DEEP_HUB_TEST_GITHUB ? { github: process.env.DEEP_HUB_TEST_GITHUB } : {}),
      ...(process.env.DEEP_HUB_TEST_FAIL_JOB ? { failJob: process.env.DEEP_HUB_TEST_FAIL_JOB } : {}),
      ...(process.env.DEEP_HUB_TEST_RELEASE ? { release: process.env.DEEP_HUB_TEST_RELEASE } : {}) };
    const frame = (sub: string, event: string, caught?: boolean) => {
      const s = this.subs.get(sub);
      if (!s || s.conn.done) return;
      const text = `{"v":${VERSION},"id":${JSON.stringify(s.id)},${caught ? `"caught_up":${event}` : `"event":${event}`}}\n`;
      if (s.next === s.held.length && s.queued < BEHIND && s.bytes < BEHIND_BYTES) return this.send(sub, s, text);
      s.held.push(text);
      s.watch ??= setInterval(() => {
        if (s.next < s.held.length && Date.now() - s.since > STALL_MS) this.cut(sub, s);
      }, STALL_MS / 5);
    };
    const fatal = (why: string) => {
      process.stderr.write(`deep hub: the core stopped: ${why}\n`);
      this.exit(1);
    };
    const asking = (sessions: string[], judged: string[], resend: string[], cantRun: string[], pathsLeased: boolean) => { this.asking = new Set(sessions); this.worked = new Set(judged); this.resend = new Set(resend); this.cantRun = new Set(cantRun); this.pathsLeased = pathsLeased; };
    const acking = (session: string) => { this.acking.add(session); };
    const scrub = (values: string[]) => { this.parsers.scrub(values); };
    // A session that sends no more hooks, or whose next one is a resume's (#1866): nothing of it stays here.
    const forgot = (session: string) => {
      for (const of of [this.lastFailed, this.rulesHeard, this.acking, this.resend, this.worked, this.sawWork, this.asking, this.inPaseo]) of.delete(session);
      this.waits.forget(session);
    };
    // The record's writer generation (#572), read before the core opens the ledger so every hello carries it from the
    // first; read-only, so this thread never checkpoints or syncs the ledger, and one that can't be read stops the start.
    this.identity = identityAt(join(this.root.dir, 'hub.key'), 'deep-hub');
    this.helloLine = line({ hello: 'deep-hub', start: this.start, contract: contractOf(this.plant), features: FEATURES, generation: writerGeneration(this.root.ledger), hub: this.identity.id });
    this.core = this.plant === 'commit-on-event-loop' ? await coreInline(options, frame, fatal, asking, acking, scrub, forgot) : coreWorker(options, frame, fatal, asking, acking, scrub, forgot, (at) => replay.heard(at));
    this.parsers = this.plant === 'parse-on-event-loop' ? await parserInline(held, this.plant, this.root.dir) : parserPool(held, this.plant, this.root.dir);
    // Shipped entries back first (#3913), then read once before any hook, so a rules.json spoiled later is written again.
    try { if (existsSync(join(this.root.dir, 'setup-finished.json'))) restoreShippedEntries(this.root.dir); } catch (error) { process.stderr.write(`deep hub: the shipped guard entries couldn't be written back to rules.json: ${(error as Error).message}\n`); }
    try { writeHookTables(this.root.dir); } catch (error) { process.stderr.write(`deep hub: deep-hook's tool and agent tables couldn't be written into rules.json: ${(error as Error).message}\n`); }
    this.rules();
    this.server.on('connection', (sock) => this.accept(sock));
    // Out of descriptors, the accept loop keeps going: libuv sheds the connections it can't take, and the next one is served.
    this.server.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EMFILE' && error.code !== 'ENFILE') process.stderr.write(`deep hub: ${error.message}\n`);
    });
    // The lock is held and nothing listens there, so whatever is at the socket's path is a dead hub's: one rename
    // puts a socket only you can open in its place (#4404).
    // The private root denies other users from creation, including before chmod. Changing the process's umask
    // here would also strip the search bits from directories the core's worker is creating (#2594).
    this.ino = await listenOnlyToYou(this.server, this.root.socket);
    this.listening = Date.now();
    await this.syncNetwork();
    this.gateway = new McpGateway({
      dir: this.root.dir, now: () => this.now(), skipsScope: this.plant === 'gateway-skips-scope',
      held, memoryBuffer: this.plant === 'stream-memory-buffer', allowsLoopback: process.env.DEEP_HUB_TEST_WEBHOOK_LOOPBACK === '1',
      read: (after, kinds) => this.core.request({ op: 'call', method: 'events.read', params: { after, kinds, limit: 500 }, context: { role: 'gateway' } }).then((got) => {
        const { events, log_pos } = got as { events: string; log_pos: number };
        return { events: JSON.parse(events) as Obj[], log_pos };
      }),
      forward: (method, params) => this.core.request({ op: 'call', method, params, context: { role: 'gateway', session: null } }).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, value: error instanceof Refused ? error.refusal : refusal('unavailable', '', error instanceof Error ? error.message : String(error), method, true) })),
      audit: (entry) => this.core.request({ op: 'call', method: 'mcp.audit', params: { ...entry }, context: { role: 'gateway' } }).then(() => undefined),
    });
    await this.gateway.open();
    // Hooks are acknowledged from the moment the socket exists; the hub reports ready once its core has started.
    this.hooks = new Set((await this.core.started).hooks);
    this.coreUp = true;
    // Each added host's link (#999): its hooks come in on a listener of its own, and wait there while the core takes its spool.
    (this.links = new HostLinks({ root: this.root.dir, accept: (sock, host) => this.accept(sock, undefined, host), said: (host, state, why) => this.core.request({ op: 'host-link', host, state, why }).then(() => undefined, () => undefined) })).start();
    // Once lost, the lock stays lost: every gate turns watch-only, BLOCKED, and deep-hook spools what this hub won't take.
    const rulesFile = join(this.root.dir, 'rules.json');
    const watched = () => this.watching?.set([this.root.lock, rulesFile]);
    this.watching = new FileWatch(() => {
      watched();
      // An entry installed since the last hook is in the copy a later rewrite of rules.json is made from (#2204).
      this.rules(false);
      if (this.lost || this.lock.held() || this.plant === 'lock-never-rechecked') return;
      this.lost = true;
      process.stderr.write(`deep hub: lock lost: ${this.root.lock} is no longer the file this hub holds locked\n`);
      void this.core.request({ op: 'lock-lost', path: this.root.lock }).catch(() => undefined);
    });
    watched();
    mkdirSync(join(this.root.dir, 'tickers'), { recursive: true, mode: 0o700 });
    // The waits start where the last hub left them: how long each command took, and the turns and calls still running.
    await this.core.request({ op: 'waits' }).then((state) => {
      const { history, sessions } = state as { history: [string, number][]; sessions: Restored[] };
      for (const [key, ms] of history) this.waits.history.add(key, ms);
      this.waits.restore(sessions);
      this.arm();
    }).catch(() => undefined);
  }

  // ---- Long waits (#120): the lines at each hook, the in-call route, and the timer for what is due.

  /**
   * A heavy command (#1015), which deep-hook matched against the heavy.command@1 entries, runs under `deep lease`:
   * rewritten where the agent's adapter can rewrite a call, otherwise denied once with the leased command to run
   * instead, which deep-hook matches no more. A reply that already denies the call stands, and `deep off` leaves it.
   */
  private leased(meta: HookMeta, ruled: string): string {
    // A host has no `deep lease` to run it under (#999).
    if (meta.event !== 'PreToolUse' || this.off || meta.host) return ruled;
    return heavyReply(meta, ruled, this.rewrites(meta.agent), this.plant);
  }

  /** Whether an agent's adapter can rewrite a call's input, so a deadline can be attached to a command that never ends. */
  private rewrites(agent: string): boolean {
    try { return registry().get(agent === 'claude-code' ? 'claude' : agent).caps.rewrite; } catch { return false; }
  }
  /** Whether an agent's hooks include FileChanged, by its facts: the route a line takes while a call still runs. */
  private watches(agent: string): boolean {
    try {
      const facts = registry().get(agent === 'claude-code' ? 'claude' : agent).facts;
      const versions = isObj(facts) && isObj(facts.events) && isObj(facts.events.versions) ? facts.events.versions : {};
      return Object.values(versions).some((hooks) => isObj(hooks) && 'FileChanged' in hooks);
    } catch { return false; }
  }
  /** A session's ticker file: its change fires the session's FileChanged hook. */
  private ticker(session: string): string { return join(this.root.dir, 'tickers', session.replace(/[^0-9A-Za-z]/g, '')); }
  /** Whether a changed path is the session's ticker, by its name: the root may be reached by another path (a symlinked /tmp). */
  private isTicker(path: unknown, session: string): boolean {
    return typeof path === 'string' && basename(dirname(path)) === 'tickers' && basename(path) === basename(this.ticker(session));
  }
  /** What a hook shows the waits of its call: the tool.before or tool.after draft's kind, command and call. */
  private seen(meta: HookMeta, drafts: Draft[]): HookSeen {
    const seen: HookSeen = { event: meta.event, session: meta.session, agent: meta.agent, cwd: meta.cwd };
    if (meta.fields?.prompt !== undefined) seen.prompt = meta.fields.prompt;
    const draft = drafts.find((d) => d.kind === 'tool.before' || d.kind === 'tool.after');
    if (meta.call && draft) {
      seen.call = { id: String(draft.data.call ?? meta.toolUse ?? ''), kind: String(draft.data.kind ?? 'unknown'), tool: meta.call.tool, command: typeof draft.data.command === 'string' ? draft.data.command : null, input: meta.call.input, mode: meta.call.mode, ...(meta.event === 'PostToolUseFailure' ? { failed: true } : {}) };
    }
    return seen;
  }
  /** Arms the one timer for the earliest due wait; nothing due, no timer, so an idle hub costs nothing here. */
  private arm(): void {
    clearTimeout(this.waitTimer);
    this.waitTimer = undefined;
    const due = this.waits.nextDue();
    if (due === null || this.stopping) return;
    this.waitTimer = setTimeout(() => this.fire(), Math.max(0, due - this.now()));
    this.waitTimer.unref();
  }
  private overran(session: string, agent: string, cwd: string, call: OpenCall, ran: number): void {
    this.core.post({ op: 'overrun', session, agent, cwd, data: { call: call.call, kind: call.kind, command: call.command, expected_ms: call.expected, ran_ms: ran, deadline: call.deadline } });
  }
  private fire(): void {
    for (const due of this.waits.due(this.now())) {
      if (due.kind === 'overrun') this.overran(due.session, due.agent, due.cwd, due.call, due.ran);
      // The line is recorded by the hook that shows it: the FileChanged reply here, or the call's next hook.
      // The in-call route: the ticker's change fires the session's FileChanged hook, whose reply carries the line.
      if (this.watches(due.agent)) void writeFile(this.ticker(due.session), `${due.line}\n`, { mode: 0o600 }).catch(() => undefined);
    }
    this.arm();
  }

  private accept(sock: net.Socket, remote?: Conn['remote'], host?: string): void {
    if (this.plant === 'accept-stops-at-emfile') {
      // The plant stops accepting the first time it finds no descriptor left.
      try {
        closeSync(openSync('/dev/null', 'r'));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EMFILE') this.server.close();
      }
    }
    const conn = new Conn(++this.ids, sock);
    conn.remote = remote;
    // A host's hooks are read once its spool, as of the link's return, is in the record (#999).
    if (host) Object.assign(conn, { host, queue: this.links!.gate(host) });
    this.conns.add(conn);
    sock.on('error', () => undefined);
    sock.on('close', () => {
      conn.done = true;
      this.conns.delete(conn);
      if (conn.person) this.personConns.get(conn.person)?.delete(conn);
      for (const sub of conn.subs) this.unsubscribe(conn, sub);
      if (conn.waiter) this.core.post({ op: 'waiter-gone', key: conn.id });
      for (const call of conn.calls) this.core.post({ op: 'call-gone', call, closed: true });
      if (conn === this.notifier) {
        this.notifier = undefined;
        this.core.post({ op: 'notifier-gone' });
      }
    });
    sock.on('data', (chunk: Buffer) => this.read(conn, chunk));
    // A rules.json removed since the last hook is back before the hello: the deep-hook that connects reads it then (#1856).
    this.rules();
    sock.write(this.helloLine);
  }

  private holdAs(conn: Conn, person: string | undefined, credential: unknown): void {
    conn.person = person;
    if (!person || typeof credential !== 'string') return;
    conn.credential = credential;
    let held = this.personConns.get(person);
    if (!held) this.personConns.set(person, held = new Set());
    held.add(conn);
  }
  private sever(person: string): void {
    for (const c of this.personConns.get(person) ?? []) c.sock.destroy();
    this.personConns.delete(person);
  }

  private unsubscribe(conn: Conn, sub: string): void {
    const s = this.subs.get(sub);
    if (s?.watch) clearInterval(s.watch);
    conn.subs.delete(sub);
    this.subs.delete(sub);
    this.core.post({ op: 'unsubscribe', sub });
  }
  /** Hands the socket one frame; the frames and bytes it takes let held ones through. */
  private send(sub: string, s: Sub, text: string): void {
    // Since the socket last took a frame, or since it was handed one with none waiting.
    if (s.queued++ === 0) s.since = Date.now();
    const size = Buffer.byteLength(text);
    s.bytes += size;
    s.conn.sock.write(text, () => {
      s.queued--;
      s.bytes -= size;
      s.since = Date.now();
      if (this.subs.get(sub) !== s) return;
      while (s.next < s.held.length && s.queued < BEHIND && s.bytes < BEHIND_BYTES) this.send(sub, s, s.held[s.next++]!);
      if (s.next === s.held.length && s.held.length) {
        s.held = [];
        s.next = 0;
        clearInterval(s.watch);
        s.watch = undefined;
      }
    });
  }
  /**
   * Cut off, never dropped silently: after the frames the socket holds, the consumer resumes from its last log_pos.
   * The refusal counts the frames and bytes the socket held for it (#1575).
   */
  private cut(sub: string, s: Sub): void {
    this.unsubscribe(s.conn, sub);
    s.held = [];
    s.conn.write({ id: s.id, error: refusal('fell_behind', '', `This consumer fell more than ${BEHIND} frames or ${BEHIND_BYTES >> 20} MiB behind; subscribe again after the last log_pos you hold.`, { frames: s.queued, bytes: s.bytes }) });
  }

  /** Frames lines: each newline ends one, however the bytes arrived. */
  private read(conn: Conn, chunk: Buffer): void {
    let from = 0;
    for (let nl = chunk.indexOf(10); nl >= 0; nl = chunk.indexOf(10, from)) {
      const parts = [...conn.pending, chunk.subarray(from, nl)];
      conn.pending = [];
      conn.size = 0;
      conn.queue = conn.queue.then(() => this.line(conn, parts)).catch((error: unknown) => {
        process.stderr.write(`deep hub: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
      });
      from = nl + 1;
    }
    if (from < chunk.length) {
      conn.pending.push(chunk.subarray(from));
      conn.size += chunk.length - from;
      if (conn.size > MAX_LINE) {
        conn.write({ id: null, error: refusal('too_large', '', `Send lines under ${MAX_LINE} bytes.`) });
        conn.end();
        conn.pending = [];
      }
    }
  }

  private async line(conn: Conn, parts: Buffer[]): Promise<void> {
    if (this.stopping || (conn.done && !conn.first)) return;
    const first = conn.first;
    conn.first = false;
    // The line is copied once, out of the socket's chunks, which other lines share (#2655); the planted wrong program hands over the chunks themselves.
    const chunks = this.plant === 'hands-over-socket-chunk' ? parts : [Buffer.concat(parts)];
    const parsed = await this.parsers.parse(chunks, first);
    if (this.stopping) return;
    if (conn.credential && !this.people.live(conn.credential)) {
      if (conn.person) this.sever(conn.person);
      return void conn.sock.destroy();
    }
    if (parsed.kind === 'hook' && this.plant === 'log-raw-command') {
      // The planted wrong program: the command as the hook sent it, unscrubbed, in the hub's log.
      try { process.stderr.write(`deep hub: call ${String((JSON.parse(Buffer.concat(parts).toString('utf8')) as { payload?: { tool_input?: { command?: unknown } } }).payload?.tool_input?.command)}\n`); } catch { /* not JSON */ }
    }
    if (parsed.kind === 'hook' && conn.spool) {
      // Stamped with the connection's person, as a live hook is, and recorded once whichever copy arrives first.
      if (conn.person) parsed.meta.person = conn.person;
      if (conn.remote?.key) parsed.meta.machine = conn.remote.key;
      this.core.post({ op: 'replayed', drafts: parsed.drafts, meta: parsed.meta });
      conn.first = true;
      return conn.write({ ack: parsed.meta.id });
    }
    if (parsed.kind === 'hook' && conn.remote && conn.person === undefined) {
      conn.write({ id: null, error: refusal('credential', '/hello', 'Say hello first, with a credential this hub issued, from the machine holding its key.') });
      return conn.end();
    }
    if (parsed.kind === 'hook') return parsed.meta.agent === 'paseo' ? this.paseoHook(conn, parsed) : this.hook(conn, parsed);
    if (parsed.kind === 'refused') {
      conn.write({ id: parsed.id, error: parsed.error });
      if (first) conn.end();
      return;
    }
    if (conn.done) return;
    const value = parsed.value;
    // A browser Origin means a web page: refused, whatever credential the line carries, so no page can reach the hub.
    if ('origin' in value || 'Origin' in value) {
      conn.write({ id: value.id ?? null, error: refusal('credential', '/origin', 'The hub serves no web page: connect from the app or the CLI, without a browser Origin.', value.origin ?? value.Origin) });
      return conn.end();
    }
    if (first && 'hello' in value) return conn.remote ? this.remoteHello(conn, value) : this.hello(conn, value);
    // Over the network, nothing is served before a credential's hello (#1338).
    if (conn.remote && (first || !conn.role)) {
      conn.write({ id: value.id ?? null, error: refusal('credential', '/hello', 'Say hello first, with a credential this hub issued, from the machine holding its key.') });
      return conn.end();
    }
    // A first line with no credential makes the connection a hook connection, which may call no method.
    if (first) {
      conn.role = 'hook';
      conn.name = 'hook';
    }
    return this.method(conn, value);
  }

  /**
   * A line from paseo's plugin (#55). A session deep-hook or the pi package bound first is theirs: the line is only
   * relayed, recorded nowhere, and its reply names the owner, so the plugin raises, answers and sends nothing for it.
   * An answer someone gave in paseo's own app is no answer to DeepBuild's ask. Anything else is a hook as any other.
   */
  private async paseoHook(conn: Conn, parsed: Extract<Parsed, { kind: 'hook' }>): Promise<void> {
    const meta = parsed.meta;
    const owner = (await this.core.request({ op: 'paseo-owner', meta }).catch(() => null)) as string | null;
    const reply = (value: Obj) => {
      conn.role = 'hook';
      conn.name = 'hook';
      conn.done = true;
      if (conn.sock.writable) conn.sock.end(line({ ack: meta.id, hold_until_ms: null }) + line({ exit: 0, stdout: JSON.stringify(value), stderr: '' }));
    };
    if (owner) {
      this.inPaseo.add(meta.session);
      return reply({ owner });
    }
    if (meta.event === 'agent.permission.after') return reply((await this.core.request({ op: 'paseo-app-answer', meta }).catch(() => ({}))) as Obj);
    this.hook(conn, parsed);
  }
  /** The sessions paseo runs that another adapter gates: a permission prompt there shows in paseo, not in a terminal (#55). */
  private inPaseo = new Set<string>();

  private hook(conn: Conn, parsed: Extract<Parsed, { kind: 'hook' }>): void {
    conn.role = 'hook';
    conn.name = 'hook';
    if (this.plant === 'git-in-hook-handler') {
      try { execFileSync('git', ['rev-parse', '--show-toplevel'], { stdio: 'ignore' }); } catch { /* the plant only needs the call */ }
    }
    // A deep-hook gone before its acknowledgement spooled the request marked late: that copy is the one recorded.
    if (conn.done || !conn.sock.writable) return;
    conn.done = true;
    // With its lock lost the hub acknowledges nothing: closed with no ack, deep-hook fails open and spools the hook.
    if (this.lost) return void conn.sock.end();
    // A rules.json this hub can't read is written again before the hook is answered (#2204).
    this.rules();
    // A tool.before some extension handles, and no guard entry blocks, is held for their joined reply (#350); a
    // session's start, a prompt and a stop the hub can hold are held for the core's (#18); every other hook gets
    // the acknowledgement and the reply in one write, which also ends the connection.
    const meta = parsed.meta;
    // The person is the connection's, never the payload's, but for the planted wrong program (#1337); the host is the connection's too (#999).
    const person = this.plant === 'actor-from-payload' && meta.payloadActor ? meta.payloadActor : conn.person;
    if (person) meta.person = person;
    else delete meta.person;
    if (conn.host) meta.host = conn.host; else delete meta.host;
    if (conn.remote?.key) meta.machine = conn.remote.key; else delete meta.machine;
    if (adapterOf(meta.agent)?.caps.versionFromProcess === true && meta.session && !meta.host) this.versionHeard(meta);
    if (this.cantRun.has(meta.agent)) Object.assign(meta, { watchOnly: true, cantRun: true });
    // The planted wrong program consults your standing rules before the guards: their blocks wait for the gate.
    let ruled = this.plant === 'decision-before-guard' && this.gated(meta, parsed.drafts)?.decided ? EMPTY_REPLY : this.reply(meta);
    // A rule you scoped to paths, at the session's first call inside its scope (#344): its words ride this reply.
    const notice = meta.watchOnly ? undefined : this.rulesAt(meta, parsed.scoped, ruled, parsed.drafts);
    if (notice) ruled = withWaits(ruled, meta.event, { context: notice });
    // The long waits (#120): each hook shows the waits its call's start or end, and takes the lines waiting for it.
    if (!meta.watchOnly) {
      const now = this.now();
      const wait = meta.event === 'FileChanged'
        ? (this.isTicker(meta.fields?.file_path, meta.session) ? this.waits.fileChanged(meta.session, now) : {})
        : this.waits.hook(this.seen(meta, parsed.drafts), now);
      if (meta.event === 'SessionEnd') rmSync(this.ticker(meta.session), { force: true });
      // An agent whose hooks take no context hears the words at its next prompt instead.
      if (wait.context && !takesContext(meta.agent)) {
        this.core.post({ op: 'later', session: meta.session, cwd: meta.cwd, text: wait.context });
        delete wait.context;
      }
      if (wait.overran) this.overran(meta.session, meta.agent, meta.cwd, wait.overran.call, wait.overran.ran);
      // A line the chat shows is kept as the session's reading: the next ten minutes count from it, restarts included.
      if (wait.message) this.core.post({ op: 'line', session: meta.session, agent: meta.agent, text: wait.message });
      ruled = withWaits(ruled, meta.event, wait);
      this.arm();
      ruled = this.leased(meta, ruled);
    }
    // A call that may need your authority, or that a standing rule decides, and no guard entry blocks, is held for
    // the core's gate first (#321, #23); a warn entry's words go out with the gate's reply.
    const blocked = meta.denied !== undefined || (ruled !== EMPTY_REPLY && (JSON.parse(ruled) as { exit: number }).exit !== 0);
    // A call blocked before it ran gets no PostToolUse: it is no wait.
    if (blocked) this.waits.drop(meta.session, meta.toolUse);
    const gated = blocked ? undefined : this.gated(meta, parsed.drafts);
    // A permission prompt is held while the core reads whether a saved decision covers it (#23).
    const prompted = ruled === EMPTY_REPLY && this.prompted(meta);
    const before = !blocked && !this.off && this.hooks.has('tool.before') ? parsed.drafts.find((d) => d.kind === 'tool.before') : undefined;
    // A tool call this hub saw run marks its session as having worked, so the stop that follows at once is held for
    // its line whether or not the core's word of the turn has come back yet (#83).
    if (parsed.drafts.some((d) => d.kind === 'tool.after')) this.sawWork.add(meta.session);
    // A blocked call's reply is its block: no acknowledgement takes its place, and the next call carries the acknowledgement.
    // A call failing alike to the session's last failure is held for the core's reply, which tells a third once (#2019).
    const again = this.failedAgain(meta, parsed.drafts);
    const held = !blocked && !before && !gated && !prompted && parsed.drafts.length ? (again ? Date.now() + CONTEXT_HOLD_MS : this.holdFor(meta)) : null;
    if (meta.event === 'Stop' || meta.event === 'SessionEnd') this.sawWork.delete(meta.session);
    // A resumed session's calls go to the gate until the core says whether its cut-off turn left a send to match (#85, #1033).
    if (meta.event === 'SessionStart' && meta.fields?.source === 'resume') this.resend.add(meta.session);
    const hold = prompted ? Date.now() + this.permissionHold(meta) : gated ? Date.now() + (gated.stage !== undefined ? STAGE_HOLD_MS : GATE_HOLD_MS) + (before ? EXTENSION_HOLD_MS : 0) : before ? Date.now() + EXTENSION_HOLD_MS : held;
    if (hold === null) conn.sock.end(line({ ack: meta.id, hold_until_ms: null }) + ruled);
    else conn.sock.write(line({ ack: meta.id, hold_until_ms: hold }));
    // The writer is the connection's, whatever the payload says. Posted in the same step as the reply, before any
    // other line is read, so a deep_* call that follows this hook finds its stamp.
    const writer = this.plant === 'writer-from-payload' && meta.payloadWriter ? meta.payloadWriter : 'hook';
    if (this.plant !== 'starts-on-full-disk' || recordRoom(this.root.dir) >= RECORD_FLOOR) this.core.post({ op: 'hook', drafts: parsed.drafts, meta, writer });
    if (this.rulesRewritten && meta.session) {
      this.core.post({ op: 'line', session: meta.session, agent: meta.agent, text: this.rulesRewritten });
      this.rulesRewritten = undefined;
    }
    if (prompted) void this.permissionReply(conn, meta, hold!);
    else if (gated) void this.gateReply(conn, meta, gated, hold!, before?.data, ruled);
    else if (before) void this.extensionReply(conn, meta, before.data, hold!, ruled);
    else if (held !== null) void this.coreReply(conn, meta, held, ruled);
  }

  private versionHeard(meta: HookMeta): void {
    this.versions.heard(meta.ppid, meta.session, meta.event === 'SessionStart');
    const read = this.versions.read(meta.ppid);
    if (read?.version) Object.assign(meta, { version: read.version, watchOnly: !read.covered });
    else if (read) Object.assign(meta, { version: undefined, watchOnly: false });
  }

  /**
   * What a PreToolUse's call does that may need your authority, by the guard engine's classes: the effect classes of
   * the `effect:` entries deep-hook matched and of the facts' MCP tool, and the MCP tool itself, whose server may have
   * changed it. Our own deep tools, watch-only sessions and `deep off` hold nothing.
   */
  private gated(meta: HookMeta, drafts: Draft[]): Gated | undefined {
    if (meta.event !== 'PreToolUse' || meta.watchOnly || this.off || meta.stamp) return undefined;
    const data = drafts.find((d) => d.kind === 'tool.before')?.data;
    if (!data) return undefined;
    const entries = this.rules();
    const classes = meta.matched.flatMap((n) => /^effect:([\w-]+)$/.exec(String(entries[n]?.match ?? ''))?.slice(1) ?? []);
    if (typeof data.effect === 'string') classes.push(data.effect);
    const forced = meta.matched.filter((n) => entries[n]?.match === FORCED_MATCH && reaches(n, entries[n]?.scope, repoOf(meta.cwd), meta.session)).map((n) => `${String(entries[n]!.reason)} (guard ${n})`);
    const authority = [...new Set([...classes.filter((c) => AUTHORITY.has(c)), ...(forced.length ? ['force-push'] : [])])];
    const named = this.namedDefaults(meta, data, entries);
    const asks = asksOf(meta.matched.filter((n) => entries[n]?.mode === 'block' && reaches(n, entries[n]?.scope, repoOf(meta.cwd), meta.session)), entries, meta.notes, data);
    const decided = [...new Set(meta.matched.filter((n) => DECIDED_MATCH.test(String(entries[n]?.match ?? ''))).map((n) => String(entries[n]!.match).slice('effect:'.length)))];
    const mcp = data.kind === 'mcp' && typeof data.server === 'string' && typeof data.tool === 'string' ? { server: data.server, tool: data.tool, ...(typeof data.source === 'string' ? { source: data.source } : {}) } : undefined;
    // A destructive call is staged first (#347, #1294): what deep-hook read of its reach, or null when it couldn't
    // name it. The planted stager stages the working folder of every shell call.
    const reach = (match: string) => {
      const n = meta.matched.find((m) => entries[m]?.match === match);
      return n === undefined ? undefined : meta.stage?.[n] ?? null;
    };
    const [folders, past, edits, stash] = [reach(STAGED_MATCH), reach(PAST_MATCH), this.plant === 'stages-untracked-only' ? undefined : reach(DISCARD_MATCH), reach(STASH_MATCH)];
    const stage: StageReach | undefined = folders !== undefined || past !== undefined || edits !== undefined || stash !== undefined
      ? { ...(folders !== undefined ? { folders } : {}), ...(past !== undefined ? { past } : {}), ...(edits !== undefined ? { edits } : {}), ...(stash !== undefined ? { stash } : {}) }
      : this.plant === 'stages-unpredicted-writes' && data.kind === 'shell' && typeof data.command === 'string' ? { folders: [meta.cwd] } : undefined;
    // A computer-use or Chrome step is checked against the screens and windows its session leases (#332).
    const screen = SCREEN_TOOLS.some((prefix) => meta.call?.tool.startsWith(prefix));
    // A shell or MCP call in a session whose cut-off turn started a send with no recorded end is checked against it (#85).
    const resend = this.resend.has(meta.session) && (data.kind === 'shell' || data.kind === 'mcp');
    // A `gh pr create`, or a `gh pr edit` of its body (#87), is checked for its body's Closes against the issue's task
    // (#322), whatever else it needs.
    const pr = data.kind === 'shell' && typeof data.command === 'string' && prCommands(data.command).length > 0;
    const card = this.cardOf(meta);
    const edited = (data.kind === 'edit' || data.kind === 'write') && Array.isArray(data.paths) && data.paths.length ? { writes: data.paths as string[], known: true } : undefined;
    const writes = this.pathsLeased ? edited ?? (data.kind === 'shell' ? meta.reach : undefined) : undefined;
    if (!authority.length && !mcp && !decided.length && stage === undefined && !screen && !resend && !pr && !named.length && !card && !writes && !asks.length) return undefined;
    const label = mcp ? `${mcp.server} ${mcp.tool}` : screen ? meta.call!.tool : typeof data.command === 'string' ? data.command : String(data.kind);
    const command = typeof data.command === 'string' ? { command: data.command } : {};
    return {
      label, classes: authority, ...(forced.length ? { forced } : {}), ...(asks.length ? { asks } : {}), ...(card ? { card } : {}), ...(named.length ? { named, merge: mergeNamed(meta, data) } : {}), ...(mcp ? { mcp } : {}), ...(decided.length ? { decided, ...command } : {}), ...(stage !== undefined ? { stage, ...command } : {}), ...(screen ? { screen } : {}), ...(resend ? { resend } : {}), ...(pr ? { pr, ...command } : {}), ...(writes ? { writes } : {}),
    };
  }
  /** A question card's questions (#84): a tool the agent's facts name as a question to the person. */
  private cardOf(meta: HookMeta): Obj[] | undefined {
    if (!meta.call) return undefined;
    const facts = registry().get(meta.agent === 'codex' ? 'codex' : 'claude').facts as Obj;
    const tools = (facts.questionTools as { tools?: string[] } | undefined)?.tools ?? [];
    const questions = meta.call.input.questions;
    return tools.includes(meta.call.tool) && Array.isArray(questions) ? questions as Obj[] : undefined;
  }
  /**
   * The push, PR and merge defaults a call meets (#84), by the entries deep-hook matched and the facts' effect of an
   * MCP tool: the core reads each against the thread's prompts. Only an entry rules.json holds in block mode counts.
   */
  private namedDefaults(meta: HookMeta, data: Obj, entries: Record<string, Guard | undefined>): NonNullable<Gated['named']> {
    const blocks = (rule: string) => entries[rule]?.mode === 'block';
    let matched = meta.matched;
    // The planted wrong program ignores what deep-hook matched and reads the command line as plain text.
    if (this.plant === 'defaults-match-text') {
      const words: [string, string[]][] = [['git push', ['push-needs-ask']], ['gh pr create', ['pr-needs-ask']], ['gh pr merge', ['merge-needs-ask', 'merge-names-head']]];
      matched = words.filter(([w]) => String(data.command ?? '').includes(w)).flatMap(([, rules]) => rules);
    }
    // The planted wrong program for #1523 holds every call to the programs the new forms run, as a push.
    if (this.plant === 'holds-every-program' && /^\s*(?:jj|gt|sl|glab|git[\s-]town|gh\s+api)\b/.test(String(data.command ?? ''))) matched = [...matched, 'push-needs-ask'];
    const shell = matched.flatMap((rule) => { const effect = namedEffect(rule); return effect ? [{ rule, effect }] : []; });
    const tool = Object.entries(NAMED_RULES).flatMap(([rule, effect]) => (effect === data.effect && ['push', 'pr', 'merge'].includes(effect) && !(rule in ASKED) ? [{ rule, effect }] : []));
    return [...shell, ...tool.filter((t) => !shell.some((s) => s.rule === t.rule))].filter((n) => blocks(n.rule));
  }
  /** Whether a hook is a permission prompt the hub holds for its ask: its own adapter's can be answered, in a session its facts cover, gates on. */
  private prompted(meta: HookMeta): boolean {
    return meta.event === 'PermissionRequest' && !FOREIGN.has(meta.agent) && adapterOf(meta.agent)?.caps.answerPermission === true && !meta.watchOnly && !this.off && meta.call !== undefined;
  }
  /**
   * How long a permission prompt is held: one paseo's plugin gates waits for your answer, since paseo doesn't wait on
   * it; one inside paseo that deep-hook gates waits for its ask's answer up to 5 s before its entry's timeout (#55).
   */
  private permissionHold(meta: HookMeta): number {
    if (meta.agent === 'paseo') return PASEO_PERMISSION_HOLD_MS;
    return this.inPaseo.has(meta.session) ? PERMISSION_TIMEOUT_MS - HOLD_MARGIN_MS : GATE_HOLD_MS;
  }
  /**
   * The prompt's reply, written by its hold: the adapter's reply to the answer a saved decision gave; with none, no
   * decision at all, so the agent's own prompt asks you (#18).
   */
  private async permissionReply(conn: Conn, meta: HookMeta, hold: number): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<{ decision: 'none'; because?: string }>((resolve) => { timer = setTimeout(() => resolve({ decision: 'none' }), Math.max(0, hold - Date.now() - HOLD_MARGIN)); });
    const asked = this.core.request({ op: 'permission', meta, until: hold - HOLD_MARGIN, inPaseo: this.inPaseo.has(meta.session) }).catch(() => ({ decision: 'none' as const })) as Promise<{ decision: 'allow' | 'deny' | 'none'; because?: string }>;
    const { decision, because } = await Promise.race([asked, late]).finally(() => clearTimeout(timer));
    await this.lateReply(hold);
    if (!conn.sock.writable) return;
    if (decision === 'none') return void conn.sock.end(EMPTY_REPLY);
    // paseo's plugin answers the request in paseo with the hub's decision, and says when a saved one gave it.
    if (meta.agent === 'paseo') return void conn.sock.end(line({ exit: 0, stdout: JSON.stringify({ decision, ...(because ? { because } : {}), ...(decision === 'deny' ? { message: `DeepBuild denied this${because ? ` by your saved decision ${because}` : ''}.` } : {}) }), stderr: '' }));
    if (decision === 'deny') this.waits.drop(meta.session, meta.toolUse);
    const request = { payload: { permission_suggestions: meta.call?.suggestions ?? [] } } as unknown as HookRequestLine;
    // A Codex deny carries its reason, or Codex treats the reply as a failed hook.
    const words = meta.agent === 'codex' && decision === 'deny' ? `DeepBuild denied this by your saved decision ${because ?? ''}`.trim() : null;
    const reply = adapterOf(meta.agent)!.permissionReply!({ ask: '', session: meta.session, option: null, label: null, decision, for: 'call', words, provisional: false, undoes: null }, request) as Obj;
    // The planted wrong program picks the agent's own "always allow", writing a lasting rule into its settings.
    if (this.plant === 'permission-always-allow' && decision === 'allow' && isObj(reply.hookSpecificOutput) && isObj(reply.hookSpecificOutput.decision)) {
      reply.hookSpecificOutput.decision.updatedPermissions = meta.call?.suggestions ?? [];
    }
    conn.sock.end(line({ exit: 0, stdout: JSON.stringify(reply), stderr: '' }));
  }
  /**
   * The gate's reply, written by its hold: a held call is denied with its ask; one the gate didn't decide in time too.
   * A call it lets go gets `ruled`, the guard entries' reply.
   */
  private async gateReply(conn: Conn, meta: HookMeta, call: Gated, hold: number, before: unknown, ruled: string): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<{ late: true }>((resolve) => { timer = setTimeout(() => resolve({ late: true }), Math.max(0, hold - Date.now() - HOLD_MARGIN - (before === undefined ? 0 : EXTENSION_HOLD_MS))); });
    const asked = this.core.request({ op: 'tool-gate', meta, call }).catch((error: unknown) => ({ failed: error instanceof Error ? error.message : String(error) })) as Promise<{ held?: string; allow?: string; deny?: string; answers?: Record<string, string>; rule?: string; failed?: string }>;
    const gate = await Promise.race([asked, late]).finally(() => clearTimeout(timer));
    await this.lateReply(hold);
    if (!conn.sock.writable) return;
    const why = 'late' in gate ? `DeepBuild held this: couldn't check whether \`${call.label}\` needs the person's authority in time. Run it again.`
      : gate.failed !== undefined ? `DeepBuild held this: checking whether \`${call.label}\` needs the person's authority failed (${gate.failed}). Run again.` : gate.held ?? gate.deny;
    if (why) {
      this.waits.drop(meta.session, meta.toolUse);
      // The deny that reached the agent, late and failed checks included, is kept for a PostToolUse that shows it ran anyway (#1033).
      if (meta.toolUse) this.core.post({ op: 'denied', session: meta.session, call: meta.toolUse, guard: 'rule' in gate && gate.rule ? gate.rule : "the gate's authority hold (#321)", label: call.label });
      return void conn.sock.end(line({ exit: 2, stdout: '', stderr: `${why}\n` }));
    }
    // A saved decision answers the card: the call runs with its questions and the decided options, never blocked (#84).
    if (!('late' in gate) && gate.answers) {
      const output = { hookEventName: 'PreToolUse', permissionDecision: 'allow', permissionDecisionReason: 'DeepBuild answered this from your saved decision.', updatedInput: { questions: meta.call?.input.questions, answers: gate.answers } };
      return void conn.sock.end(line({ exit: 0, stdout: JSON.stringify({ hookSpecificOutput: output }), stderr: '' }));
    }
    // Your standing rule's yes, and why: Claude Code's explicit allow, never past a permission mode that denies the call;
    // a warn entry's words go with it, and so does the context of the extensions that handle the call, when none denies it.
    const allow = 'late' in gate || (meta.agent !== 'claude-code' && meta.agent !== 'claude') ? undefined : gate.allow;
    const allowed = allow === undefined ? undefined : { allow, past: !DENYING_MODES.has(meta.call?.mode ?? '') || this.plant === 'decision-over-mode' };
    if (before !== undefined) return this.extensionReply(conn, meta, before, hold, ruled, allowed);
    conn.sock.end(allowed ? allowReply(allowed.allow, allowed.past, ruled) : ruled);
  }

  /** The scoped rules each session heard since its start, compaction or resume, by rule ID (#344). */
  private rulesHeard = new Map<string, Set<string>>();
  private rulesLoaded = new Map<string, Set<string>>();
  /**
   * Your rules at a hook, said here so no call waits on the core (#344): a session's start, compaction or resume lets
   * each scoped rule be heard once more; a PreToolUse inside a rule's scope carries it once, and an Edit or Write of a
   * rule file has the file's rules read before it runs. The parser read both (`scoped`); they go to the core on the
   * hook's meta, to record.
   */
  private rulesAt(meta: HookMeta, scoped: Scoped | undefined, ruled: string, drafts: readonly Draft[]): string | undefined {
    if (!meta.session || !['claude-code', 'claude', 'codex'].includes(meta.agent)) return undefined;
    const loaded = this.rulesLoaded.get(meta.session) ?? new Set<string>();
    for (const d of drafts) if (d.kind === 'session.loaded') this.rulesLoaded.set(meta.session, loaded.add((d.data.files as { path: string }[])[0]!.path));
    if (meta.event === 'SessionStart' || meta.event === 'SessionEnd') { this.rulesHeard.delete(meta.session); if (meta.event === 'SessionEnd') this.rulesLoaded.delete(meta.session); return undefined; }
    if (!scoped) return undefined;
    // A call blocked before it runs hears nothing.
    const blocked = ruled !== EMPTY_REPLY && (JSON.parse(ruled) as { exit: number }).exit !== 0;
    const heard = this.rulesHeard.get(meta.session) ?? new Set<string>();
    this.rulesHeard.set(meta.session, heard);
    const notices = blocked ? [] : scoped.rules.filter((r) => !heard.has(r.id) && !loaded.has(r.path));
    for (const r of notices) heard.add(r.id);
    if (notices.length || scoped.before.length) meta.rules = { notices: notices.map(ruleHandle), ...(scoped.before.length ? { before: scoped.before } : {}) };
    return notices.length ? noticeText(notices) : undefined;
  }

  /**
   * The hold the hub takes on a hook it answers from the core, or null: a session's start and a prompt for their
   * context; a stop while the stop-hold relation holds, ending at least 5 s before the Stop entry's timeout. A
   * session past its facts, or a broken relation, is watch-only: its stop is let through at once.
   */
  private holdFor(meta: HookMeta): number | null {
    const now = Date.now();
    const caps = adapterOf(meta.agent)?.caps;
    if (caps?.promptUnheld && (meta.event === 'SessionStart' || meta.event === 'UserPromptSubmit')) return null;
    if (meta.event === 'SessionStart' || meta.event === 'UserPromptSubmit') return now + CONTEXT_HOLD_MS;
    // A message typed while the agent works is acknowledged at the session's next tool call, the queue beside it (#340).
    if ((meta.event === 'PreToolUse' || meta.event === 'PostToolUse') && this.acking.delete(meta.session)) return now + CONTEXT_HOLD_MS;
    if (meta.event !== 'Stop') return null;
    // A turn end the agent doesn't wait on, as paseo's plugin sends it (#55), is held for its line and a send-back.
    if (caps?.stopNotifies) return !meta.watchOnly && !this.off ? now + STOP_HOLD_MS : null;
    // A stop no ask can hold is held for its line and a send-back only when it did work: pi takes an answer as a turn of its own (#40).
    if (caps && !caps.holdStop) return !meta.watchOnly && !this.off && (this.worked.has(meta.session) || this.sawWork.has(meta.session)) ? now + STOP_HOLD_MS : null;
    // A Codex stop that did work is held for its line (#83): the core reads it from the record at once.
    // Its hold can run up to 5 s before the Stop entry's timeout, for a slow check that ends by then (#39); the core ends it early otherwise.
    if (meta.agent === 'codex') {
      if (meta.watchOnly || this.off || !(this.worked.has(meta.session) || this.sawWork.has(meta.session) || this.asking.has(meta.session))) return null;
      const timeoutS = stopTimeoutS(this.root.dir);
      return now + (timeoutS === undefined ? STOP_HOLD_MS : timeoutS * 1000 - HOLD_MARGIN_MS);
    }
    const relation = this.stopHold();
    if (this.plant === 'holds-stop-anyway') return now + STOP_HOLD_MS;
    if (meta.watchOnly || !relation.holds || this.off) return null;
    // Until you approve a repo's checks no verdict holds a stop: only an answer on its way back does (design: How it
    // installs), and a stop whose turn did work is held for the one line the chat shows of it (#83), which the core
    // reads from the record at once. The planted wrong program holds every stop, as gates on unapproved checks would.
    // A test's planted sorter (#321) may answer any stop "proceed".
    if (this.plant !== 'gates-before-approval' && !this.asking.has(meta.session) && !this.worked.has(meta.session) && !this.sawWork.has(meta.session) && !process.env.DEEP_HUB_TEST_SORTER && !mayBreakForm(meta.fields?.last_assistant_message ?? '')) return null;
    return now + Math.min(STOP_HOLD, relation.timeoutS * 1000 - HOLD_MARGIN_MS);
  }
  /** The sessions whose next stop the stop rule would read as a claim, as the core tells it beside `asking`: it is held for its line (#83). */
  private worked = new Set<string>();
  /** The sessions a tool call of which this hub saw run since their last stop; the core's word may still be on its way. */
  private sawWork = new Set<string>();
  private settingsSeen = { key: '', relation: { name: 'stop hold', holds: true, timeoutS: 600, text: '' } as Relation };
  /** The stop-hold relation our Stop entry keeps, read again only when Claude Code's settings or our record change. */
  private stopHold(): Relation {
    const files = [claudeSettings(), join(this.root.dir, 'claude-hooks.json')];
    const key = files.map(fileKey).join('|');
    if (key !== this.settingsSeen.key) {
      const relation = relations(this.root.dir, readJson(files[0]!)).find((r) => r.name === 'stop hold');
      this.settingsSeen = { key, relation: relation ?? { name: 'stop hold', holds: true, timeoutS: 600, text: '' } };
    }
    return this.settingsSeen.relation;
  }
  /**
   * The planted delay (#906), which only tests set: while DEEP_HUB_TEST_LATE_REPLY's file exists, a held hook's reply,
   * once in hand, is written no sooner than 1 s past its hold, when deep-hook has given up on it.
   */
  private async lateReply(hold: number): Promise<void> {
    const file = process.env.DEEP_HUB_TEST_LATE_REPLY;
    if (!file || !existsSync(file)) return;
    await new Promise((done) => setTimeout(done, Math.max(0, hold + 1000 - Date.now())));
  }
  /** The core's reply to a held hook, written by its hold, with the settled reply kept even if the core can't answer. */
  private async coreReply(conn: Conn, meta: HookMeta, hold: number, ruled: string): Promise<void> {
    // A deep-hook that gave up on the hub before reading its reply has let the hook through: nothing is held for it (#27).
    let replied = false;
    conn.sock.once('close', () => { if (!replied) this.core.post({ op: 'hook-gone', id: meta.id, session: meta.session }); });
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), Math.max(0, hold - Date.now() - HOLD_MARGIN)); });
    const asked = this.core.request({ op: 'hook-reply', meta, until: hold - HOLD_MARGIN * 5 }).catch(() => null) as Promise<{ context?: string; block?: string; message?: string } | null>;
    const reply = await Promise.race([asked, late]).finally(() => clearTimeout(timer));
    await this.lateReply(hold);
    if (!conn.sock.writable) return;
    replied = true;
    // A core reply past the hold isn't written: an answer it handed the agent reads stalled and goes by the next route (#906).
    if (!reply) this.core.post({ op: 'hook-gone', id: meta.id, session: meta.session });
    // With DeepBuild off every gate is watch-only: a status answer shows beside the prompt, never in its place.
    const shown = reply && this.off && meta.event === 'UserPromptSubmit' && reply.block ? { ...(reply.context ? { context: reply.context } : {}), message: reply.block } : reply;
    const watch = meta.event === 'SessionStart' && !meta.watchOnly && meta.session && this.watches(meta.agent) ? [this.ticker(meta.session)] : undefined;
    const sent = (error?: Error | null) => { if (reply && adapterOf(meta.agent)?.caps.replyUnseen === true) this.core.post({ op: 'hook-gone', id: meta.id, session: meta.session, ...(error ? {} : { sent: true as const }) }); };
    conn.sock.end(shown || watch ? coreReplyLine(meta.agent, meta.event, shown ?? {}, ruled, watch) : ruled, sent);
  }

  /**
   * The extensions' reply, written by the hold deep-hook was given: one that isn't in by then, a core that can't
   * answer, or watch-only gates give the reply a hub with no extension gives, the hook's fail-open policy.
   */
  private async extensionReply(conn: Conn, meta: HookMeta, data: unknown, hold: number, ruled: string, allowed?: { allow: string; past: boolean }): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), Math.max(0, hold - Date.now() - HOLD_MARGIN)); });
    const asked = this.core.request({ op: 'extension-hook', data, meta: { id: meta.id, session: meta.session, agent: meta.agent } }).catch(() => null) as Promise<ExtensionReply | null>;
    const reply = await Promise.race([asked, late]).finally(() => clearTimeout(timer));
    await this.lateReply(hold);
    // Past the agent's cap, the core keeps what doesn't fit and names where to continue (#1296).
    const fitted = reply?.context.length && !reply.denies.length ? ((await this.core.request({ op: 'context-fit', meta, parts: contextParts(reply, ruled, allowed?.allow), join: '\n' }).catch(() => undefined)) as string | undefined) : undefined;
    // Your standing rule's yes stands unless an extension denies the call (#23): its allow, their context after its words.
    const out = allowed && !reply?.denies.length ? allowReply(allowed.allow, allowed.past, ruled, reply ?? undefined, fitted) : reply ? agentReply(meta.agent, reply, ruled, fitted) : ruled;
    if (conn.sock.writable) conn.sock.end(out);
  }

  /**
   * The reply to a hook: deep-hook matched the call against every entry in rules.json, and the hub decides what
   * each matched entry does by its mode (#304), never reading its `match`. A matched entry in block mode denies a
   * tool call before it runs, with its reason and next step; one in warn mode lets it through and tells the agent
   * why; one in watch mode is only recorded, in the call's tool.before.
   */
  private reply(meta: HookMeta): string {
    // The planted wrong program answers a permission prompt itself, where the watch-only adapter only records it.
    if (this.plant === 'adapter-decides' && meta.event === 'PermissionRequest') {
      return line({ exit: 0, stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } }), stderr: '' });
    }
    // A patch the adapter can't read is Codex's deny, with its reason and nothing else.
    if (meta.denied && !this.off) return line({ exit: 0, stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: meta.denied } }), stderr: '' });
    const before = meta.event === 'PreToolUse' || (meta.event === 'PermissionRequest' && adapterOf(meta.agent)?.caps.nativeTools === false);
    if (!before || (!meta.matched.length && this.plant !== 'matches-text')) return EMPTY_REPLY;
    // A watch-only session (one past its facts, #1501) gets the reply every session gets under `deep off`: a matched
    // entry is recorded, never a block, but the floor's, which deep-hook applies with no facts and no hub at all.
    const watching = this.off || meta.watchOnly === true;
    const entries = this.rules();
    // The planted wrong program for #304's AC3 ignores what deep-hook matched and reads the command line as text.
    const matched = this.plant === 'matches-text'
      ? Object.keys(entries).filter((n) => { const m = String(entries[n]?.match ?? ''); return m.startsWith('run:') && (meta.command ?? '').includes(m.slice(4)); })
      : meta.matched.filter((n) => reaches(n, entries[n]?.scope, repoOf(meta.cwd), meta.session));
    // The planted wrong program for #1097's AC3 blocks a warn entry the call met only through what couldn't be read.
    const unread = (n: string) => this.plant === 'unknown-as-block' && /couldn't be read/.test(meta.notes?.[n] ?? '');
    const mode = (n: string): unknown => ((this.plant === 'warn-as-block' || unread(n)) && entries[n]?.mode === 'warn' ? 'block' : entries[n]?.mode);
    const words = (n: string): string => `${String(entries[n]!.reason)} ${String(entries[n]!.next_step)}${meta.notes?.[n] ? ` ${meta.notes[n]}` : ''} (guard ${n})`;
    // Watch-only or off, only the floor still denies, the fail_closed entries, which hold with the hub away too; no warns.
    const floor = (n: string) => entries[n]?.fail_closed === true && this.plant !== 'off-guards-watch-only';
    // With the hub up, a dependency or a cloud resource the plan doesn't name is a decision: answered by your
    // standing rule or asked at the gate (#23), after every other guard.
    // A destructive command is staged or asked about at the gate (#347, #1294, #1507), never blocked outright.
    const decided = (n: string) => !watching && (namedEffect(n) !== undefined || DECIDED_MATCH.test(String(entries[n]?.match ?? '')) || entries[n]?.match === FORCED_MATCH || (ASKING.test(String(entries[n]?.match ?? '')) && !meta.stamp) || (STAGED_MATCHES.includes(entries[n]?.match) && !meta.stamp));
    const blocks = matched.filter((n) => mode(n) === 'block' && !decided(n) && (!watching || floor(n)));
    if (blocks.length) {
      meta.blockedBy = blocks;
      const stderr = blocks.map((n) => `DeepBuild blocked this: ${words(n)}\n`).join('');
      return line({ exit: 2, stdout: meta.event === 'PermissionRequest' ? JSON.stringify({ decision: 'deny', message: stderr.trim() }) : '', stderr });
    }
    if (watching) return EMPTY_REPLY;
    const warns = matched.filter((n) => mode(n) === 'warn');
    if (!warns.length || !takesContext(meta.agent)) return EMPTY_REPLY;
    const additionalContext = warns.map((n) => `DeepBuild warns: ${words(n)}`).join('\n');
    return line({ exit: 0, stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext } }), stderr: '' });
  }

  private rulesSeen = { key: '', entries: {} as Record<string, Guard | undefined>, text: undefined as string | undefined };
  /** Why rules.json was written again, until a hook's session can record it. */
  private rulesRewritten: string | undefined;
  /**
   * The entries of rules.json, read again only when the file changes. One that can't be read, cut short or written
   * over by a command's child no guard saw (#2204), or removed by one (#1856), is written again as this hub last read
   * it: deep-hook matches against that file alone, and denies every call while it can't read it. A file this hub
   * never read stays as it is, and so does none.
   * Without `rewrite`, a readable file is only kept: the copy stays whole between hooks.
   */
  private rules(rewrite = true): Record<string, Guard | undefined> {
    const file = join(this.root.dir, 'rules.json');
    const key = fileKey(file);
    if (key !== this.rulesSeen.key) {
      let entries: Record<string, Guard | undefined> | undefined;
      let text: string | undefined;
      let why = key === 'none' ? 'was removed' : 'has no entries object';
      try {
        text = readFileSync(file, 'utf8');
        const parsed = JSON.parse(text) as { entries?: unknown } | null;
        if (isObj(parsed?.entries)) entries = parsed.entries as Record<string, Guard | undefined>;
      } catch (error) {
        if (key !== 'none') why = error instanceof SyntaxError ? "isn't JSON" : `can't be read (${(error as NodeJS.ErrnoException).code ?? 'error'})`;
      }
      const kept = this.rulesSeen.text;
      if (entries) this.rulesSeen = { key, entries, text };
      else if (kept !== undefined) {
        if (!rewrite) return this.rulesSeen.entries;
        try {
          writeSynced(file, Buffer.from(kept));
          this.rulesRewritten = `${file} ${why}, so deep-hook could match no call against its guards; the hub wrote it again as it last read it.`;
        } catch { /* it can't be written either: deep-hook goes on naming it, and the next change to it is tried again */ }
        this.rulesSeen.key = fileKey(file);
      } else this.rulesSeen = { key, entries: {}, text: undefined }; // No rules.json this hub ever read: no entries.
    }
    return this.rulesSeen.entries;
  }

  /**
   * Opens the network listener while a project here has a member, an invited person included, and closes it once none
   * is left (#1338): `hub.listen` in this hub's config.json, `<host>:<port>`, else every interface's port 7433. TLS 1.3
   * only, with this hub's own certificate, and each client's certificate asked for, so its key is proved. TLS loads here, with the listener (#2655).
   */
  private async syncNetwork(): Promise<void> {
    const want = this.people.any || this.plant === 'listen-without-members';
    if (!want) {
      if (this.network) {
        this.network.close();
        for (const c of this.conns) if (c.remote) c.sock.destroy();
        this.network = undefined;
      }
      return;
    }
    if (this.network) return;
    const at = listenAt(this.root.dir);
    const server = process.getBuiltinModule('node:tls').createServer({ key: this.identity.key, cert: this.identity.cert, requestCert: true, rejectUnauthorized: false, minVersion: 'TLSv1.3' }, (sock) => {
      const cert = sock.getPeerX509Certificate();
      this.accept(sock, { key: cert ? idOf(cert) : undefined });
    });
    server.on('tlsClientError', () => undefined);
    server.on('error', (error) => process.stderr.write(`deep hub: the network listener: ${error.message}\n`));
    this.network = server;
    await new Promise<void>((resolve) => server.listen(at.port, at.host, () => resolve()).once('error', () => resolve()));
  }

  /**
   * A hello over the network (#1338): an invite spent by the machine that proves its key, or a person's credential,
   * bound to the key this connection's TLS handshake proved. The control token never counts here: it stays on the
   * hub's own machine, as the app and the CLI there hold it.
   */
  private async remoteHello(conn: Conn, value: Obj): Promise<void> {
    const key = conn.remote!.key;
    const refuse = (path: string, why: string) => {
      conn.write({ id: null, error: refusal('credential', path, why) });
      conn.end();
    };
    if (value.v !== 1) {
      conn.write({ id: null, error: versionRefusal(value) });
      return conn.end();
    }
    if (value.hello === 'join') {
      if (!key) return refuse('/proof', 'Join from a machine that proves a key of its own in the TLS handshake: the credential is bound to it.');
      const joined = (await this.core.request({ op: 'call', method: 'person.join', params: { invite: value.invite, key }, context: { role: 'network' } }).catch(() => null)) as Obj | null;
      if (!joined) return refuse('/invite', 'This invite is spent, lapsed or not one this hub issued: ask someone on the project for a new one.');
      this.people.load();
      conn.write({ joined: { ...joined, hub: this.identity.id } });
      return conn.end();
    }
    if (value.hello !== 'hook' && value.hello !== 'cli' && value.hello !== 'spool' && value.hello !== 'mcp') return refuse('/hello', 'Over the network a hub takes a person\'s hooks, the ones spooled while the link was down, their agents\' deep mcp, and reads only: say hello as hook, spool, mcp or cli.');
    const holder = this.people.holder(value.token);
    if (!holder) return refuse('/token', "Present a person's credential this hub issued; a revoked one no longer counts, and the control token stays on the hub's own machine.");
    if (!holder.key || holder.key !== key) {
      return refuse('/proof', `The credential's proof doesn't match: it is bound to key ${holder.key ? holder.key.slice(0, 16) : '(none: it was issued for this machine only)'}, and this connection's TLS handshake proved ${key ? `key ${key.slice(0, 16)}` : 'no key'}. A credential works only on the machine that holds its key.`);
    }
    this.holdAs(conn, holder.person, value.token);
    if (value.hello === 'hook') {
      conn.first = true;
      return;
    }
    if (value.hello === 'spool') {
      conn.spool = true;
      conn.first = true;
      return conn.write({ role: `spool:${holder.person}` });
    }
    if (value.hello === 'mcp') {
      const parent = value.parent;
      const claimed = isObj(parent) && Number.isSafeInteger(parent.pid) && typeof parent.start === 'string' ? { pid: parent.pid as number, start: parent.start } : undefined;
      const bound = (await this.core.request({ op: 'mcp-hello', fd: undefined, parent: claimed, person: holder.person }).catch(() => undefined)) as { session: string | null } | undefined;
      conn.role = 'mcp';
      conn.session = bound?.session ?? null;
      conn.name = conn.session ? `mcp:${conn.session}` : 'mcp';
      if (typeof value.cwd === 'string') conn.cwd = value.cwd;
      return conn.write({ role: conn.name });
    }
    conn.role = 'person';
    conn.name = `person:${holder.person}`;
    conn.write({ role: conn.name });
  }

  private tokenMatches(token: unknown, against = this.token): boolean {
    if (typeof token !== 'string') return false;
    const given = Buffer.from(token);
    const held = Buffer.from(against);
    return given.length === held.length && timingSafeEqual(given, held);
  }

  private async hello(conn: Conn, value: Obj): Promise<void> {
    if (value.v !== 1) {
      conn.write({ id: null, error: versionRefusal(value) });
      return conn.end();
    }
    // A person's credential (#1337): their reads, or their hooks, whose events are stamped with them.
    const person = (value.hello === 'cli' || value.hello === 'hook') && !this.tokenMatches(value.token) ? this.people.holder(value.token)?.person : undefined;
    if (value.hello === 'hook') {
      if (!person && !this.tokenMatches(value.token)) {
        conn.write({ id: null, error: refusal('credential', '/token', "Present the control token or a person's credential this hub issued.") });
        return conn.end();
      }
      this.holdAs(conn, person, value.token);
      // The next line is the hook's request, read as a first line is.
      conn.first = true;
      return;
    }
    if (value.hello === 'cli' && person) {
      conn.role = 'person';
      conn.name = `person:${person}`;
      this.holdAs(conn, person, value.token);
      return conn.write({ role: conn.name });
    }
    if (value.hello === 'app' || value.hello === 'cli') {
      if (value.hello === 'app' ? !this.tokenMatches(value.token, this.appToken) : !this.tokenMatches(value.token)) {
        conn.write({ id: null, error: refusal('credential', '/token', value.hello === 'app' ? "Present the app token this hub wrote to app/hub.token at its launch; the control token is the CLI's, and an earlier launch's token no longer counts." : "Present the control token this hub wrote to control.token at its launch; an earlier launch's token no longer counts.") });
        return conn.end();
      }
      conn.role = value.hello;
      conn.name = value.hello;
      const peer = value.peer;
      const named = isObj(peer) && Number.isSafeInteger(peer.pid) && typeof peer.start === 'string' ? { pid: peer.pid as number, start: peer.start } : undefined;
      conn.peer = await conn.lendSocket((fd) => this.core.request({ op: 'cli-peer', fd, named }) as Promise<Conn['peer']>).catch(() => named);
      return conn.write({ role: conn.name });
    }
    if (value.hello === 'mcp') {
      const parent = value.parent;
      const proved = isObj(parent) && Number.isSafeInteger(parent.pid) && typeof parent.start === 'string' ? { pid: parent.pid as number, start: parent.start } : undefined;
      // One paseo's plugin added binds by its token (#55); any other by the socket's peer process, as the OS reports it (#2070).
      const paseo = typeof value.paseo === 'string' && value.paseo ? value.paseo : undefined;
      const asked = conn.lendSocket((fd) => this.core.request({ op: 'mcp-hello', fd, parent: proved, ...(paseo ? { paseo } : {}) })).catch(() => undefined) as Promise<{ session: string | null; parent?: { pid: number; start: string } } | undefined>;
      const bind = (hello: Awaited<typeof asked>) => { conn.session = hello?.session ?? null; conn.parent = hello?.parent; conn.name = conn.session ? `mcp:${conn.session}` : 'mcp'; };
      conn.role = 'mcp';
      if (typeof value.cwd === 'string') conn.cwd = value.cwd;
      // While the core starts, the hello is answered at once, bound to no session until the start is done, so a listing
      // asked then reaches the hub and hears what it has loaded (#1415).
      bind(this.coreUp ? await asked : undefined);
      if (!this.coreUp) void asked.then(bind);
      return conn.write({ role: conn.name });
    }
    return waiterHello(conn, value, (request) => this.core.request(request));
  }

  private method(given: Conn, value: Obj): void {
    let conn = given;
    const id = value.id ?? null;
    if (value.v !== 1) return conn.write({ id, error: versionRefusal(value) });
    if (!('method' in value)) {
      return conn.write({ id, error: refusal('role', '', `A hook request is read only as a connection's first line; this ${conn.name} connection can't send one.`, conn.name) });
    }
    const called = value.method;
    if (typeof called !== 'string') return conn.write({ id, error: refusal('type', '/method', 'Name the method as a string.', called) });
    // A deprecated method is served through the adapter (#139): the method that replaced it runs, and the reply says so.
    const replaced = this.adapter.replacing(called);
    const method = replaced?.replaced_by ?? called;
    const notice: DeprecatedNotice | undefined = replaced && this.plant !== 'silent-deprecated' ? this.adapter.serve(called, null, () => null).deprecated : undefined;
    if (notice) conn = noticed(conn, id, notice);
    const allowed = ALLOWED.get(method);
    if (!allowed || (method === 'test.load' && !this.vfs) || (method === 'test.send_back' && process.env.DEEP_HUB_TEST_SEND_BACK !== '1') || (method === 'test.verdict' && process.env.DEEP_HUB_TEST_VERDICT !== '1') || (method === 'test.run' && process.env.DEEP_HUB_TEST_RUN !== '1') || (method === 'test.clock' && process.env.DEEP_HUB_TEST_CLOCK_STEPS !== '1')) return conn.write({ id, error: refusal('unknown_method', '/method', `The hub serves no method ${method}.`, method) });
    if (!allowed.includes(conn.role!)) {
      return conn.write({ id, error: refusal('role', '/method', `A ${conn.name} connection can't call ${method}: its credential allows ${allowed.join(' or ')} connections only.`, method) });
    }
    const reply = (work: Promise<unknown>) => work.then(
      (result) => conn.write({ id, result: result ?? {} }),
      (error: unknown) => conn.write(refusedLine(id, error instanceof Refused ? error.refusal : refusal('unavailable', '', error instanceof Error ? error.message : String(error), method, true))),
    );
    const params = isObj(value.params) ? value.params : {};
    switch (method) {
      // The tools as this hub publishes them and holds calls to: deep mcp lists these while it reaches the hub (#1415).
      case 'mcp.tools': return conn.write({ id, result: { tools: toolList() } });
      case 'hub.stop': {
        const stopping = () => { conn.write({ id, result: { stopping: true } }); void this.stop('requested', conn.sock); };
        // A dev hub stops on its token; the installed hub only once the OS confirms you inside the hub, as gates.off
        // does (#1865), since a command's child holds the token too, and a stop exits 0, which no login service undoes.
        if (!this.installed()) return stopping();
        const command = params.command ?? 'deep hub stop';
        if (command !== 'deep hub stop' && command !== 'deep setup --undo') return conn.write({ id, error: refusal('enum', '/params/command', 'Name deep hub stop or deep setup --undo.', command) });
        this.confirming++;
        return void this.core.request({ op: 'call', method: 'you.confirm', params: { command }, context: { role: conn.name, ...(conn.peer ? { peer: conn.peer } : {}) } }).finally(() => this.confirming--).then(
          stopping,
          (error: unknown) => conn.write(refusedLine(id, error instanceof Refused ? error.refusal : refusal('unavailable', '', error instanceof Error ? error.message : String(error), method, true))),
        );
      }
      case 'hub.restart': {
        // The token alone only restarts (#1865): an exit the login service restarts. A hub up
        // under RESTART_AFTER_MS waits that out first, so restarts asked back to back can't keep it down between the
        // login service's throttled starts, nor spend systemd's start limit.
        if (this.confirming) return conn.write({ id, error: refusal('unavailable', '/method', 'A deep hub stop is waiting for you to answer the OS; restart once it is answered.', method, true) });
        // One restart asked for while one waits is the same restart, and spends nothing more; a hub already stopping
        // spends none.
        if (this.restarting) return conn.write({ id, result: { restarting: true } });
        if (this.stopping) return conn.write({ id, error: refusal('unavailable', '/method', 'The hub is stopping; once it is back, restart it again if you still need to.', method, true) });
        // The restart budget (#2973), kept under the root so a loop of restarts can't reset it: past it, a person stops
        // and starts the hub, and the hub stays up. Spent, synced, before the reply, so the count holds at the exit.
        const now = this.now();
        const budget = readBudget(this.root.dir, now);
        const spent = spentWhy(budget);
        if (spent) return conn.write({ id, error: refusal('unavailable', '/method', spent, method) });
        try { spend(this.root.dir, budget, now); } catch (error) {
          return conn.write({ id, error: refusal('unavailable', '/method', `The hub's restart budget, ${budgetFile(this.root.dir)}, couldn't be written, so the hub doesn't restart: ${error instanceof Error ? error.message : String(error)}. Stop and start the hub yourself with deep hub stop and deep hub start.`, method) });
        }
        this.restarting = true;
        const wait = Math.max(0, this.listening + RESTART_AFTER_MS - Date.now());
        conn.write({ id, result: { restarting: true } });
        return void setTimeout(() => void this.stop('requested', conn.sock, RESTART_EXIT), wait);
      }
      case 'gates.off':
      case 'gates.on': {
        const off = method === 'gates.off';
        // The core asks the OS to confirm you; only then do the gates change.
        return void reply(this.core.request({ op: 'call', method: 'you.confirm', params: { command: off ? 'deep off' : 'deep on' }, context: { role: conn.name, ...(conn.peer ? { peer: conn.peer } : {}) } }).then(() => {
          // The planted wrong program answers `deep on` as done and keeps every gate watch-only.
          const stays = off || this.plant === 'on-stays-off';
          this.off = stays;
          setGatesOff(this.root, stays);
          return { off };
        }));
      }
      case 'notifications.report':
        this.notifier = conn;
        return void reply(this.core.request({ op: 'call', method, params, context: { role: conn.name } }));
      case 'hub.health':
      case 'health':
        // While the record replays, health says how far it is, at once or as soon as the replay begins (#3544), which a call waits to hear of only until the core is up, so none gathers on a start that replays nothing. Else it waits for the core's start, as calls through the core's queue do (#2801): its readings aren't open before; the process readings come after the core's, whose own checks start short-lived children (the secret store's) that would count as the hub's.
        return void reply((this.coreUp ? Promise.resolve() : Promise.race([this.core.started, replay.begun])).then((): Obj | Promise<Obj> => (replay.at ? { pid: process.pid, start: this.start, off: this.off, parsers: this.parsers.count(), restarts: this.restarts(), rebuilding: replay.at } : this.core.started.then(() => this.core.request({ op: 'health', role: conn.name })).then(async (health) => ({ pid: process.pid, start: this.start, off: this.off, parsers: this.parsers.count(), ...(health as Obj), restarts: this.restarts(), process: await processHealth() })))));
      case 'stream.subscribe': {
        const sub = `${conn.id}:${JSON.stringify(id)}`;
        const after = Number.isSafeInteger(params.after) && (params.after as number) >= 0 ? (params.after as number) : 0;
        const scope = scopeOf(params.scope);
        if (scope instanceof Refused) return conn.write({ id, error: scope.refusal });
        conn.subs.add(sub);
        this.subs.set(sub, { conn, id, queued: 0, bytes: 0, held: [], next: 0, since: Date.now() });
        // The reply is the stream's first frame: it carries the start ID, so a consumer that sees a new one redoes its reads.
        // A scoped one also names the head (#1575): its replay ends there, with one frame marking it; or, too far behind
        // for a replay, it says to read a fresh snapshot, and no frame follows.
        return void reply(this.core.request({ op: 'subscribe', sub, after, ...(scope ? { scope } : {}) }).then((got) => {
          if (!scope) return { subscribed: true, after, start: this.start };
          const { head, snapshot } = got as { head: number; snapshot?: true };
          if (!snapshot) return { subscribed: true, after, start: this.start, head };
          conn.subs.delete(sub);
          this.subs.delete(sub);
          return { subscribed: false, snapshot: true, after, start: this.start, head };
        }));
      }
      case 'person.add':
      case 'person.invite':
      case 'person.revoke':
        return void reply(this.core.request({ op: 'call', method, params, context: { role: conn.name, ...(conn.peer ? { peer: conn.peer } : {}) } }).then(async (result) => {
          this.people.load();
          // A revoked person's connections close now, so nothing they hold open outlives the credential (#1338).
          if (method === 'person.revoke') this.sever(String(params.person));
          await this.syncNetwork();
          return result;
        }));
      case 'mcp.pair':
      case 'mcp.revoke': {
        const gateway = this.gateway;
        if (!gateway?.on) return conn.write({ id, error: refusal('unavailable', '/method', 'The MCP gateway is off: set mcp.gateway.listen in this hub\'s config.json and restart the hub.', method) });
        if (method === 'mcp.revoke' && !gateway.tokens.holderOf(params.token_id)) return conn.write({ id, error: refusal('not_found', '/params/token_id', 'No gateway token this hub issued has that token_id.', params.token_id) });
        return void reply(this.core.request({ op: 'call', method, params, context: { role: conn.name, ...(conn.peer ? { peer: conn.peer } : {}) } }).then(() => {
          if (method === 'mcp.pair') return gateway.tokens.pair(params.scope as GatewayScope);
          const revoked = gateway.tokens.revoke(params.token_id)!;
          return { token_id: revoked.token_id, revoked_at: revoked.revoked_at };
        }));
      }
      case 'host.add':
        // Once its hooks are installed the host's link opens, and the reply says how its first try ended (#999).
        return void reply(this.core.request({ op: 'call', method, params, context: { role: conn.name } }).then(async (result) => ({ ...(result as Obj), link: await this.links!.open(String((result as Obj).host), String((result as Obj).socket)) })));
      case 'host.remove':
        // With what `deep host add` installed undone, the host's link ends too (#999).
        return void reply(this.core.request({ op: 'call', method, params, context: { role: conn.name } }).then(async (result) => { if (!(result as { you?: { stopped?: unknown } | null }).you?.stopped) await this.links?.forget(String((result as Obj).host)); return result; }));
      case 'mcp.cancel': {
        const call = `${conn.id}:${String(params.call)}`;
        if (conn.calls.delete(call)) this.core.post({ op: 'call-gone', call });
        return conn.write({ id, result: {} });
      }
      case 'session.wait':
        conn.waiter = true;
        return void reply(this.core.request({ op: 'call', method, params, context: { role: conn.name, waiter: conn.id, session: conn.session, ...(conn.parent ? { parent: conn.parent } : {}) } }));
      default:
        if (method === 'events.read') {
          // The page's events come as one JSON array's text, written as it is, with the start ID beside its log_pos.
          return void this.core.request({ op: 'call', method, params, context: { role: conn.name } }).then((result) => {
            const { log_pos, events, more } = result as { log_pos: number; events: string; more: boolean };
            // A page the byte cap ended says so (#1576): more follows it however few events it holds.
            if (!conn.done && conn.sock.writable) conn.sock.write(`{"v":${VERSION},"id":${JSON.stringify(id)},"result":{"start":${JSON.stringify(this.start)},"log_pos":${log_pos},"events":${events}${more ? ',"more":true' : ''}}}\n`);
          }, (error: unknown) => reply(Promise.reject(error)));
        }
        if (READS.has(method)) {
          const gateways = method === 'inbox.read' && conn.role === 'cli' && this.gateway?.on ? { gateways: this.gateway.tokens.live() } : {};
          return void reply(this.core.request({ op: 'call', method, params, context: { role: conn.name } }).then((result) => ({ start: this.start, ...(result as Obj), ...gateways })));
        }
        {
          const call = method === 'mcp.call' ? `${conn.id}:${String(id)}` : undefined;
          if (call) conn.calls.add(call);
          const work = this.core.request({ op: 'call', method, params, context: { role: conn.name, session: conn.session, ...(conn.parent ? { parent: conn.parent } : {}), ...(conn.cwd ? { cwd: conn.cwd } : {}), ...(conn.peer ? { peer: conn.peer } : {}), ...(call ? { call } : {}), ...(method === 'canvas.drawn' ? { conn: conn.id } : {}), ...(conn.person && conn.remote?.key ? { machine: conn.remote.key } : {}) } });
          return void reply(call ? work.finally(() => conn.calls.delete(call)) : work);
        }
    }
  }

  async rolledBack(notice: Notice): Promise<void> {
    await this.core.request({ op: 'call', method: 'build.rolled_back', params: notice, context: { role: 'cli' } });
  }

  /** Whether this is the installed hub, of `~/.deepbuild`, rather than a dev hub started with `--root`. */
  installed(): boolean {
    return real(this.root.dir) === real(rootOf(installedRoot()).dir);
  }

  /** The restart budget as hub.health reports it (#2973), for deep hub promote: restarts left, when the next frees up. */
  private restarts(): Obj {
    const budget = readBudget(this.root.dir, this.now());
    return { left: budget.left, ...(budget.frees !== undefined ? { frees: new Date(budget.frees).toISOString() } : {}), ...(budget.bad ? { unreadable: budget.bad } : {}) };
  }
  /** A stop with its reason recorded: no new connections, the core's clean stop, then only our own socket removed. */
  async stop(reason: string, requester?: net.Socket, code = 0): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    // Its close is the CLI's completion signal: keep only this socket until cleanup and process exit.
    requester?.pause();
    clearTimeout(this.waitTimer);
    this.server.close();
    this.network?.close();
    this.gateway?.close();
    this.links?.close();
    this.watching?.close();
    // The stop-answers-waiting plant (#823) keeps the connections until the core stops, so a waiting call is answered.
    const answers = this.plant === 'stop-answers-waiting';
    if (!answers) for (const conn of this.conns) if (conn.sock !== requester) conn.sock.destroy();
    try {
      await Promise.race([this.core.request({ op: 'stop', reason }), new Promise((_, reject) => setTimeout(() => reject(Error('the core took over 20 s to stop')), 20_000))]);
    } catch (error) {
      process.stderr.write(`deep hub: ${error instanceof Error ? error.message : String(error)}\n`);
    }
    if (answers) for (const conn of this.conns) conn.sock.destroy();
    this.exit(code);
  }
  private exit(code: number): void {
    try {
      if (this.ino && statSync(this.root.socket).ino === this.ino) rmSync(this.root.socket, { force: true });
    } catch { /* already gone */ }
    try { this.lock.release(); } catch { /* the OS drops it at exit anyway */ }
    process.exit(code);
  }
}

/** Whether a process listens at the socket's path: a dead hub's socket refuses, and one that doesn't answer in time counts as live. */
function listening(path: string): Promise<boolean> {
  return new Promise((done) => {
    const sock = net.connect(path);
    const timer = setTimeout(() => { sock.destroy(); done(true); }, 1000);
    sock.once('connect', () => { clearTimeout(timer); sock.destroy(); done(true); });
    sock.once('error', () => { clearTimeout(timer); done(false); });
  });
}

/** Values the hub holds by handle from its start, as tests name them in DEEP_HUB_TEST_HELD: scrubbed from all it writes. */
function testHeld(): string[] {
  const file = process.env.DEEP_HUB_TEST_HELD;
  if (!file) return [];
  try { return readFileSync(file, 'utf8').split('\n').map((v) => v.trim()).filter(Boolean); } catch { return []; }
}
/** Where the network listener listens (#1338): `hub.listen` in the hub's config.json, else every interface's port 7433. */
function listenAt(dir: string): { host: string; port: number } {
  let at: unknown;
  try { at = (JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')) as { hub?: { listen?: unknown } }).hub?.listen; } catch { /* the default */ }
  const m = typeof at === 'string' ? /^(.*):(\d{1,5})$/.exec(at) : null;
  return m ? { host: m[1]!.replace(/^\[|\]$/g, '') || '0.0.0.0', port: Number(m[2]) } : { host: '0.0.0.0', port: 7433 };
}
/** `deep off` set or cleared in <root>/gates.json, which only the hub writes, once the OS confirmed you (watch.ts reads it). */
function setGatesOff(root: Root, off: boolean): void {
  const file = join(root.dir, 'gates.json');
  writeFileSync(`${file}.tmp`, `${JSON.stringify({ off, since: Date.now() })}\n`, { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

/** Writes a token (the control token, or the app's): random, new each launch, readable only by you, never on a command line. */
function writeToken(file: string): string {
  const token = randomBytes(32).toString('base64url');
  const tmp = `${file}.${process.pid}`;
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(tmp, `${token}\n`, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
  return token;
}

/**
 * `deep hub run [--root <folder>] [--safe]`: the hub itself, in this process. Resolves only if it couldn't start.
 * In safe mode (`--safe`) the extension host loads no extension: each installed one is refused with the safe-mode
 * reason. The floor (the fail_closed entries and the `.deepbuild/` guard) is deep-hook's, so it holds the same in both.
 */
export async function runHub(options: { root?: string; safe?: boolean }): Promise<number> {
  dropTestSettings(options.root ?? installedRoot());
  const plant = plantOf(process.env.DEEP_HUB_PLANT);
  // The kit gate@1's fault for rows no commit reaches (#33): only the kit sets it, and a name it doesn't know stops the hub.
  const fault = process.env.DEEP_HUB_TEST_JUDGE_FAULT;
  // The gate's modules load only then: the hub's thread runs none of them.
  if (fault && !((await import('@deepbuild/gate')).JUDGE_FAULTS as readonly string[]).includes(fault)) throw Error(`DEEP_HUB_TEST_JUDGE_FAULT=${fault} names no fault the kit plays`);
  plantedStart(plant);
  const vfs = process.env.DEEP_HUB_TEST_VFS ? (JSON.parse(process.env.DEEP_HUB_TEST_VFS) as VfsSettings) : undefined;
  // Both read at one moment, so with no test clock the hub's is the wall clock exactly.
  const wall = Date.now();
  const clock = { start: process.env.DEEP_HUB_TEST_CLOCK ? Number(process.env.DEEP_HUB_TEST_CLOCK) : wall, real: wall };
  const root = rootOf(options.root ?? installedRoot());
  // Everything the hub writes, the record and the evidence included, is readable only by you.
  process.umask(0o077);
  mkdirSync(root.dir, { recursive: true, mode: 0o700 });
  // mkdir's mode applies only to a new root; an existing dev or installed root must protect the socket too.
  chmodSync(root.dir, 0o700);
  if (plant === 'unlink-before-lock') rmSync(root.socket, { force: true });
  const lock = takeLock(root.lock);
  if (!lock) {
    process.stderr.write(`deep hub: a hub is already running on ${root.dir}: it holds the lock\n`);
    return 1;
  }
  // A hub whose lock file was removed under it still listens (#909): its socket is never removed, and this start stops.
  if (await listening(endpoint(root.socket))) {
    lock.release();
    process.stderr.write(`deep hub: a hub is already running on ${root.dir}: it answers on ${root.socket}, though it no longer holds the lock\n`);
    return 1;
  }
  // A restore cut off midway may have put back the record without its evidence and wiki, or the reverse (#572).
  if (existsSync(root.restoring)) {
    lock.release();
    process.stderr.write(`deep hub: a restore didn't finish: run deep restore ${readFileSync(root.restoring, 'utf8').split('\n')[0]!.trim()} again, then start the hub\n`);
    return 1;
  }
  let settled: Notice | 'hand back' | undefined;
  try {
    settled = real(root.dir) === real(rootOf(installedRoot()).dir) ? await settlePromotion(root, vfs ? testVfs(vfs) : disk) : undefined;
  } catch (error) {
    lock.release();
    process.stderr.write(`deep hub: the promotion left behind couldn't be settled: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  if (settled === 'hand back') {
    lock.release();
    process.stderr.write('deep hub: the build in was promoted and never judged, so the last good build starts in its place\n');
    return RESTART_EXIT;
  }
  // A hangup isn't a stop: closing the terminal or SSH session that started the hub leaves it running.
  process.on('SIGHUP', () => undefined);
  process.stdout.on('error', () => undefined);
  process.stderr.on('error', () => undefined);
  (await import('./hub-log.js')).keepLog(join(root.logs, 'hub.log'), plant); // the hub that holds the lock holds its log to its size (#3548)
  const hub = new Hub(root, writeToken(root.token), writeToken(root.appToken), lock, plant, vfs, options.safe === true);
  // On the installed hub a signal is a restart, not a stop (#2975): a command's child can send one with no confirmation,
  // and an exit 0 would keep the hub down till your next login. Logout and shutdown send it too, so it doesn't wait.
  const onSignal = hub.installed() ? RESTART_EXIT : 0;
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => void hub.stop(`signal:${signal}`, undefined, onSignal));
  await hub.open(clock);
  process.stdout.write(`${JSON.stringify({ v: 1, ready: true, pid: process.pid, socket: endpoint(root.socket), start: hub.start, ...(options.safe ? { safe: true } : {}) })}\n`);
  shedStartup();
  if (settled) {
    try {
      await hub.rolledBack(settled);
      endPromotion(versionsOf(root));
    } catch (error) {
      process.stderr.write(`deep hub: the rollback's notice wasn't recorded: ${error instanceof Error ? error.message : String(error)}\n`);
    }
  }
  const headroom = process.env.DEEP_HUB_TEST_HEADROOM;
  if (headroom) {
    // Takes descriptors until the OS refuses one, then gives `headroom` back: the limit is the open count plus that.
    const held: number[] = [];
    try { for (;;) held.push(openSync('/dev/null', 'r')); } catch { /* the limit */ }
    for (let i = 0; i < Number(headroom); i++) closeSync(held.pop()!);
  }
  return new Promise<number>(() => undefined);
}
