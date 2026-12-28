import { isKnownFailure, PROPOSAL_OPTIONS, proposalQuestion, YOURS_OPTIONS } from './unsilenced.js';
import type { HubEvents, HubRuntime, HookSchedule } from './hub-capabilities.js';
import type { AnswerDeliveryPort, StopJudgingPort, SessionStatePort, HubControlPort, SessionMemoryPort } from './hub-ports.js';
import { execFile } from 'node:child_process';
import { constants, existsSync, realpathSync } from 'node:fs';
import { open, realpath } from 'node:fs/promises';

import type { NumbersReads } from './numbers-port.js';
import type { AskTasks } from './ask-tasks.js';

import { isAbsolute, resolve } from 'node:path';

import { AskRefused, duration, HOLD_CHANGE, type Asks } from '@deepbuild/asks';

import { canonicalize, registry as schemas, sha256Hex, type JsonValue, type Schema } from '@deepbuild/contracts';
import { scrubText } from '@deepbuild/evidence';
import { installedIds, type ExtensionHost } from '@deepbuild/extension-host';
import type { Checkouts } from '@deepbuild/gate';
import { PERSONAL_READER, RecordError, type Connection, type RecordStore } from '@deepbuild/record';

import { predictionContradictions, type Prediction, type RunOutcome } from '@deepbuild/verdicts';
import { ASK_WAIT_MS, relations, words } from './claude-settings.js';

import { codexRelations, keepsCodexSettings } from './codex-settings.js';

import { revives } from './memory.js';

import { address, Holds } from './holds.js';
import type { Hosts } from './hosts.js';

import { couldDo, struck } from './could-do.js';

import { repoOf, type Root } from './paths.js';
import { editConfig } from './setup.js';
import { OWNER } from './people.js';

import { type About } from './standing.js';

import { aboutSessions, pageClaims, search, type IndexFill } from './search.js';

import { slackConfig, slackThread } from './reach.js';

import { DEPENDENCIES } from './gate-runner.js';
import { expectedMs } from './expected-ms.js';
import { Runs } from './runs.js';

import { Stacks } from './stacks.js';
import { Starts } from './starts.js';
import { checkArguments, nearest, toolList } from './tools.js';
import { codePage } from './codes.js';
import { fitted, limitOf, refusalFits, UNKNOWN, type Limit } from './reply-fit.js';
import { showCall } from './canvas.js';

import { Replicas } from './drive.js';

import { MAX_LINE, refuse, Refused, refusal, ulid, type CoreOptions, type Refusal } from './wire.js';
import type { CallContext, Stamp } from './session-types.js';
import { HubCanvas } from './hub-canvas.js';
import { docCommand, docSpec } from './doc-checks.js';
import type { CheckSpec } from '@deepbuild/conformance';
import { checksIn, isPlaytest, kindChecksIn, kindCommand, type Counts } from './spec-entries.js';
import { approvedSpec } from './approved-spec.js';
import { headOf, uncommittedIn } from './session-facts.js';
import { QUOTE_METHODS, QuoteChecks } from './quote-checks.js';

import { sql, letters, noWake, threadSql, unseenTools, type Obj, isObj, isUnder, asRefused } from "./hub-shared.js";

const FAST_LANE_MS = 10_000;
/** How long deep_kinds asks an agent to wait before it asks again while plug-ins load (#1415). */
const NOT_READY_RETRY_MS = 250;
const ASKED_SHOWN = 200;
const FINDINGS_SHOWN = 5;
const FINDING_SHOWN = 500;
export const INSTRUCTION_FILE = /^(?!(?:.*\/)?\.\.?(?:\/|$))((?:[\w.-]+\/)*(?:CLAUDE|AGENTS)\.md)(?=$|[\s:(])/;
const WIKI_CLAIM = /^wiki:[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_-]*)*(#[A-Za-z0-9][A-Za-z0-9._-]*)?$/;

export const batchVerdict = (outcomes: readonly string[], unasked: readonly string[]): string =>
  outcomes.some((o) => o === 'failed' || o === 'overran') ? 'FAIL' : outcomes.some((o) => o === 'running' || o === 'waiting') ? 'pending' : outcomes.every((o) => o === 'passed') && !unasked.length ? 'PASS' : 'INCONCLUSIVE';
/** A canvas tool's own refusal, which reaches the agent as the tool answered it, with the protocol's error flag set (#1415). */
class Answered extends Refused {}
/**
 * A canvas tool's answer, thrown as its refusal when it refuses: an outcome refused or conflict, a status refused, or a
 * code of its own but no_match, which answers a search that found nothing.
 */
function asAnswered(value: Obj): Obj {
  if (answersAsRefusal(value)) throw new Answered(value as unknown as Refusal);
  return value;
}
function answersAsRefusal(value: Obj): boolean {
  const coded = typeof value.code === 'string' && value.code !== 'no_match';
  return value.outcome === 'refused' || value.outcome === 'conflict' || value.status === 'refused' || coded;
}

interface McpOperationsOptions {
  settings: CoreOptions;
  doneSpec(cwd: string): unknown;
  services: {
    readonly sessionStarts: Starts;
    readonly hosts: Hosts;
    readonly canvasSide: HubCanvas;
    readonly replicas: Replicas;
    readonly extensions: ExtensionHost | undefined;
    readonly holds: Holds;
    readonly record: RecordStore;
    readonly numbers: NumbersReads;
    readonly root: Root;
    readonly asks: Asks;
    readonly now: () => number;
    readonly raw: RecordStore['raw'];
    readonly runs: Runs;
    readonly stacks: Stacks;
    readonly checkouts: Checkouts;
    readonly tasks: Pick<AskTasks, 'stillOpen' | 'remember'>;
  };
  control: () => Pick<HubControlPort, "attach" | "job">;
  memory: () => Pick<SessionMemoryPort, "replayAddition">;
  state: () => Pick<SessionStatePort, "live" | "rows" | "sessions" | "sessionPeople" | "sessionMachines" | "seenBy">;
  judging: () => Pick<StopJudgingPort, "claimed" | "reachOfSession" | "projectTrusted" | "runApproved" | "ranFor">;
  delivery: () => Pick<AnswerDeliveryPort, "askWaits" | "deliver" | "routes" | "settling" | "answers" | "binds">;
  events: Pick<HubEvents, "connection" | "appendReading" | "append">;
kernel: Pick<HubRuntime, "blocked" | "stopping">;
schedule: Pick<HookSchedule, "replaying" | "replayLate" | "queue" | "askingNow" | "wakeable">;

}

const SETTINGS: Record<string, string> = {
  deadline: 'Only the person declares that deadline, in their settings or the repo\'s done.yaml; ask them to, then call again.',
  asks: 'Only the person fixes that line of the repo\'s done.yaml; ask them to, then call again.',
};

/** McpOperations: owns its domain state; services are resolved only when used. */
export class McpOperations {
  constructor(private readonly options: McpOperationsOptions) {}

  answer(method: string, params: Obj, context: CallContext): Promise<unknown> | undefined {
    if (method === 'gateway.propose' || method === 'gateway.open_item') return this.remote(method, params, context);
    return method === 'mcp.call' ? this.mcpCall(params, context) : QUOTE_METHODS.has(method) ? this.quotes.call(method, params, context) : undefined;
  }

  private async remote(method: string, params: Obj, context: CallContext): Promise<Obj> {
    if (context.role !== 'gateway') throw new Refused(refusal('role', '/method', 'Only the hub\'s MCP gateway writes for an outside agent.', method));
    const connection = this.options.events.connection('mcp:gateway');
    const held = (text: unknown, max: number) => scrubText(String(text ?? ''), { held: this.options.settings.held }).slice(0, max);
    const ts = this.options.services.now();
    const id = ulid(ts);
    const failed = (error: unknown, tool: string) => (error instanceof Refused || error instanceof AskRefused ? error : this.refusedAppend(error, tool));
    if (method === 'gateway.open_item') {
      const task_ref = String(params.task ?? '');
      if (!(await this.options.services.raw('SELECT 1 FROM tasks WHERE task_ref = ?', [task_ref])).length) throw refuse('not_found', '/params/arguments/task', 'Name a task the record holds, as task:<id>.', task_ref);
      await this.options.events.append(connection, { v: 1, id, kind: 'open_item.opened', ts, data: { task_ref, text: held(params.text, 8192) } }).catch((error: unknown) => { throw failed(error, 'deep_open_item'); });
      return { task_ref, event: id };
    }
    const cwd = typeof params.repo === 'string' ? params.repo : undefined;
    const project = cwd === undefined ? undefined : isAbsolute(cwd) ? repoOf(cwd) : undefined;
    if (cwd !== undefined && !project) throw refuse('not_found', '/params/arguments/repo', 'Name a repo checkout by its absolute path, or null for no repo.', cwd);
    const target = held(params.target, 1000);
    const change = held(params.change, 4000);
    const revived = await revives(this.options.services.raw, change, project, '');
    if (revived) throw refuse('rejected', '/params/arguments/change', `You can't propose \`${revived.direction}\`: the person rejected it (${revived.decision}).`, revived.decision);
    const question = `This change to ${target}, which an outside agent proposed through the MCP gateway, is yours to make: ${change}. Did you make it?`;
    const scope = project ? `repo:${letters(project)}` : 'all';
    try {
      const staged = await this.quotes.hold('', id, (params.evidence as { at: string; quote: string }[] | null | undefined) ?? []);
      const ask = await this.options.services.asks.raise(connection, 'deep_propose.choice', {
        kind: 'choice', may_answer: 'trusted_path', question, options: YOURS_OPTIONS,
        recommended: 'keep', deadline: ts + 7 * 86_400_000, default: 'keep', fallback: 'you', provisional: false, owner: 'you', key: sha256Hex(canonicalize({ kind: 'propose', target, change, scope } as JsonValue)), pinned_to: cwd ? await this.pinOf(cwd, question) : { kind: 'evidence', ref: sha256Hex(new TextEncoder().encode(question)) },
      });
      await this.options.events.append(connection, { v: 1, id, kind: 'learn.proposed', ts, data: { layer: 'learned', target, diff: `+ ${change}`, evidence: [...staged.evidence, { at: ask, quote: change }], scope, replay: null, applied_by: null, supersedes: null } });
      return { proposal: `doc:${id}`, ask };
    } catch (error) {
      throw failed(error, 'deep_propose');
    }
  }

  private checks: QuoteChecks | undefined;
  get quotes(): QuoteChecks {
    const o = this.options;
    this.checks ??= new QuoteChecks({
      plant: () => o.settings.plant, raw: (sql, params) => o.services.raw(sql, params), now: () => o.services.now(),
      people: o.state().sessionPeople, machines: o.state().sessionMachines, seenBy: (role) => o.state().seenBy(role),
      connection: (writer, extra) => o.events.connection(writer, extra), append: (connection, input) => o.events.append(connection, input),
    });
    return this.checks;
  }

  /** Unspent PreToolUse stamps: a call that binds to one spends it, and SessionEnd spends its session's. */
  stamps: Stamp[] = [];

  /** A held request's exact call and ask, none for a call that ran before; reserve both before raising the ask yields (#2072). */
  private readonly actionAsks = new Map<string, { digest: string; ask: Promise<string | null> }>();
  private readonly hostStarts = new Map<string, Promise<Obj>>();
  private readonly untold = new Map<string, Promise<string>>();

  /** The core forgot the session (#1866): its unspent stamps, its held requests' asks and its clients' limits go. */
  forget(session: string): void {
    this.stamps = this.stamps.filter((s) => s.session !== session);
    for (const key of this.actionAsks.keys()) if (key.startsWith(`${session}|`)) this.actionAsks.delete(key);
    for (const key of this.listed) if (key.startsWith(`${session}\n`)) this.listed.delete(key);
    for (const key of this.untold.keys()) if (key.startsWith(`${session}|`)) this.untold.delete(key);
  }

  /** The test's index@1 fill for the wiki, if it named one; the ledger's own index otherwise. */
  index!: Promise<IndexFill | undefined>;

  /** A package's index, once rebuilt from the pages. */
  private swapped: IndexFill | undefined;

  // ---- deep mcp.

  /**
   * One deep_* call: its arguments held to its tool's schema, bound to the session it acts for, then served. Binding
   * holds the queue, so it sees every hook that arrived before the call; serving holds up no session's hooks. Its
   * refusal reaches the agent scrubbed of every value the hub holds, scrubbed whole before it is cut.
   */
  async mcpCall(params: Obj, context: CallContext): Promise<unknown> {
    const tool = String(params.tool);
    // No MCP call starts a session, whatever it claims (#1330): refused before its arguments are read.
    if (tool === 'deep_start') return this.options.services.sessionStarts.refuseMcp(context.session).catch((error: unknown) => { throw this.forAgent(error, tool); });
    // What the client deep mcp names keeps of one tool result, which every paging reply stays a fifth under, and every refusal under its error figures as reply-fit counts them (#2896).
    let limit: Limit | undefined;
    try {
      limit = this.limitFor(params.client);
      const args = checkArguments(tool, params.arguments);
      const sent = isObj(params.arguments) ? params.arguments : {};
      // A listing asked while plug-ins load answers not_ready with what loaded, never part of the list (#1415); the
      // planted hub answers the list as it stands once its record, the start's first step, is open.
      const loading = tool === 'deep_kinds' || (tool === 'deep_job' && args.op === 'fetch') ? this.loading() : undefined;
      if (loading && tool === 'deep_kinds' && this.options.settings.plant === 'kinds-partial-while-loading') {
        while (!this.options.services.record && !this.options.kernel.stopping) await new Promise((done) => setTimeout(done, 10));
        return await this.options.services.canvasSide.kinds(args);
      }
      if (loading) throw new Refused({ ...refusal('not_ready', '', `The hub is still loading its plug-ins (${loading.loaded} of ${loading.total}); call again after retry_after_ms.`, '', true), ...loading, retry_after_ms: NOT_READY_RETRY_MS });
      // What deep-hook spooled ran before this call, as a hook's does: the spool is replayed first, so a claim comes
      // after the call it follows, and a call whose PreToolUse deep-hook let through late binds by its stamp.
      this.options.schedule.replayLate();
      await (this.options.schedule.replaying ?? Promise.resolve());
      // A call bound to no session still reads what belongs to no session; every other tool needs its session.
      // A deep_show bound to no session is refused by the canvas side with no_session, as its reply (#806).
      const session = await this.options.schedule.queue(async () => this.bind(tool, sent, await this.rebound(context), !['deep_status', 'deep_search', 'deep_show', 'deep_query', 'deep_kinds', 'deep_job', 'find_actions'].includes(tool)));
      if (session) await this.listedLimit(session, limit);
      const canvas = this.options.services.canvasSide;
      switch (tool) {
        case 'find_actions': return await this.findActions(args.query as string | null);
        case 'call_action': return await this.callPluginAction(session!, args);
        case 'deep_show': {
          const minted = args.doc === null ? ulid(this.options.services.now()) : undefined;
          const given = typeof args.file === 'string' ? { ...args, document: await this.documentInFile(session, args) } : args;
          const call = showCall(minted ? { ...given, doc: minted } : given);
          // Asked once: a draw or patch asked again would make a second revision, and even a read records the one it shows.
          const shown = await this.fit(limit, false, (room) => canvas.show(session ? { session } : { session: null }, room === undefined ? call : { ...call, room }));
          return asAnswered(minted ? { doc: minted, ...shown, ...(shown.outcome === 'refused' ? { note: 'A refused first draft is not kept, so there is nothing to patch: fix the document and send it whole again with this doc.' } : {}) } : shown);
        }
        case 'deep_query': return asAnswered(await this.fit(limit, true, (room) => canvas.query(session ?? null, room === undefined ? args : { ...args, room })));
        case 'deep_kinds': return asAnswered(args.op === 'assets' ? await canvas.kinds(args) : await this.fit(limit, true, (room) => canvas.kinds(room === undefined ? args : { ...args, room })));
        case 'deep_job': {
          const job = asAnswered(args.op === 'fetch' ? await canvas.assets(args) : await this.options.control().job(args, context.call, session ? await this.openTask(session) : undefined));
          return job.status === 'held' && typeof job.ask === 'string' ? { ...job, reason: `DeepBuild is holding this job: make the same deep_job call again once the person says yes at ${address(job.ask)}.` } : job;
        }
        case 'deep_root_plan': return await this.options.services.hosts.proposeRoot(args);
        case 'deep_status': return await this.status(session);
        case 'deep_search': return await this.find(String(args.query), session, context, typeof args.file === 'string' ? args.file : undefined, typeof args.cursor === 'string' ? args.cursor : undefined);
        case 'deep_ask': return await this.askFor(session!, args);
        case 'deep_wait': return await this.waitFor(session!, String(args.ask));
        case 'deep_open_item': return await this.openItem(session!, String(args.text));
        case 'deep_claim': return await this.claim(session!, args);
        case 'deep_evidence': return await this.options.control().attach(session!, args);
        case 'deep_propose': return await this.propose(session!, args);
        case 'deep_env': return await this.deepEnv(session!, String(args.action));
        case 'deep_drive': return await this.options.services.replicas.drive(session!, args);
        case 'deep_run': return await this.runCheck(session!, args);
        default: throw refuse('not_found', '/params/tool', `${tool} is no tool this hub answers; call deep_status to see where your session stands.`, tool, false, { tool: 'deep_status', example_args: {} });
      }
    } catch (error) {
      const refused = limit ? await this.underCap(this.forAgent(error, tool), limit) : this.forAgent(error, tool);
      // The planted hub returns deep_kinds's refusals as ordinary results, the error flag unset (#1415).
      if (tool === 'deep_kinds' && this.options.settings.plant === 'kinds-refusal-as-text') return refused.refusal;
      throw refused;
    }
  }

  /** Each client's limit by its name and version, worked out once. */
  private readonly limits = new Map<string, Limit>();
  private limitFor(client: unknown): Limit {
    const key = JSON.stringify(client ?? null);
    let limit = this.limits.get(key);
    if (!limit) this.limits.set(key, limit = limitOf(client));
    return limit;
  }
  /** The sessions whose limit is on the record, by session and client. */
  private readonly listed = new Set<string>();
  /**
   * DeepBuild's own server, as its client named it in this session, on the record once with the limit it was held to
   * (mcp.tools_listed@2's `limit`): its tools as tools/list gives them, so what is listed is what was capped.
   */
  private async listedLimit(session: string, limit: Limit): Promise<void> {
    const key = `${session}\n${limit.client ?? ''}\n${limit.client_version ?? ''}`;
    if (this.listed.has(key)) return;
    this.listed.add(key);
    const agent = this.options.state().sessions.get(session)?.agent ?? 'claude-code';
    const tools = toolList().map((t) => ({ name: t.name, digest: sha256Hex(canonicalize(t.inputSchema as unknown as JsonValue)), hints: {} }));
    const ts = this.options.services.now();
    await this.options.events.append(this.options.events.connection('core', { session, agent }), { v: 2, id: ulid(ts), kind: 'mcp.tools_listed', ts, data: { server: 'deep', scope: 'user', version: null, tools, limit } as unknown as JsonValue })
      .catch(() => this.listed.delete(key));
  }
  /**
   * A canvas reply held to the client's cap (#2896), asked again for a smaller page while it is over. The planted hubs
   * leave every client, or an unknown one, at the canvas core's 64 KB, or drop the row at each page's edge.
   */
  private async fit(limit: Limit, reads: boolean, ask: (room: number | undefined) => Promise<Obj>): Promise<Obj> {
    const plant = this.options.settings.plant;
    if (plant === 'reply-cap-64kb' || (plant === 'unknown-client-64kb' && limit.from === UNKNOWN)) return ask(undefined);
    // A reply sent as the tool's refusal reaches the client as an error, so it is held to the error cap.
    const reply = await fitted(limit, answersAsRefusal, reads, ask);
    if (plant === 'pager-drops-edge-row' && typeof reply.next === 'string' && /^\d+$/.test(reply.next)) reply.next = String(Number(reply.next) + 1);
    return reply;
  }
  /** A refusal under the client's error cap (#2896); the planted hub sends missing_field with a 12,000-character schema, uncut. */
  private async underCap(refused: Refused, limit: Limit): Promise<Refused> {
    const r = refused.refusal as unknown as Obj;
    if (this.options.settings.plant === 'refusal-schema-12000') {
      return r.code === 'missing_field' ? new Refused({ ...r, schema: { type: 'object', description: 'x'.repeat(12_000) } } as unknown as Refusal) : refused;
    }
    const fits = await refusalFits(r, limit.error_cap);
    // A canvas tool's own refusal stays one (Answered), cut or not.
    return fits === r ? refused : new (refused.constructor as typeof Refused)(fits as unknown as Refusal);
  }

  /** The plug-ins the hub has yet to load, as deep_kinds counts them while it can't list them all (#1415). */
  private loading(): { loaded: number; total: number } | undefined {
    const host = this.options.services.extensions;
    if (host) return host.loadProgress();
    const total = installedIds(this.options.services.root.dir).length;
    return total ? { loaded: 0, total } : undefined;
  }

  private forAgent(error: unknown, tool: string): Refused {
    if (error instanceof Answered) return error;
    const refused = error instanceof Refused ? error : error instanceof AskRefused ? (error.field !== undefined && Object.hasOwn(SETTINGS, error.field) ? new Refused(refusal('role', '', `${error.message}. ${SETTINGS[error.field]}`)) : asRefused(error) as Refused)
      : new Refused(refusal('unavailable', '', `${tool} failed in the hub: ${error instanceof Error ? error.message : String(error)}; nothing was recorded.`, tool, true));
    const plant = this.options.settings.plant;
    const scrub = (text: string) => (plant === 'errors-unscrubbed' ? text : scrubText(text, { held: this.options.settings.held }));
    const hint = refused.refusal.next ?? (codePage(refused.refusal.code) ? { code_page: `deep://codes/${refused.refusal.code}` } : { tool: 'deep_status', example_args: {} });
    const next = 'tool' in hint ? { tool: hint.tool, example_args: this.shownArgs(hint.example_args, scrub) } : hint;
    const out: Partial<Refusal> = { ...refused.refusal, remediation: scrub(refused.refusal.remediation), actual: scrub(refused.whole ?? refused.refusal.actual).slice(0, 8192), next };
    if (plant === 'errors-without-actual') delete out.actual;
    return new Refused(out as Refusal);
  }

  /** Whether a paseo plugin's token ever named this session (#55): a deep mcp bound by it is bound by no process. */
  private byToken(session: string): boolean {
    return [...this.options.delivery().binds.values()].includes(session);
  }
  /**
   * A deep mcp whose session `/clear` rotated in its own process (#1632): another session of the same process, by PID and
   * start time, is live on its thread, which only a rotation joins it to. Its start says so whether the old ID's
   * SessionEnd came yet or was recorded unverified. Two live on one thread in one process bind no call to either but by
   * its stamp. Its calls then bind one by one by their own stamps, as an unbound
   * connection's do, so each acts for the new ID and none for the old. A session that ended with no successor in its
   * process keeps its binding, and its calls are refused naming it.
   */
  private async rebound(context: CallContext): Promise<CallContext> {
    const { session: id, parent } = context;
    if (!id || !parent || this.byToken(id)) return context;
    const sessions = this.options.state().sessions;
    const was = sessions.get(id);
    // Forgotten past ENDED_KEPT (#824): the record keeps its thread.
    const [row] = was ? [] : (await this.options.services.raw(`SELECT thread_id FROM sessions WHERE id = ?`, [id])) as { thread_id: string | null }[];
    const thread = was ? was.thread : row?.thread_id ?? id;
    const rotated = [...sessions.values()].some((s) => !s.ended && s.id !== id && s.thread === thread && s.pid === parent.pid && s.start === parent.start);
    return rotated ? { ...context, session: null } : context;
  }
  /**
   * The session a deep_* call acts for: its deep mcp's own, or the one unspent PreToolUse stamped for this very call,
   * by its tool and the digest of its arguments as sent. A call more than one unspent stamp matches binds to none.
   * Unbound, a call that needs its session is refused; one that only reads goes on bound to none.
   */
  private bind(tool: string, args: Obj, context: CallContext, required: boolean): string | undefined {
    const live = (id: string) => { const s = this.options.state().sessions.get(id); return s && !s.ended ? s : undefined; };
    if (context.session) {
      if (context.machine && this.options.state().sessionMachines.get(context.session)?.machine === context.machine) return context.session;
      const own = live(context.session);
      // A session resumed in another process since its deep mcp's hello is that process's now (#1632).
      const elsewhere = own && context.parent && !this.byToken(own.id) && (own.pid !== context.parent.pid || own.start !== context.parent.start);
      if (own && !elsewhere) return context.session;
      if (!required) return undefined;
      throw refuse('unbound', '/params/tool', elsewhere ? `Session ${context.session} runs in another process now; this deep mcp acts for no session.` : `Session ${context.session} has ended; this deep mcp acts for no session now.`, tool);
    }
    const parent = context.parent;
    const digest = sha256Hex(canonicalize(args as JsonValue));
    const matches = parent ? this.stamps.filter((s) => {
      const session = live(s.session);
      return s.tool === tool && s.digest === digest && session !== undefined && session.pid === parent.pid && session.start === parent.start;
    }) : [];
    const bound = this.options.settings.plant === 'binds-first-stamp' || matches.length === 1 ? matches[0] : undefined;
    if (!bound) {
      if (!required) return undefined;
      throw refuse('unbound', '/params/arguments', `This ${tool} call binds to no session: ${matches.length ? 'more than one' : 'no'} PreToolUse stamped for it is unspent.`, tool);
    }
    this.stamps.splice(this.stamps.indexOf(bound), 1);
    return bound.session;
  }

  private async documentInFile(session: string | undefined, args: Obj): Promise<unknown> {
    const sent = String(args.file);
    const beside = ['document', 'patch'].find((field) => (args[field] ?? null) !== null);
    if (beside) throw refuse('unlisted_field', `/params/arguments/${beside}`, `Leave out ${beside}: file holds the whole revision.`, beside);
    if (!session) throw refuse('unbound', '/params/arguments/file', 'This deep_show binds to no session, so there is no working folder to read file from.', sent);
    const missing = () => refuse('not_found', '/params/arguments/file', `No regular file ${sent} in this session's working folder; name a file inside it.`, sent);
    const cwd = this.options.state().sessions.get(session)?.cwd;
    const folder = cwd ? await realpath(cwd).catch(() => '') : '';
    if (!folder) throw missing();
    const path = await realpath(resolve(folder, sent)).catch(() => '');
    if (!path || !isUnder(path, folder)) throw missing();
    let text: string;
    try {
      const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
      try {
        const stat = await handle.stat();
        if (!stat.isFile()) throw missing();
        if (stat.size > MAX_LINE) throw refuse('too_large', '/params/arguments/file', `${sent} holds ${stat.size} bytes; a revision takes at most ${MAX_LINE}.`, sent);
        text = await handle.readFile('utf8');
      } finally { await handle.close(); }
    } catch (error) { throw error instanceof Refused ? error : missing(); }
    const notObject = (why = '') => refuse('type', '/params/arguments/file', `${sent} holds no JSON object${why}; name a file that holds one JSON object's text.`, sent);
    let document: unknown;
    try { document = JSON.parse(text); } catch (error) { throw notObject(`: ${(error as Error).message}`); }
    if (!isObj(document)) throw notObject();
    return document;
  }

  /** The connection a session's deep mcp writes through: writer mcp:<session>, from the binding, never the call. */
  agentConnection(session: string): Connection {
    const agent = this.options.state().sessions.get(session)?.agent;
    return this.options.events.connection(`mcp:${session}`, { session, ...(agent ? { agent } : {}) });
  }

  /** find_actions (deep-actions, #363): the actions the loaded plug-ins offer agents, each typed from its input schema. */
  private async findActions(query: string | null): Promise<Obj> {
    const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const held = (a: { action: string; extension: string }) => words.filter((w) => `${a.action} ${a.extension}`.toLowerCase().includes(w)).length;
    const offered = (await this.options.services.extensions?.actions() ?? []).filter((a) => a.exposed).map((a) => ({ a, held: held(a) }))
      .filter(({ held }) => !words.length || held > 0).sort((x, y) => y.held - x.held);
    return { actions: offered.map(({ a: { action, extension, declares, input } }) => ({ action, extension, declares, input })) };
  }

  /**
   * call_action (deep-actions, #363): a plug-in action for the session, its input held to the action's schema before
   * anything else. A read runs. A change runs on your standing rule or your yes to its ask, and a send on your yes
   * alone, which is saved as no decision: until you answer, the call returns held with the ask, and the same request ID
   * called again runs it once you said yes. The target is the plug-in that registered the action, at its loaded
   * version, and the authority the session's own connection, never a window, a folder or another session.
   */
  private async callPluginAction(session: string, args: Obj): Promise<Obj> {
    const name = String(args.action);
    const request = String(args.request);
    const listed = (await this.options.services.extensions?.actions() ?? []).find((a) => a.action === name);
    if (!listed) throw refuse('not_found', '/params/arguments/action', 'Call an action find_actions lists, by its name.', name);
    if (!listed.exposed) throw refuse('not_found', '/params/arguments/action', `${name} isn't offered to agents: ${listed.reason}.`, name);
    let input: unknown;
    try {
      input = JSON.parse(String(args.input));
    } catch {
      throw refuse('type', '/params/arguments/input', 'Give the input as one string holding its JSON text.', args.input);
    }
    const target = { handle: `ext:${listed.extension}`, version: listed.version };
    const digest = sha256Hex(canonicalize({ action: name, target, input: input as JsonValue }));
    const key = `${session}|${request}`;
    let approval = this.actionAsks.get(key);
    // Compare before reading the answer or reaching the host, even if the retry names a read action.
    if (approval && approval.digest !== digest) throw refuse('unavailable', '/params/arguments/request', `The request ID ${request} belongs to another call; nothing ran or was written. Retry the original action, plug-in version and input.`, request);
    const held = schemas([{ name, schema: listed.input as Schema }]).validate(name, input);
    if (!held.ok) throw refuse('type', `/params/arguments/input${held.issues[0]!.path}`, `Give input that ${name}'s input schema takes: ${held.issues[0]!.remediation}`, input);
    if (listed.declares !== 'read') {
      const s = this.options.state().sessions.get(session)!;
      if (!approval) {
        const text = JSON.stringify(input);
        const preview = text.length > 500 ? `${text.slice(0, 500)}… (cut; ${text.length} characters)` : text;
        const send = listed.declares === 'send';
        // A change's ask is about its action, which a standing rule of yours covers; a send's about this one call.
        const about: About = {
          source: `action.${listed.declares}`,
          subject: {
            effect: `action.${listed.declares}`,
            target: send ? { kind: 'action', ref: `${name}#${request}`, owner: `call:${sha256Hex(canonicalize({ session, request, digest }))}` } : { kind: `action:${name}`, ref: name, owner: listed.extension },
            change: null,
          },
          question: `Let this session ${send ? 'send with' : 'change your data with'} ${listed.extension}@${listed.version}'s ${name}, given ${preview}?`,
          options: [send ? 'Send it' : 'Change it', 'Don\'t'],
        };
        const { holds } = this.options.services;
        const raised = async (): Promise<string | null> => {
          // Entered before under this request ID, as before a restart: the host answers its retry and runs nothing again.
          const { actor } = this.agentConnection(session);
          const [ran] = await this.options.services.record.raw(`SELECT 1 FROM events WHERE kind = 'action.entered' AND writer = 'core' AND actor = ? AND session_id = ? AND json_extract(data, '$.request') = ? LIMIT 1`, [actor, session, request]);
          return ran ? null : (send ? await holds.raisedAbout(about) : undefined) ?? (await holds.asked({ session, agent: s.agent, cwd: s.cwd }, about)).ask;
        };
        const ask = raised().catch((error: unknown) => { this.actionAsks.delete(key); throw error; });
        approval = { digest, ask };
        this.actionAsks.set(key, approval);
      }
      const ask = await approval.ask;
      const stands = ask === null ? 'allow' : await this.options.services.holds.stands(ask);
      if (!stands) {
        // Its ask closed with no answer that stands: the call asks again, and a decision that covers it answers at once.
        if (this.actionAsks.get(key) === approval) this.actionAsks.delete(key);
        return this.callPluginAction(session, args);
      }
      if (stands === 'deny') return { status: 'declined', ask, reason: `${ask} closed without a yes, so ${name} didn't run: go on without it.` };
      if (stands !== 'allow') return { status: 'held', ask: stands, reason: `DeepBuild is holding ${name}: call it again with the same request ID once the person says yes at ${address(stands)}.` };
    }
    const result = await this.options.services.extensions!.callAction({
      action: name, target, input, caller: this.agentConnection(session), request,
    });
    // Refused before its handler started, it did not run; one that started and failed reaches the agent as an error,
    // with what the hub wrote for it on record as unverified.
    if (result.status === 'refused' && !result.started) throw refuse('unavailable', '/params/arguments/action', `${result.reason}; nothing ran.`, name);
    if (listed.declares === 'read') return result.status === 'refused' ? { status: 'failed', reason: result.reason } : result;
    // A change or send's report, and what the hub wrote for it, as its action.reported holds them.
    const [reported] = (await this.options.services.record.raw(`SELECT data FROM events WHERE kind = 'action.reported' AND json_extract(data, '$.call') IN
      (SELECT json_extract(data, '$.call') FROM events WHERE kind = 'action.entered' AND session_id = ? AND json_extract(data, '$.request') = ?) ORDER BY log_pos DESC LIMIT 1`, [session, request])) as { data: string }[];
    const { error: _error, ...report } = reported ? JSON.parse(reported.data) as Obj : {};
    if (result.status === 'refused') return { status: 'failed', reason: result.reason, call: result.call, report: reported ? report : null };
    return { ...result, report: reported ? report : null };
  }

  /**
   * deep_status: the gates, and for a bound session its newest claims, each with its runs, its verdict and its
   * contradictions, and where it starts (#2197): the checks its repo's spec names, its own open asks, each with its
   * state, its default and its deadline as deep_wait names them, and the open items it recorded, with how many held-out
   * variants each check of its tasks has (#3229). The planted wrong program lists every session's asks.
   */
  private async status(session: string | undefined): Promise<Obj> {
    const gates = { watch_only: this.options.kernel.blocked !== undefined, reason: this.options.kernel.blocked ?? null };
    if (!session) return { session: null, gates, claims: [] };
    const made = (await this.options.services.record.raw(`SELECT id, data FROM events WHERE session_id = ? AND kind = 'claim.made' ORDER BY log_pos DESC LIMIT 10`, [session])) as { id: string; data: string }[];
    const claims: Obj[] = [];
    for (const row of made) {
      const claim = JSON.parse(row.data) as { task_ref: string; commit: string; predictions?: Prediction[] };
      // The claim's runs, from the runs table by claim, in the order the record met them: no run event is read (#1868).
      const runs = ((await this.options.services.record.raw(`SELECT id, check_id, started, ended, outcome FROM runs WHERE claim_id = ? ORDER BY rowid`, [row.id])) as { id: string; check_id: string | null; started: number | null; ended: number | null; outcome: RunOutcome | null }[])
        .map((r) => ({ run: `run:${r.id}`, check: String(r.check_id), ...(r.started !== null ? { started: r.started } : {}), ...(r.ended !== null && r.outcome !== null ? { ended: r.ended, outcome: r.outcome } : {}) }));
      const finished = runs.flatMap((r) => (r.outcome !== undefined && r.ended !== undefined ? [{ ...r, outcome: r.outcome, ended: r.ended }] : []));
      const checks = [...new Set(finished.map((r) => r.check))].map((check) => ({ check, runs: finished.filter((r) => r.check === check) }));
      const [verdict] = (await this.options.services.record.raw(`SELECT handle, outcome, smallest, points_to FROM verdicts WHERE claim_id = ? AND stale = 0 ORDER BY created DESC LIMIT 1`, [row.id])) as Obj[];
      claims.push({
        claim: `claim:${row.id}`, task_ref: claim.task_ref, commit: claim.commit,
        runs: runs.map((r) => ({ run: r.run, check: r.check, outcome: r.outcome ?? 'running' })),
        verdict: verdict ?? null,
        contradictions: predictionContradictions(claim.predictions ?? [], checks),
      });
    }
    const whose = this.options.settings.plant === 'status-lists-every-ask' ? '' : ' AND session_id = ?';
    const asks = ((await this.options.services.record.raw(`SELECT id, substr(question, 1, ${ASKED_SHOWN}) AS question, status, default_option, deadline FROM asks WHERE status IN ('open', 'later')${whose} ORDER BY created, id`, whose ? [session] : [])) as { id: string; question: string; status: string; default_option: string | null; deadline: number }[])
      .map((a) => ({ ask: `ask:${a.id}`, question: a.question, state: a.status, default: a.default_option === null ? null : JSON.parse(a.default_option) as unknown, deadline: a.deadline }));
    const open_items = (await this.options.services.record.raw(`SELECT text FROM open_items WHERE closed IS NULL AND (task_ref, text) IN
      (SELECT json_extract(data, '$.task_ref'), json_extract(data, '$.text') FROM events WHERE session_id = ? AND kind = 'open_item.opened') ORDER BY opened, text`, [session])) as { text: string }[];
    // Its tasks' checks with held-out variants (#3229): that each has some, and how many, never what they are kept by.
    const held_out = ((await this.options.services.record.raw(`SELECT d.task_ref, d.requirements FROM definitions d JOIN tasks t ON t.task_ref = d.task_ref
      WHERE d.state IN ('locked', 'revised') AND instr(d.requirements, '"held_out"') > 0 AND t.thread = (SELECT thread_id FROM sessions WHERE id = ?) ORDER BY t.created`, [session])) as { task_ref: string; requirements: string }[])
      .flatMap((d) => (JSON.parse(d.requirements) as { check: string | null; held_out?: unknown[] }[]).flatMap((r) => (r.check && r.held_out?.length ? [{ task_ref: d.task_ref, check: r.check, variants: r.held_out.length }] : [])));
    const tasks = (await this.options.services.tasks.stillOpen(session)).map((t) => ({ task_ref: t.task_ref, left: t.left.map((r) => ({ id: r.id, text: r.text.replace(/\s+/g, ' ').slice(0, ASKED_SHOWN), check: r.check })) }));
    const reply = { session, gates, claims, ...(tasks.length ? { tasks } : {}), checks: this.checkNames(this.options.state().sessions.get(session)!.cwd), ...(held_out.length ? { held_out } : {}), asks, open_items };
    // An agent's deep_status is its own session's (#1463): the planted wrong program leaks every session's asks into it.
    if (this.options.settings.plant === 'status-row-leak') return { ...reply, rows: [...this.options.state().rows.values()].filter((p) => p.row.id.startsWith('ask:')).map((p) => p.row) as unknown as Obj[] };
    return reply;
  }

  /**
   * deep_search: the wiki, decisions and the project's spec; bound to a session, its own open items and verdicts too,
   * and its repo's past sessions (#1515), narrowed to those that touched `file` when it names one.
   */
  private async find(query: string, session: string | undefined, context: CallContext, file?: string, cursor?: string): Promise<Obj> {
    const worktree = session ? this.options.state().sessions.get(session)?.cwd : this.worktreeAt(context.cwd);
    const everyone = !session && this.options.settings.plant === 'unbound-reads-all';
    // A claim reaches a session at its own scope, its repo's or everywhere's; a call bound to no session reads every repo's.
    // A session is the person's whose connection first sent its hooks (#1337).
    const [project] = session ? (await this.options.services.record.raw(`SELECT project_id, (SELECT actor FROM events WHERE session_id = ? ORDER BY log_pos LIMIT 1) AS person,
      (SELECT actor FROM events WHERE session_id = ? AND kind = 'session.start' AND scope LIKE 'repo:%' ORDER BY log_pos LIMIT 1) AS sharer FROM sessions WHERE id = ?`, [session, session, session])) as { project_id: string | null; person: string | null; sharer: string | null }[] : [];
    const own = project?.sharer ? (project.sharer === OWNER ? OWNER : `person:${project.sharer}`) : undefined;
    const scopes = new Set(session ? [`session:${letters(session)}`, 'all', ...(project?.project_id ? [`repo:${letters(project.project_id)}`] : []), ...(own ? [own] : [])] : []);
    const covers = (scope: string): boolean => everyone || (session ? scopes.has(scope) : scope === 'all' || scope.startsWith('repo:'));
    // A person's session reads the decisions saved at its own scope or its project's (#1840): one saved for all repos is
    // its saver's personal scope. The planted wrong program reads every decision.
    const person = project?.person && project.person !== OWNER && this.options.settings.plant !== 'search-decisions-unfiltered';
    return search({
      query, index: await this.wikiIndex(), raw: this.options.services.raw, worktree, session: everyone ? { everyone: true } : session, covers,
      ...(person ? { decides: (scope: string) => scope !== 'all' && scopes.has(scope) } : {}),
      trustsIndex: this.options.settings.plant === 'trusts-index',
      readings: (q) => this.options.services.numbers.search(q, everyone ? { everyone: true } : session),
      ...(session ? { past: await this.pastSessions(project?.project_id ?? null, file, worktree, own) } : {}),
      ...(cursor !== undefined ? { cursor } : {}),
    });
  }

  /**
   * The past sessions a bound call reads (#1515): its repo's archived ones, newest first, and, naming a file, only
   * those whose recorded reads and edits touched it. Another repo's are reached only as a wiki claim's scope allows.
   */
  private async pastSessions(project: string | null, file: string | undefined, worktree: string | undefined, own: string | undefined): Promise<NonNullable<Parameters<typeof search>[0]['past']>> {
    let sessions = project === null ? [] : ((await this.options.services.record.raw('SELECT id FROM sessions WHERE project_id = ? AND transcript IS NOT NULL ORDER BY last_seen DESC, id', [project])) as { id: string }[]).map((r) => r.id);
    const readers = await Promise.all(sessions.map(async (id) => ((await this.options.services.record.raw(PERSONAL_READER, [id, id, id])) as { scope: string }[])[0]?.scope));
    sessions = sessions.filter((_, i) => readers[i] === undefined || readers[i] === own);
    if (file !== undefined) {
      const by = new Set((await this.options.services.record.touched(file, worktree)).map((t) => t.session));
      sessions = sessions.filter((id) => by.has(id));
    }
    return { sessions, messages: (terms, ids) => this.options.services.record.findMessages(terms, ids), about: (ids) => aboutSessions(this.options.services.raw, ids) };
  }

  /** The wiki's index: a loaded package's in place of the shipped one, rebuilt from the pages when it first serves (#355). */
  private async wikiIndex(): Promise<IndexFill | undefined> {
    const swapped = this.options.services.extensions?.index()?.fill;
    if (!swapped) return this.index;
    if (this.swapped !== swapped) {
      await swapped.rebuild(pageClaims(this.options.services.root.wiki));
      this.swapped = swapped;
    }
    return swapped;
  }

  /** The worktree of a session the hub knows that holds `folder`: an unbound call reads that project's spec, and no other file. */
  private worktreeAt(folder: string | undefined): string | undefined {
    if (!folder || !isAbsolute(folder)) return undefined;
    let real: string;
    try { real = realpathSync(folder); } catch { return undefined; }
    return [...this.options.state().sessions.values()].map((s) => s.cwd).find((cwd) => cwd === real || isUnder(real, cwd));
  }

  /** The checks a worktree's spec names, by name, with the command each runs and its deadline, run count and test count as the spec writes them, where it gives one. */
  checksOf(worktree: string): Map<string, { run: string; deadline?: unknown; type?: string; host?: string; changes?: unknown; runs?: unknown; accept?: unknown; min_tests?: unknown; memory_mb?: unknown }> {
    return checksIn(this.options.doneSpec(worktree));
  }

  private checkNames(worktree: string): string[] {
    return [...this.checksOf(worktree).keys(), ...this.options.services.canvasSide.docChecksOf(worktree).keys(), ...this.playtestsOf(worktree).keys()];
  }
  private playtestsOf(worktree: string): Map<string, CheckSpec & Counts> {
    return new Map([...kindChecksIn(this.options.doneSpec(worktree))].flatMap(([name, spec]) => (isPlaytest(spec) ? [[name, spec] as const] : [])));
  }

  private shownArgs(args: Obj, scrub: (text: string) => string): Obj {
    const shown = scrub(JSON.stringify(args));
    try { return JSON.parse(shown) as Obj; } catch { return {}; }
  }

  private unknownCheck(names: string[], check: unknown, run = false): Refused {
    const near = typeof check === 'string' ? nearest(check, names) : undefined;
    if (!run && !names.length) return refuse('enum', '/params/arguments/check', 'This repo\'s approved .deepbuild/done.yaml names no check, so no task can be proved done here: write the steps in your reply to the person instead.', check);
    return refuse('enum', '/params/arguments/check', near ? `Name ${near} in place of ${String(check)}.` : `Name a check this repo's .deepbuild/done.yaml names: ${names.join(', ') || 'it names none'}.`, check, false, run && names.length ? { tool: 'deep_run', example_args: { check: near ?? 'all', claim: null } } : undefined);
  }

  /** deep_ask: raises the ask under the session, then waits for its answer as deep_wait does. */
  private async askFor(session: string, args: Obj): Promise<Obj> {
    const s = this.options.state().sessions.get(session)!;
    const kind = String(args.kind);
    const question = String(args.question);
    const need = (field: string, why: string) => { if (args[field] === null) throw refuse('required', `/params/arguments/${field}`, why, null); };
    let raised: Obj;
    if (kind === 'unblock') {
      const thread = args.thread as { link: string; expect: string } | null | undefined;
      if (thread) {
        if (!slackThread(thread.link)) throw refuse('format', '/params/arguments/thread/link', 'Give a Slack thread link: https://<workspace>.slack.com/archives/<channel>/p<timestamp>.', thread.link);
        if (!slackConfig(this.options.services.root.dir)) throw refuse('required', '/params/arguments/thread', 'No Slack connector: put your Slack user ID in the hub\'s slack.json as {"you": "U…"}, mode 0600, and enter your bot token with deep secret add slack token, to read this thread.', null);
      } else {
        need('check', 'Name the check in the repo\'s spec that will prove the task done; a task without one is refused, since nobody could tell it was done.');
        const approved = checksIn((await approvedSpec(s.cwd, (await headOf(s.cwd).catch(() => undefined))?.sha ?? '', this.options.services.record)).spec);
        if (!approved.has(String(args.check))) throw this.unknownCheck([...approved.keys()], args.check);
      }
      need('steps', 'List the task\'s steps, in order.');
      need('where', 'Say where the person does the task.');
      need('why', 'Say what the task unblocks.');
      // A task names a provider or a secret, never a URL: where it goes comes from the trusted path (#84).
      const host = (text: string) => text.replace(/[a-z][a-z0-9+.-]*:\/\/([^/\s]+)\S*/gi, '$1');
      raised = {
        kind, question, options: [{ id: 'done', label: 'I did it', decision: 'none' }], recommended: 'done', default: 'wait',
        steps: (args.steps as string[]).map(host), where: host(String(args.where)), why: args.why, unblocks: [`session:${letters(session)}`], proves: thread ? `thread:${sha256Hex(new TextEncoder().encode(thread.link))}` : args.check, ...(thread ? { thread } : {}),
      };
      // Could the agent do it? A task the check finds a way through goes back, and never reaches you (#84).
      const step = [question, ...(Array.isArray(args.steps) ? args.steps as string[] : [])].join(' ');
      const found = couldDo(step, await this.options.judging().reachOfSession(session));
      if (found.length) {
        await this.options.events.appendReading(session, s.agent, `Hand-back sent back with ${found.map((f) => f.use).join(', ')}: ${question}`.slice(0, 2000));
        return { ask: null, status: 'back', answer: null, use: found.map((f) => f.how) };
      }
      await this.options.events.appendReading(session, s.agent, `Hand-back reached you: ${question}`.slice(0, 2000));
    } else {
      need('options', 'Give the question\'s options.');
      // An option that needs a tool the agent lacks is struck before you see it (#84).
      const reach = await this.options.judging().reachOfSession(session);
      const options = (args.options as { id: string; label: string }[]).filter((o) => !struck(o.label, reach)).map((o) => ({ ...o, decision: 'none' }));
      const recommended = options.some((o) => o.id === args.recommended) ? args.recommended : null;
      // With no recommendation nothing goes on: the question waits for you, its first option the default at its deadline.
      raised = { kind, question, options, recommended, ...(recommended === null && options[0] ? { default: options[0].id } : {}) };
    }
    const pinned = await this.pinOf(s.cwd, question);
    // A question that names what it is about is keyed by the asks core from that alone (#23); one that names
    // nothing keeps a key of its own wording in its session, which no saved decision answers elsewhere.
    const about = isObj(args.subject) ? args.subject : {};
    // The repeat-reaches-you plant (#27) drops the subject, so no saved decision answers a repeat.
    const subject = this.options.settings.plant === 'repeat-reaches-you' ? undefined
      : kind === 'choice' && typeof about.point === 'string' ? { point: about.point }
      : kind === 'taste' && typeof about.screen === 'string' && typeof about.element === 'string' ? { screen: about.screen, element: about.element } : undefined;
    // A taste call or a choice with a recommendation goes on at once with it, marked as undoable (#84); in a session a
    // work run started, the issue waits on you instead and gives up its slot (#1332).
    const provisional = kind !== 'unblock' && raised.recommended !== null && raised.recommended !== undefined && !(await this.options.services.sessionStarts.inWorkRun(session));
    // An agent's own question, a task, a taste call or a choice, is one a channel you verified may answer (#1581); the hub declares it, never the agent.
    const ask = { ...raised, may_answer: 'verified_channel', fallback: 'you', provisional, owner: 'you', key: sha256Hex(canonicalize({ kind, question, session } as JsonValue)), pinned_to: pinned, ...(subject ? { subject } : {}) };
    const handle = await this.options.services.asks.raise(this.agentConnection(session), `deep_ask.${kind}`, ask);
    if (provisional) {
      // A saved decision that answered it as it was raised is the answer the agent hears, not the recommendation (#3178).
      const [row] = (await this.options.services.record.raw(`SELECT status FROM asks WHERE id = ?`, [handle.slice(4)])) as { status: string }[];
      if (row?.status === 'decided') return this.waitFor(session, handle);
      const label = (raised.options as { id: string; label: string }[]).find((o) => o.id === raised.recommended)?.label;
      await this.options.schedule.askingNow().catch(() => undefined);
      return { ask: handle, status: 'provisional', answer: raised.recommended, note: `Go on with ${label ?? String(raised.recommended)}: it is provisional and can be undone, and only steps that leave the machine wait for the answer.` };
    }
    // The event loop knows this session's stop may carry the answer back before the agent hears of its ask.
    await this.options.schedule.askingNow().catch(() => undefined);
    await this.waiterNote(session, handle).catch(() => undefined);
    return this.waitFor(session, handle);
  }

  /**
   * An ask whose deadline runs past the waiter's timeout says why its answer may wait: Claude Code stops the waiter
   * at its timeout, and an answer after it arrives at the session's next prompt.
   */
  private async waiterNote(session: string, handle: string): Promise<void> {
    const waiter = relations(this.options.services.root.dir).find((r) => r.name === 'waiter');
    const [row] = (await this.options.services.record.raw(`SELECT deadline, created FROM asks WHERE id = ?`, [handle.slice(4)])) as { deadline: number | null; created: number | null }[];
    if (!waiter || !row?.deadline || row.deadline - (row.created ?? this.options.services.now()) <= waiter.timeoutS * 1000) return;
    await this.options.events.appendReading(session, this.options.state().sessions.get(session)?.agent ?? 'claude-code', `${handle} can be answered up to ${words(row.deadline - (row.created ?? this.options.services.now()))} on, past the waiter's ${waiter.timeoutS} s timeout: an answer you give after the waiter stops arrives at this session's next prompt.`);
  }

  /** What an ask shows: the worktree's commit, or where there's none, the question's own digest. */
  pinOf(worktree: string, question: string): Promise<Obj> {
    return new Promise((done) => execFile('git', ['-C', worktree, 'rev-parse', 'HEAD'], { timeout: 2000 }, (error, out) => {
      const commit = String(out ?? '').trim();
      done(!error && /^[0-9a-f]{40}$/.test(commit) ? { kind: 'commit', ref: commit } : { kind: 'evidence', ref: sha256Hex(new TextEncoder().encode(question)) });
    }));
  }

  /**
   * deep_wait: the ask's answer once one arrives, or before the agent's tool timeout, that it's still waiting, with
   * its deadline and default. Only the session that raised an ask waits on it.
   */
  /** How long deep_ask and deep_wait wait: none once Claude Code's MCP tool timeout leaves no room (the deep_ask relation). */
  private askWait(session: string): number {
    if (keepsCodexSettings(this.options.state().sessions.get(session)?.agent)) {
      const relation = codexRelations(this.options.services.root.dir).find((r) => r.name === 'deep_ask');
      if (relation) return relation.waitMs;
    }
    return relations(this.options.services.root.dir).find((r) => r.name === 'deep_ask')?.holds === false ? 0 : ASK_WAIT_MS;
  }

  private async waitFor(session: string, handle: string): Promise<Obj> {
    const until = Date.now() + this.askWait(session);
    const places = this.options.delivery().routes.get(session)?.places === true;
    if (places) {
      const [own] = (await this.options.services.record.raw(`SELECT session_id FROM asks WHERE id = ?`, [handle.slice(4)])) as { session_id: string | null }[];
      if (own?.session_id === session) this.options.delivery().askWaits.set(handle.slice(4), session);
    }
    // The deep-wait-polls plant reads the ask every 100 ms, as the hub did before #823.
    const polls = this.options.settings.plant === 'deep-wait-polls';
    for (;;) {
      // The ask is read again only once an event about it lands, its call is stopped, the hub stops or the wait runs out (#823).
      const wait = polls ? { woken: new Promise((done) => setTimeout(done, 100)), cancel: () => undefined } : this.options.schedule.wakeable(this.options.delivery().settling, handle, until - Date.now());
      try {
        const [row] = (await this.options.services.record.raw(`SELECT session_id, status, answer, deadline, default_option FROM asks WHERE id = ?`, [handle.slice(4)])) as { session_id: string | null; status: string; answer: string | null; deadline: number; default_option: string | null }[];
        if (!row || row.session_id !== session) throw refuse('not_found', '/params/arguments/ask', 'Wait on an ask this session raised, by the handle deep_ask returned.', handle);
        // Aborted: the answer goes as a message of its own.
        if (places && !this.options.delivery().askWaits.has(handle.slice(4))) return { ask: handle, status: 'waiting', answer: null, deadline: row.deadline, default: row.default_option === null ? null : JSON.parse(row.default_option) };
        // Decided for you (#27): the answer is the one the decision that closed it saved.
        if (row.status === 'decided' && row.answer === null) {
          if (places) this.options.delivery().askWaits.delete(handle.slice(4));
          const [d] = (await this.options.services.record.raw(`SELECT d.answer AS answer FROM events e JOIN decisions d ON 'decision:' || d.id = json_extract(e.data, '$.decision') WHERE e.kind = 'decision.applied' AND json_extract(e.data, '$.ask') = ? ORDER BY e.log_pos DESC LIMIT 1`, [handle])) as { answer: string | null }[];
          return { ask: handle, status: row.status, answer: d?.answer ? JSON.parse(d.answer) : null };
        }
        if (row.status !== 'open' && row.status !== 'later') {
          // The running call carries it into the turn; the package says when it has, and till then nothing else hands it over.
          if (places && row.status !== 'answered') this.options.delivery().askWaits.delete(handle.slice(4));
          // Your answer, in the call's reply: delivered into the turn, so its green turn end starts a loop's held checks (#965).
          const live = this.options.state().live.get(session);
          if (row.status === 'answered' && live && this.options.settings.plant !== 'words-only-at-turn-start') live.words ??= 'answer';
          const [said] = row.status === 'answered' ? (await this.options.services.record.raw(`SELECT json_extract(data, '$.words') AS words FROM events WHERE kind = 'ask.answered' AND subject = ? ORDER BY log_pos DESC LIMIT 1`, [handle])) as { words: string | null }[] : [];
          return { ask: handle, status: row.status, answer: row.answer === null ? null : JSON.parse(row.answer), ...(said?.words ? { words: said.words } : {}) };
        }
        if (this.options.kernel.stopping && this.options.settings.plant !== 'stop-answers-waiting') throw refuse('unavailable', '', 'The hub is stopping, and nothing was answered; wait on the ask again once it is back.', handle, true);
        if (this.options.kernel.stopping || Date.now() >= until) {
          if (places) this.options.delivery().askWaits.delete(handle.slice(4));
          return { ask: handle, status: 'waiting', ...(noWake(this.options.state().sessions.get(session)?.agent) ? { note: 'Still waiting for the person\'s answer. Go on with what doesn\'t need it. When nothing else is left, end your turn and say what waits: the answer comes with the person\'s next message here.' } : { note: 'Still waiting for the person\'s answer. Go on with other work, or end your turn: the answer comes to this session by itself.' }), answer: null, deadline: row.deadline, default: row.default_option === null ? null : JSON.parse(row.default_option) };
        }
        await wait.woken;
      } finally {
        wait.cancel();
      }
    }
  }

  /** deep_open_item: an open item on the session's newest claim's task, or else on the message it works on. */
  private async openItem(session: string, text: string): Promise<Obj> {
    const [claim] = (await this.options.services.record.raw(`SELECT data FROM events WHERE session_id = ? AND kind = 'claim.made' ORDER BY log_pos DESC LIMIT 1`, [session])) as { data: string }[];
    const message = this.options.state().sessions.get(session)?.turn?.uuid.replace(/[^A-Za-z0-9._-]/g, '') || 'start';
    const task_ref = claim ? String((JSON.parse(claim.data) as Obj).task_ref) : `session:${letters(session)}#${message}`;
    const ts = this.options.services.now();
    const id = ulid(ts);
    try {
      await this.options.events.append(this.agentConnection(session), { v: 1, id, kind: 'open_item.opened', ts, data: { task_ref, text: scrubText(text, { held: this.options.settings.held }).slice(0, 8192) } });
    } catch (error) {
      throw this.refusedAppend(error, 'deep_open_item');
    }
    return { task_ref, event: id };
  }

  /**
   * deep_propose: a change the agent proposes, recorded as learn.proposed and applied by no one. One to a wiki claim waits
   * for the wiki's next read with no ask (#1567); any other raises an ask the proposal cites (#355).
   */
  async propose(session: string, args: Obj): Promise<Obj> {
    const target = scrubText(String(args.target), { held: this.options.settings.held }).slice(0, 1000);
    const change = scrubText(String(args.change), { held: this.options.settings.held }).slice(0, 4000);
    // A direction you rejected isn't asked about again: the agent hears your decision, and you hear nothing (#111).
    const cwd = this.options.state().sessions.get(session)?.cwd ?? this.options.state().sessionMachines.get(session)!.cwd;
    const revived = await revives(this.options.services.raw, change, repoOf(cwd), session);
    if (revived) throw refuse('rejected', '/params/arguments/change', `You can't propose \`${revived.direction}\`: the person rejected it (${revived.decision}). Take another direction; only they can overrule that decision.`, revived.decision);
    const cited = (args.evidence as { at: string; quote: string }[] | null) ?? [];
    if (HOLD_CHANGE.test(`${target}\n${change}`)) return this.refuseHoldChange(session, target, change);
    if (WIKI_CLAIM.test(target) || this.options.settings.plant === 'learns-rules-unasked') return this.proposeToWiki(session, target, change, cited);
    const raised = await this.raiseProposal(session, cwd, target, change, cited);
    const file = INSTRUCTION_FILE.exec(target)?.[1];
    if (file && cwd && isAbsolute(cwd)) {
      const started = Date.parse(this.options.state().sessions.get(session)?.start ?? '');
      void this.options.memory().replayAddition(String(raised.proposal), cwd, file, change, Number.isFinite(started) ? started : this.options.services.now())
        .catch((error: unknown) => process.stderr.write(`deep hub: ${String(raised.proposal)} was not replayed: ${error instanceof Error ? error.message : String(error)}\n`));
    }
    return raised;
  }

  private async refuseHoldChange(session: string, target: string, change: string): Promise<Obj> {
    if (this.options.settings.plant === 'hold-applies-learned') {
      const seconds = /(\d+)\s?s/i.exec(change)?.[1];
      if (seconds) editConfig(this.options.services.root.dir, (config) => { config.asks = { ...(isObj(config.asks) ? config.asks : {}), hold: `${seconds}s` }; });
      return { applied: true };
    }
    const ts = this.options.services.now();
    const clause = `the hold before a step that can't be undone is the person's own setting, which no agent or learned change sets (session ${session})`;
    await this.options.events.append(this.agentConnection(session), { v: 1, id: ulid(ts), kind: 'capability.refused', ts, data: { call: 'deep_propose', broke: 'grant', clause, digest: sha256Hex(canonicalize({ target, change } as JsonValue)) } })
      .catch((error: unknown) => { throw this.refusedAppend(error, 'deep_propose'); });
    throw refuse('rejected', '/params/arguments/change', `The hold before a step that can't be undone is the person's own setting: no agent or learned change sets it, and this proposal is recorded as refused.`, null);
  }

  private async proposeToWiki(session: string, target: string, change: string, cited: { at: string; quote: string }[]): Promise<Obj> {
    const ts = this.options.services.now();
    const id = ulid(ts);
    try {
      await this.options.events.append(this.agentConnection(session), {
        v: 1, id, kind: 'learn.proposed', ts,
        data: { layer: 'learned', target, diff: `+ ${change}`, evidence: cited.length ? cited : [{ at: `doc:${id}`, quote: change.slice(0, 8192) }], scope: `session:${letters(session)}`, replay: null, applied_by: null, supersedes: null },
      });
    } catch (error) {
      throw this.refusedAppend(error, 'deep_propose');
    }
    return { proposal: `doc:${id}`, waits: 'It waits for the wiki\'s next read, which takes it first: its quotes are checked at their handles, and it is learned as a claim an agent inferred, or dropped with the reason. Nothing is asked of the person.' };
  }

  async proposeRuleRemoval(session: string, repo: string, target: string, change: string): Promise<Obj> {
    if (this.options.settings.plant === 'hold-raise-fails') throw Error('the planted program hold-raise-fails: the planted raise failed');
    const scrub = (text: string, max: number) => scrubText(text, { held: this.options.settings.held }).slice(0, max);
    return this.raiseProposal(session, repo, scrub(target, 1000), scrub(change, 4000), [], true);
  }

  private async raiseProposal(session: string, cwd: string, target: string, change: string, cited: { at: string; quote: string }[], applies = isKnownFailure(target)): Promise<Obj> {
    const question = applies ? proposalQuestion(target, change) : `An agent proposes this change to ${target}, for you to make: ${change}. Did you make it?`;
    const options = applies ? PROPOSAL_OPTIONS : YOURS_OPTIONS;
    const raised = async () => ({ kind: 'choice', may_answer: 'trusted_path', question, options, recommended: 'keep', fallback: 'you', provisional: false, owner: 'you', key: sha256Hex(canonicalize({ kind: 'propose', target, change, session } as JsonValue)), pinned_to: await this.pinOf(cwd, question) });
    const ts = this.options.services.now();
    const id = ulid(ts);
    const staged = await this.quotes.hold(session, id, cited);
    const ask = this.quotes.appliesLocally(session, cited) && !isKnownFailure(target) ? undefined : await this.options.services.asks.raise(this.agentConnection(session), 'deep_propose.choice', await raised());
    const evidence = [...staged.evidence, ...(ask ? [{ at: ask, quote: change }] : [])];
    try {
      await this.options.events.append(this.agentConnection(session), {
        v: 1, id, kind: 'learn.proposed', ts,
        data: { layer: 'learned', target, diff: `+ ${change}`, evidence, scope: `session:${letters(session)}`, replay: null, applied_by: null, supersedes: null },
      });
    } catch (error) {
      throw this.refusedAppend(error, 'deep_propose');
    }
    await this.quotes.proposed(session, id, target, `+ ${change}`, staged);
    return { proposal: `doc:${id}`, ...(ask ? { ask } : {}) };
  }

  private async claim(session: string, args: Obj): Promise<Obj> {
    // While appends fail, no claim is acknowledged.
    if (this.options.kernel.blocked) throw refuse('unavailable', '/params/tool', `${this.options.kernel.blocked}; the claim was not recorded. Claim again once appends work.`, 'deep_claim', true);
    const ts = this.options.services.now();
    const id = ulid(ts);
    // What the agent expects each check to show, stamped now, before any run it could have seen.
    const predictions = ((args.predictions ?? []) as { check: string; expects: string }[]).map((p) => ({ ...p, at: ts }));
    const [bound, open] = await this.options.schedule.queue(async () => {
      const defaulted = await this.claimDefaults(session, args);
      const unnamed = typeof args.task_ref === 'string' && args.task_ref.startsWith('session:') ? await this.unnamedBesides(session, args.task_ref) : undefined;
      try {
        await this.options.events.append(this.agentConnection(session), { v: 2, id, kind: 'claim.made', ts, data: { ...defaulted, predictions } as JsonValue });
      } catch (error) {
        throw this.refusedAppend(error, 'deep_claim');
      }
      return [defaulted, unnamed] as const;
    });
    const cwd = this.options.state().sessions.get(session)?.cwd;
    const dirty = typeof args.commit === 'string' || !cwd ? 0 : await uncommittedIn(cwd);
    if (cwd) await this.options.services.tasks.remember(session, cwd, bound.task_ref, `claim:${id}`);
    this.options.judging().claimed(session, `claim:${id}`);
    // A claim in a loop's turn starts its stop's slow checks as any turn end does (#965).
    const live = this.options.state().live.get(session);
    if (live) live.claimedInTurn = true;
    // An agent paseo runs with no hooks of its own shows no work but this claim: its turn's end is judged on it (#55).
    if (live && unseenTools(this.options.state().sessions.get(session)?.agent)) live.judged = true;
    // An answer to an ended session of another thread waits on its task: the next session that works the task reads it.
    // The task's sessions come from the claims table by task, and each one's end from its own start and end events:
    // no other task's claim and no other session's end is read (#1868).
    const task = sql(bound.task_ref);
    const answers = await this.options.schedule.queue(async () => this.options.delivery().deliver(await this.options.delivery().answers.waitingFor(session, `a.session_id IN (SELECT session_id FROM claims WHERE subject_ref = '${task}')
      AND EXISTS (SELECT 1 FROM events e INDEXED BY events_session_bounds WHERE e.session_id = a.session_id AND e.kind IN ('session.start', 'session.end') AND e.kind = 'session.end')`), 'next_prompt'));
    return { session, claim: `claim:${id}`, event: id, ...bound, ...(dirty ? { uncommitted: `${dirty} tracked file${dirty === 1 ? '' : 's'} changed in ${cwd} since ${bound.commit} ${dirty === 1 ? 'is' : 'are'}n't in this claim: commit and claim again to have ${dirty === 1 ? 'it' : 'them'} checked.` } : {}), ...(answers ? { answers } : {}),
      ...(open ? { no_task: `No task names ${bound.task_ref}, so this claim waits on a definition that never comes; this session's open task is ${open}: claim that.`, next: { tool: 'deep_claim', example_args: { task_ref: open } } } : {}) };
  }

  private async unnamedBesides(session: string, task_ref: string): Promise<string | undefined> {
    const [named] = await this.options.services.record.raw(`SELECT 1 FROM tasks WHERE task_ref = ? LIMIT 1`, [task_ref]);
    if (named) return undefined;
    const open = await this.openTask(session);
    return open === task_ref ? undefined : open;
  }

  private async claimDefaults(session: string, args: Obj): Promise<{ task_ref: string; attempt: number; commit: string; scope: string }> {
    const again = (field: string, example: string) => ({ tool: 'deep_claim', example_args: { [field]: example } });
    const task_ref = typeof args.task_ref === 'string' ? args.task_ref : await this.taskOf(session);
    if (!task_ref) throw refuse('not_found', '/params/arguments/task_ref', 'This session has no open task and no message to claim: give task_ref as task:<id>, or session:<id>#<message>.', null, false, again('task_ref', 'task:<id>'));
    const cwd = this.options.state().sessions.get(session)?.cwd ?? '';
    const commit = typeof args.commit === 'string' ? args.commit : (await headOf(cwd).catch(() => undefined))?.sha;
    if (!commit) throw refuse('not_found', '/params/arguments/commit', `${cwd || 'This session\'s worktree'} has no commit at HEAD to claim: commit your work there, or give commit as its full SHA.`, null, false, again('commit', '<the full 40-character SHA>'));
    const [{ last } = { last: 0 }] = (await this.options.services.record.raw(`SELECT COALESCE(MAX(attempt), 0) AS last FROM claims WHERE subject_ref = ?`, [task_ref])) as { last: number }[];
    return { task_ref, attempt: typeof args.attempt === 'number' ? args.attempt : Number(last) + 1, commit, scope: typeof args.scope === 'string' ? args.scope : 'session' };
  }
  private async openTask(session: string): Promise<string | undefined> {
    const [open] = (await this.options.services.record.raw(`SELECT task_ref FROM tasks WHERE state NOT IN ('closed', 'withdrawn') AND thread = ${threadSql(session)} ORDER BY created DESC LIMIT 1`)) as { task_ref: string }[];
    return open ? String(open.task_ref) : undefined;
  }
  private async taskOf(session: string): Promise<string | undefined> {
    const open = await this.openTask(session);
    if (open) return open;
    const [asked] = (await this.options.services.record.raw(`SELECT json_extract(data, '$.msg') AS msg FROM events WHERE session_id = ? AND kind = 'user.ask' AND COALESCE(json_extract(data, '$.from'), '') <> 'subagent' AND json_extract(data, '$.msg') IS NOT NULL ORDER BY log_pos DESC LIMIT 1`, [session])) as { msg: number }[];
    return asked ? `session:${letters(session)}#${String(asked.msg)}` : undefined;
  }

  private async runCheck(session: string, args: Obj): Promise<Obj> {
    const cwd = this.options.state().sessions.get(session)!.cwd;
    const names = this.checkNames(cwd);
    const asked = String(args.check);
    const wanted = names.includes(asked) ? [asked]
      : asked === 'all' ? names
      : asked === 'fast' ? (await Promise.all(names.map(async (name) => ({ name, ms: await expectedMs((query, params) => this.options.services.record.raw(query, params), name) })))).filter((c) => c.ms !== null && c.ms <= FAST_LANE_MS).map((c) => c.name)
      : [...new Set(asked.split(',').map((name) => name.trim()).filter(Boolean))];
    const unknown = wanted.find((name) => !names.includes(name));
    if (asked === 'fast' && names.length && !wanted.length) throw refuse('not_found', '/params/arguments/check', `None of this repo's checks has a clean run that fits the ${FAST_LANE_MS / 1000} s fast lane yet: run all, or name one of ${names.join(', ')}.`, asked, false, { tool: 'deep_run', example_args: { check: 'all', claim: null } });
    if (unknown !== undefined || !wanted.length) throw this.unknownCheck(names, unknown ?? asked, true);
    for (const name of wanted) this.deadlineOf(cwd, name);
    const which = args.claim === null ? '' : `AND id = '${sql(String(args.claim).slice(6))}'`;
    const [claim] = (await this.options.services.record.raw(`SELECT id, data FROM events WHERE session_id = ? AND kind = 'claim.made' ${which} ORDER BY log_pos DESC LIMIT 1`, [session])) as { id: string; data: string }[];
    if (!claim) throw refuse('not_found', '/params/arguments/claim', 'Run a check for a claim this session made: claim first with deep_claim.', args.claim, false, { tool: 'deep_claim', example_args: {} });
    if (!await this.options.judging().projectTrusted(cwd)) {
      throw refuse('unconfirmed', '/params/arguments/check', `${cwd} isn't a project the person trusts, so ${asked} didn't run: its spec checks run only once they open the repo in Claude Code or Codex and say they trust it.`, args.check);
    }
    const settled = await Promise.allSettled(wanted.map((name) => this.runOne(session, cwd, name, claim)));
    if (!settled.some((s) => s.status === 'fulfilled')) throw (settled[0] as PromiseRejectedResult).reason;
    const ran = settled.flatMap((s) => (s.status === 'fulfilled' ? [s.value.began] : []));
    void Promise.all(ran.map(async (began) => this.options.services.runs.ended(await began))).then(() => this.options.judging().ranFor(session, `claim:${claim.id}`))
      .catch((error: unknown) => process.stderr.write(`deep hub: claim:${claim.id} wasn't judged after its runs: ${error instanceof Error ? error.message : String(error)}\n`));
    const results = settled.map((s, i) => s.status === 'fulfilled'
      ? { check: s.value.check, run: s.value.run, outcome: s.value.outcome, tests_run: s.value.tests_run, failures: s.value.failures, evidence_hash: s.value.evidence, ...s.value.why }
      : { check: wanted[i]!, run: null, outcome: 'unrun', tests_run: null, failures: null, evidence_hash: [], remediation: this.forAgent(s.reason, 'deep_run').refusal.remediation });
    const outcomes = results.map((r) => r.outcome);
    const unasked = names.filter((name) => !wanted.includes(name));
    const verdict = batchVerdict(outcomes, unasked);
    const [first] = settled;
    const one = settled.length === 1 && wanted[0] === asked && first?.status === 'fulfilled' ? first.value : undefined;
    const joins = settled.flatMap((s) => (s.status === 'fulfilled' && s.value.joins ? [s.value.check] : [])).join(',');
    return {
      claim: `claim:${claim.id}`, ...(one ? { run: one.run, outcome: one.outcome, evidence: one.evidence } : {}), results, verdict, ...(unasked.length ? { unasked } : {}),
      ...(joins ? { next: { tool: 'deep_run', example_args: { check: joins, claim: `claim:${claim.id}` } } } : {}),
    };
  }

  private deadlineOf(cwd: string, name: string): number | undefined {
    const check: Counts | undefined = this.checksOf(cwd).get(name) ?? this.playtestsOf(cwd).get(name);
    // A deadline the hub can't read is refused before the run starts, never taken as none (#822).
    const deadline = check?.deadline === undefined ? undefined : duration(check.deadline as JsonValue);
    if (check?.deadline !== undefined && !deadline) {
      throw refuse('pattern', `/checks/${name}/deadline`, `Give the check's deadline in .deepbuild/done.yaml as a whole number above 0 of m, h or d, such as 30m, not ${String(check.deadline)}.`, String(check.deadline));
    }
    return deadline;
  }

  /** One check the session's spec names, run for one of its claims (its newest by default) at that claim's commit, answered with its outcome. */
  private async runOne(session: string, cwd: string, name: string, claim: { id: string; data: string }): Promise<{ check: string; run: string | null; began: Promise<string>; joins: boolean; outcome: string; tests_run: number | null; failures: number | null; evidence: string[]; why: Obj }> {
    const check = this.checksOf(cwd).get(name);
    const doc = check ? undefined : this.options.services.canvasSide.docChecksOf(cwd).get(name);
    const playtest = this.playtestsOf(cwd).get(name);
    const deadline = this.deadlineOf(cwd, name);
    const commit = String((JSON.parse(claim.data) as Obj).commit);
    // A document check runs on its current revision (#1723); a host check runs at your remote home (#1942), and a call for a check and claim whose start still waits, as on its grant, joins that start (#5145).
    const at = doc && await this.options.services.canvasSide.docRevision(doc.doc);
    const command = doc ? docCommand(doc, at) : playtest ? kindCommand(name, playtest) : check!.run;
    const same = `${session}|${claim.id}|${name}|${command}`;
    let began = this.untold.get(same);
    if (check?.host !== undefined) {
      const key = `claim:${claim.id}|${name}`;
      let starting = this.hostStarts.get(key);
      if (!starting) {
        starting = this.options.services.runs.start({ check: name, claim: `claim:${claim.id}`, commit, argv: ['/bin/sh', '-c', check.run], host: check.host, ...(check.changes !== undefined ? { changes: check.changes } : {}) }, deadline)
          .finally(() => this.hostStarts.delete(key));
        this.hostStarts.set(key, starting);
      }
      began = starting.then(({ run }) => String(run));
    } else if (!began) {
      began = this.start(cwd, name, `claim:${claim.id}`, commit, command, { doc: doc && docSpec(doc, at), playtest, deadline });
      this.untold.set(same, began);
      began.catch(() => this.untold.delete(same));
    }
    const wait = this.askWait(session);
    const until = Date.now() + wait;
    let timer: NodeJS.Timeout | undefined;
    const run = check?.host !== undefined ? await began
      : await Promise.race([began, new Promise<null>((late) => { timer = setTimeout(late, wait || ASK_WAIT_MS, null); })]).finally(() => clearTimeout(timer));
    const answer = (outcome: string, d: { evidence?: string[]; tests_run?: number; passed?: number; findings?: string[]; points_to?: string | null } = {}) => ({
      check: name, run, began, joins: this.untold.has(same), outcome, tests_run: d.tests_run ?? null, failures: d.tests_run === undefined || d.passed === undefined ? null : d.tests_run - d.passed, evidence: (d.evidence ?? []).map((sha) => `ev:${sha}`),
      why: outcome === 'passed' ? {} : { ...(d.findings?.length ? { findings: d.findings.slice(0, FINDINGS_SHOWN).map((finding) => finding.slice(0, FINDING_SHOWN)) } : {}), ...(d.points_to ? { points_to: d.points_to } : {}) },
    });
    if (run === null) return answer('waiting');
    // A run on a host is long work, such as a model download: it answers once started there, and the claim waits for it.
    if (check?.host !== undefined) return answer('running');
    // The run's outcome once it finishes, so the agent needn't poll; past the wait, that it's still running.
    for (;;) {
      // Read again only once an event about the run lands, the hub stops or the wait runs out (#823).
      const landed = this.options.schedule.wakeable(this.options.delivery().settling, run, until - Date.now());
      try {
        const [done] = (await this.options.services.record.raw(`SELECT data FROM events WHERE kind = 'run.finished' AND subject = ? LIMIT 1`, [run])) as { data: string }[];
        if (done) {
          this.untold.delete(same);
          const d = JSON.parse(done.data) as { outcome: string; evidence: string[]; tests_run?: number; passed?: number; findings?: string[]; points_to?: string | null };
          return answer(d.outcome, d);
        }
        if (this.options.kernel.stopping || Date.now() >= until) return answer('running');
        await landed.woken;
      } finally {
        landed.cancel();
      }
    }
  }

  private async start(cwd: string, check: string, claim: string, commit: string, command: string, of: { doc: ReturnType<typeof docSpec> | undefined; playtest: (CheckSpec & Counts) | undefined; deadline: number | undefined }): Promise<string> {
    if (of.doc) return String((await this.options.services.runs.start({ check, claim, commit, argv: ['/bin/sh', '-c', command], command, spec: of.doc as unknown as Obj, cwd })).run);
    const tree = await this.options.services.checkouts.checkout({ worktree: cwd, commit, dependencies: DEPENDENCIES, runs: [claim] });
    const started = this.options.judging().runApproved({ claim, check, approved: null, command, commit, cwd: tree.dir, deadline_ms: of.deadline ?? null, ...(of.playtest ? { playtest: of.playtest } : {}) });
    void started.then((ran) => this.options.services.runs.ended(ran)).catch(() => undefined).then(() => this.options.services.checkouts.ended(tree, claim)).catch(() => undefined);
    return started;
  }

  private refusedAppend(error: unknown, what: string): Refused {
    if (error instanceof RecordError && error.code === 'storage') return new Refused(refusal('unavailable', '', `BLOCKED: appends fail: ${error.message}; ${what} was not recorded.`, what, true));
    const message = error instanceof Error ? error.message : String(error);
    const code = /^(\w+) at /.exec(message)?.[1] ?? 'type';
    return new Refused(refusal(code, error instanceof RecordError && error.path ? `/params/arguments${error.path.replace(/^\/data/, '')}` : '/params/arguments', message, what));
  }

  /**
   * deep_env (#331): the bound session's own worktree's stack, up or down, as `deep env up` and `deep env down` run
   * there. The worktree is the session's, from its hooks, never from the call, so a child session in a worktree of its
   * own leases its own ports there and never its parent's. Its leases name the session's deep mcp as their holder; a
   * stack already up in that worktree is reused as it is, so the holder says who leased it, not who uses it.
   */
  private async deepEnv(session: string, action: string): Promise<Obj> {
    const cwd = this.options.state().sessions.get(session)!.cwd;
    if (!existsSync(cwd)) throw refuse('not_found', '/params/arguments', `Session ${session}'s worktree ${cwd} doesn't exist; its stack runs from its worktree alone.`, cwd);
    const worktree = realpathSync(cwd);
    return action === 'up' ? this.options.services.stacks.up(worktree, `mcp:${session}`) : this.options.services.stacks.down(worktree, { path: '/params/arguments', remedy: 'deep_env with action up' }, `mcp:${session}`);
  }
}
