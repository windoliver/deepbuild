// @deepbuild/asks: the asks core (#318). An ask is raised only from a place in ask.sources@2, holds to
// ask.created@6, where it declares what may answer it (#1581), and ends: answered on the trusted path or, when
// it declared so, on a channel you verified, superseded, moot, or defaulted at its deadline.
//
// Its state is a function of the record: every method first reads what the log gained, then appends what
// that state calls for (a supersede, a moot, a typed answer, a default, the fold's exception), so a core
// opened on a rebuilt record ends the same asks the same way. Only an answer's option sets its decision.
//
// When an ask shows (#319): in your batches, up to the day's cap, or at once when its deadline would pass
// before the next batch or its session is held on it; each showing is an ask.batched the core appends. The
// values the rules leave open come from your config.json, overridden key by key by a repo's done.yaml.
//
// Resolvers (#349): an extension's resolver may answer an ask for you, but only by naming a decision you saved
// (decision.created, from your answer on the trusted path) that is active, of the ask's kind (its key) and at a scope
// that covers the ask's session. The gate is here, never in the resolver: anything else is refused, kept as a
// refusal (in memory, read back through `refusals`) naming the resolver and the decision, and the ask goes on to you.
//
// Decisions by kind and scope (#23): an ask that names its subject in structured fields (ask.created@4) is keyed
// from the subject alone, never from its words. Your answer on the trusted path is saved for its repo, and also
// answers each open ask it then covers. A decision covers an ask only within the bounds of the change it was saved
// from, never a change touching a CI workflow file or a git hook script, and nowhere you overruled it. Resolvers
// that disagree answer nothing: the ask reaches you showing each answer.
//
// Stops (#85): a stop whose block only you can clear (owner you: a revoked sign-in, a VPN, a spend limit) or whose plan
// window is spent raises one unblock task, shared by every session the same block (the same signature) stopped; it
// closes on its check (a PASS verdict, the reset time, or the reply a chat-app thread expects) and the core then
// continues each of its sessions (session.continued, because task_closed). A transient the service owns, or a context
// overflow, gets one automatic continue per turn you started, while the stop is the session's newest, under 10 minutes
// old by deep-hook's stamp, with nothing typed since. The core reads the stop's structure alone, never the agent's text.
import { join } from 'node:path';
import { ADAPTERS } from '@deepbuild/adapters';
import { canonicalize, sha256Hex, validate } from '@deepbuild/contracts';
import type { JsonValue } from '@deepbuild/contracts';
import { asCore, boundFor, isAgent, letters, TRUSTED, ulid } from '@deepbuild/record';
import type { Connection, Event } from '@deepbuild/record';
import { KINDS, place, remotesOf, targetsOf, type CardTarget } from './targets.js';
import { AskRefused, bare, CANT_UNDO, cantUndo, HOLD_MS, isObj, normalize } from './model.js';
import type { Ask, AskKind, BatchCard, BudgetLeft, Card, Decision, HeldDecision, InboxStatus, Obj, Option, PlanStep, Refusal, Resolver, ResolverAsk, RuleState, Subject } from './model.js';
import { blockKey, BLOCK_SOURCE, DecisionKeys, foldKey, FOLD_SOURCE, linesOf, nearOf, needsPerson, requestKey, REQUEST_SOURCE, subjectKey, SUBJECT_KINDS } from './decision-keys.js';
import { ResolverGate } from './resolver-gate.js';
import { Showing } from './showing.js';
import { duration } from './duration.js';
export { duration } from './duration.js';

export { AskRefused, CANT_UNDO, cantUndo, HAND_PLANTS, HOLD_MS, HOLD_PLANTS } from './model.js';
export type { AskKind, AsksPlant, BatchCard, BudgetLeft, Card, Decision, Handed, HeldWindows, InboxStatus, Missing, PlanStep, Refusal, Resolver, ResolverAnswer, ResolverAsk, RuleState, Subject, WindowReadings } from './model.js';
export { subjectKey } from './decision-keys.js';

export type { CardTarget, Target } from './targets.js';
export type { HandTargets } from './routes.js';
import type { Asks, AsksOptions, DecisionScope, InboxRow, Judgment, PlanInput, Step, StepCheck, Tally } from './api.js';
export type { AskSource, PlanInput, StepCheck, Step, Delivery, Tally, Judgment, DecisionScope, ThreadMessage, AsksOptions, InboxRow, Asks } from './api.js';
import { askSources, doneYamlAsks, over, readJson } from './settings.js';
export { askSources, draftAskSettings } from './settings.js';
import { blockText, chatThread, CONTINUE_WINDOW, isTheirs, MOOT_V2, newer, sessionsInSight, shippedErrorTurnHook, SIGN_IN, signInProbe, signInSignature, signInText, TRANSIENT, windowHasRoomSince, type Continued, type Stop } from './stops.js';
export { planWindowSignature, signInAgentOf, signInSignature, spentWindows } from './stops.js';
import { ANSWER_FIELDS, channelMayAnswer, docOf, picturesOf, PROVISIONAL_KINDS, SHA256, TYPED_KINDS } from './answers.js';
export { channelMayAnswer } from './answers.js';
import { markStep, sameStep } from './steps.js';
import { changedSince, type GitSaid } from './changes.js';
import { answeredBy, APPROVAL_SOURCE, approversFor, firstRoute, handRefusal, handTargets, nextRoute, secondRouteDue, type HandTargets } from './routes.js';
import { readThreads } from './chat-threads.js';
import { Deadlines, seenCard } from './deadlines.js';
import { allThrough, without } from './util.js';

/** Once a thread holds this many open asks, its further asks fold into one exception, unless settings say otherwise. */
const FOLD_AT = 5;
/** The fold's option that answers each of the session's open asks with its recommended option. */
const TOGETHER = 'together';
/** Where the core asks again for a step a run would take outside the plan your yes approved (#69). */
const OUTSIDE_SOURCE = 'effect.outside_plan';
const CORE = { writer: 'core' } as const;
/**
 * The events the core reads from the log at a time. A page lives until its last event is applied, and one the hub's
 * threads can't hold in their young generation is promoted whole: at 1,000 a month's log grew the heap by tens of MB
 * of garbage at each start.
 */
const PAGE = 100;
/** The kinds `apply` reads, which the core's reads of the log name: an event of any other kind is never decoded (#2646). */
const APPLIED = ['session.start', 'agent.stop', 'session.continued', 'session.end', 'session.gone', 'task.closed', 'ask.created', 'plan.proposed', 'decision.created', 'decision.revoked', 'decision.overruled', 'decision.judged', 'decision.applied', 'ask.answered', 'ask.defaulted', 'ask.escalated', 'ask.cancelled', 'ask.superseded', 'ask.moot', 'ask.unanswerable', 'default.undone', 'deadline.moved', 'doc.patched', 'ask.batched', 'ask.later', 'approval.held', 'approval.started', 'approval.withdrawn', 'ask.routed', 'ask.handed', 'tool.before', 'user.ask', 'verdict.made', 'claim.made', 'tool.after'];
/** Time the hub didn't run, down or with the Mac asleep, moves deadlines once it is longer than this (#908). */
const AWAY = 10_000;
/** How many ended sessions' closed asks stay in memory; the record keeps them all. */
const ENDED_KEPT = 64;

const CLOSING: Readonly<Record<string, string>> = {
  'ask.answered': 'answered', 'ask.defaulted': 'defaulted', 'ask.escalated': 'escalated', 'ask.cancelled': 'cancelled',
  'ask.superseded': 'superseded', 'ask.moot': 'moot', 'ask.unanswerable': 'unanswerable',
};

class AsksCore implements Asks {
  private cursor = 0;
  private opened = false;
  /** Since when the app has said macOS won't show its notifications (#994). */
  private notificationsOff: number | undefined;
  private readonly sessions = new Map<string, { thread: string; worktree: string; project: string | null; agent: string }>();
  /** The sessions whose verified end, or their process's (#1866), the core read, oldest first, each with which: past the newest ENDED_KEPT they leave memory (#824). */
  private readonly endOrder = new Map<string, string>();
  private readonly goneEnds = new Map<string, Obj>();
  /**
   * Each session's stops a rule can still read, in log order, and each of them by ID (#85): its newest, and each one a
   * task covers while the task is open or its default can still be undone, which its check and its reset read. The rest
   * go as they are applied, at a start's fold as well as live (#2653); the record keeps them all.
   */
  private readonly stops = new Map<string, Stop[]>();
  private readonly stopIds = new Map<string, Stop>();
  /** How many tasks, open or with a default that can be undone, cover each stop. */
  private readonly pins = new Map<string, number>();
  /**
   * What each session's stops still tell once they've gone: the stamp of its newest finished stop among those stamped
   * before its newest, and among them all (`continuedSince`); and where its stops start in the log since it last left memory.
   */
  private readonly stopTimes = new Map<string, { before: number; last: number; from: number }>();
  /** The stamp of the last prompt you typed in each session, and the continues the core recorded for it. */
  private readonly typedAt = new Map<string, number>();
  private readonly continued = new Map<string, Continued[]>();
  /** Each block's signature by the key its task is raised under, and the open task of each signature. */
  private readonly signatures = new Map<string, string>();
  private readonly blockTasks = new Map<string, Ask>();
  private readonly offline = new Map<string, string>(); private reached = -Infinity;
  /** Each agent by its sign-in signature (#1349), so a sign-in task the hub raised before any stop is a block task too. */
  private readonly signInAgents = new Map<string, string>();
  /** Each agent's newest sign-in probe reading. */
  private readonly probed = new Map<string, { signedIn: boolean | null; account: string | null; at: number }>();
  /** Each document's newest recorded revision, `doc:<id>` → its rev and canonical document's hash (#3234). */
  private readonly revisions = new Map<string, { rev: number; hash: string }>();
  /** The stops a task covers, so a session's stop raises or joins one task once. */
  private readonly covered = new Set<string>();
  /** Sessions whose newest stop the core hasn't read yet, and block tasks closed on their check whose sessions resume. */
  private readonly fresh = new Set<string>();
  private readonly resumes = new Set<Ask>();
  private readonly asks = new Map<string, Ask>();
  /** Each thread's asks, open or closed, in log order. */
  private readonly threads = new Map<string, Ask[]>();
  /** Each session's newest attempt at each task, from its claims. */
  private readonly attempts = new Map<string, Map<string, number>>();
  /** Sessions a shared task's resume skips (#85): those you stopped (their SessionEnd), by its stamp; those whose attempt a newer one replaced; those whose task closed. */
  private readonly ended = new Map<string, number>();
  private readonly replaced = new Map<string, number>();
  private readonly done = new Map<string, number>();
  private queue: Promise<unknown> = Promise.resolve();
  /** Sessions with a message you typed that the agent hasn't read yet. */
  private readonly unread = new Set<string>();
  /** Sessions whose turn is running: a tool call since their last stop. */
  private readonly running = new Set<string>();
  /** Sessions whose unread message you typed while a turn ran: a deep_ask of that turn hasn't read it (#84). */
  private readonly midTurn = new Set<string>();
  /** Settings read in this call, by worktree: each call reads the files once. */
  private readonly read = new Map<string, Obj>();
  /** Each block someone else owns, by handle, and the request drafted for it. */
  private readonly requested = new Map<string, string>();
  /** The decisions the record holds, by handle, and by the key they answer. */
  private readonly decisions = new Map<string, HeldDecision>();
  /** Whether a session left memory yet: until one has, memory holds all the record does, and nothing is read back. */
  private forgot = false;
  private readonly byKey = new Map<string, HeldDecision[]>();
  /** The decisions a near match is looked for among, by what must match for one (`nearOf`). */
  private readonly byNear = new Map<string, HeldDecision[]>();
  private readonly keys: DecisionKeys;
  private readonly gate: ResolverGate;
  private readonly showing: Showing;
  private readonly deadlines: Deadlines;

  constructor(private readonly options: AsksOptions) {
    for (const agent of Object.keys(ADAPTERS)) {
      const signature = signInSignature(agent);
      this.signInAgents.set(signature, agent);
      this.signatures.set(blockKey(signature), signature);
    }
    this.keys = new DecisionKeys({
      session: (session) => this.sessions.get(session), byKey: (key) => this.byKey.get(key) ?? [],
      byNear: (key) => this.byNear.get(key) ?? [], get plant() { return options.plant; },
    });
    this.gate = new ResolverGate({
      get plant() { return options.plant; }, decision: (handle) => this.decisions.get(handle),
      uncovered: (decision, ask) => this.keys.uncovered(decision, ask) ?? this.keys.unplacedWhy(ask),
      apply: async (ask, decision) => {
        const now = this.options.now();
        await this.options.record.append(asCore({ ...CORE, ...ask.who, session: ask.session }), { v: 1, id: ulid(now), kind: 'decision.applied', subject: ask.handle, ts: now, data: { decision, ask: ask.handle } });
        await this.sync();
      },
      hand: (ask, option, decision, budget) => this.hand(ask, option.id, null, false, option.decision, decision, null, budget ?? null),
    });
    this.deadlines = new Deadlines({ open: () => this.open(), settingsFor: (session) => this.settingsFor(session), sync: () => this.sync(), record: this.options.record, now: () => this.options.now() });
    this.showing = new Showing({
      ask: (handle) => this.asks.get(handle), open: () => this.open(), openIn: (thread) => this.openIn(thread),
      now: () => this.options.now(), settings: () => this.settingsFor(undefined),
      append: async (batch, groups, now) => {
        for (const group of groups) {
          await this.options.record.append({ ...CORE, ...group[0]!.who }, {
            v: 1, id: ulid(now), kind: 'ask.batched', ts: now,
            data: { batch, asks: group.map((a) => ({ ask: a.handle, plan_hash: a.plan?.hash ?? null })) },
          });
        }
        await this.sync();
      },
    });
  }

  /** One call at a time: each reads the log, then appends from what it read. */
  private exclusive<T>(body: () => Promise<T>): Promise<T> {
    const run = () => {
      this.read.clear();
      return body();
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async raise(connection: Connection, source: string, raised: unknown, plan?: PlanInput): Promise<string> {
    const { handle, fresh } = await this.raiseNow(connection, source, raised, plan);
    // The resolvers go first, outside the core's lock, so one that reads the core as it answers doesn't wait on
    // itself: one that names a decision covering the ask answers it for you before it shows. Showing is a separate
    // step, so a tick in between may show the ask first; a question already open settles like any tick would.
    if (fresh) await this.consult(handle);
    await this.exclusive(async () => {
      await this.sync();
      if (fresh) delete this.asks.get(bare(handle))?.consulting;
      await this.settle();
    });
    return handle;
  }
  /** The ask's record: validated, appended and read back, under the lock; `fresh` is false for a question already open in its thread. */
  private raiseNow(connection: Connection, source: string, raised: unknown, plan?: PlanInput): Promise<{ handle: string; fresh: boolean }> {
    return this.exclusive(async () => {
      await this.sync();
      const row = askSources().find((r) => r.source === source);
      if (!row) throw new AskRefused(`${source} has no row in ask.sources@2, so it can't raise an ask`, { source });
      const now = this.options.now();
      const given = this.fill(connection.session, raised, now);
      // Every task that reaches you can be answered "the agent can do it" in one tap (#84), whatever raised it.
      const agented = isObj(given) && given.kind === 'unblock' && Array.isArray(given.options) && !(given.options as Obj[]).some((o) => o.id === 'agent') ? { ...given, options: [...given.options as Obj[], { id: 'agent', label: 'The agent can do it', decision: 'none' }] } : given;
      // An ask for `you` is for the person whose session raised it (#1337): the hub's owner on a one-person hub.
      const filled = isObj(agented) && agented.owner === 'you' && connection.actor !== 'you' ? { ...agented, owner: connection.actor } : agented;
      const id = ulid(now);
      // An ask that names its subject is keyed from the subject alone: whatever key its raiser gave is replaced.
      const input = isObj(filled) && isObj(filled.subject) && SUBJECT_KINDS.has(String(filled.kind)) ? { ...filled, key: subjectKey(filled, this.threadOf(connection.session)) } : filled;
      // Every ask is held to @6 (#1581): what each kind's newest earlier version holds it to, and the declaration of
      // what may answer it, which has no default, so one raised without it is refused, naming its raiser.
      const v = isObj(filled) && ('fix' in filled || 'bundle' in filled) ? 7 : 6;
      const event = { v, id, kind: 'ask.created', writer: connection.writer, actor: connection.actor, scope: connection.scope, ts: now, data: input as JsonValue };
      const checked = validate(`ask.created@${v}`, event);
      if (!checked.ok) {
        const [first] = checked.issues;
        throw new AskRefused(`ask.created@${v} refuses ${source}'s ask at ${first!.path}: ${first!.remediation}`, { field: first!.path, source });
      }
      const data = input as Obj;
      const options = data.options as Option[];
      if (data.kind !== row.kind) throw new AskRefused(`${source} raises ${row.kind} asks, not ${String(data.kind)}`, { field: 'kind' });
      // Only DeepBuild writes an allow option; an agent's options declare deny or none.
      if (isAgent(connection.writer)) {
        const allow = options.find((o) => o.decision === 'allow');
        if (allow) throw new AskRefused(`option ${allow.id} declares allow, which only DeepBuild writes`, { option: allow.id });
      }
      // #2563: `deep inbox answer` takes an option by its ID on a command line, which carries no NUL (the schema
      // already refuses a lone surrogate).
      const untypable = options.find((o) => o.id.includes('\0'));
      if (untypable) throw new AskRefused(`option ${JSON.stringify(untypable.id)} holds a NUL, which no command line carries, so deep inbox answer could never choose it`, { option: untypable.id });
      const ids = new Set(options.map((o) => o.id));
      if (data.recommended !== null && !ids.has(data.recommended as string)) throw new AskRefused('the recommendation names no option', { field: 'recommended' });
      if (!ids.has(data.default as string)) throw new AskRefused('the default names no option', { field: 'default' });
      // Nothing defaults to allow: an ask whose default approves needs an option that says no to take instead.
      const fallsTo = options.find((o) => o.id === data.default)!;
      if (fallsTo.decision === 'allow' && !options.some((o) => o.decision === 'deny')) {
        throw new AskRefused(`the default ${fallsTo.id} approves, and the ask has no option that says no to take at its deadline`, { field: 'default' });
      }
      // An authority ask takes no at its deadline, and the no it takes is one of its options.
      if (data.kind === 'authority' && !options.some((o) => o.decision === 'deny')) {
        throw new AskRefused('an authority ask takes no at its deadline, and this one has no option that says no', { field: 'options' });
      }
      // A taste call names the candidates it dropped as near copies of ones it still offers (#394).
      for (const copy of (data.dropped ?? []) as { option: string; same_as: string }[]) {
        if (ids.has(copy.option) || !ids.has(copy.same_as)) throw new AskRefused(`dropped candidate ${copy.option} must be gone from the options and count as one with an option offered`, { option: copy.option });
      }
      if (data.provisional && (!PROVISIONAL_KINDS.has(row.kind) || data.recommended === null)) {
        throw new AskRefused('only a taste call or a choice with a recommendation goes on provisionally', { field: 'provisional' });
      }
      if (plan !== undefined && row.kind !== 'authority') throw new AskRefused('only an authority ask carries a plan', { field: 'plan' });
      // Every yes with authority shows what will happen first (#69): no plan, or a plan of no steps, raises nothing.
      if (row.kind === 'authority' && (!isObj(plan) || !Array.isArray(plan.steps) || plan.steps.length === 0)) {
        throw new AskRefused(`an authority ask from ${source} shows its plan: the steps, what each changes, its undo or that it can't be undone, and its cost`, { field: 'plan' });
      }
      let proposed: Obj | undefined;
      if (plan !== undefined) {
        // A step with no undo is marked so by the core, never by its raiser's words.
        const steps = plan.steps.map(markStep) as unknown as JsonValue;
        proposed = { ask: `ask:${id}`, steps, diff: plan.diff, hash: sha256Hex(canonicalize({ steps, diff: plan.diff })) };
        // A plan whose steps name targets is @2, placed below; one that names none stays @1.
        if (plan.steps.some((st) => isObj(st) && 'targets' in st)) proposed.targets = [];
        const v = 'targets' in proposed ? 2 : 1;
        const planned = validate(`plan.proposed@${v}`, { v, id: ulid(now), kind: 'plan.proposed', writer: 'core', actor: connection.actor, scope: connection.scope, ts: now, data: proposed });
        if (!planned.ok) throw new AskRefused(`plan.proposed@${v} refuses the plan at ${planned.issues[0]!.path}`, { field: `plan${planned.issues[0]!.path.replace(/^\/data/, '')}` });
      }
      // The same question asked again in its thread, showing the same thing, is one record.
      const thread = this.threadOf(connection.session);
      const same = this.openIn(thread).find((a) => a.data.kind === data.kind && normalize(a.data.question as string) === normalize(data.question as string)
        && sha256Hex(canonicalize(a.data.pinned_to!)) === sha256Hex(canonicalize(data.pinned_to!)) && (a.plan?.hash ?? null) === ((proposed?.hash as string | undefined) ?? null));
      if (same) {
        delete same.recheck;
        return { handle: same.handle, fresh: false };
      }
      // Where each target came from, read from the record for the ask's session, never from its raiser's words (#1098).
      if (proposed && 'targets' in proposed) proposed.targets = await this.place({ data, handle: `ask:${id}`, session: connection.session ?? '' } as Ask, plan!.steps) as unknown as JsonValue;
      // Past the threshold drafted at setup, the thread's further asks fold into one exception. It's raised first,
      // so the log alone says which asks it holds: each one created while it's open.
      const foldAt = this.settingsFor(connection.session).fold;
      // A fold is one person's: the thread's asks raised under this actor and scope.
      // A block someone else owns isn't one of your asks, so it neither counts nor folds.
      const open = this.openIn(thread).filter((a) => a.who.actor === connection.actor && a.who.scope === connection.scope && !a.theirs);
      if (!isTheirs(data, connection.actor) && !open.some((a) => a.fold) && open.length >= (typeof foldAt === 'number' ? foldAt : FOLD_AT)) {
        await this.raiseFold(thread, connection.session, { actor: connection.actor, scope: connection.scope }, [`ask:${id}`], data.deadline as number);
      }
      await this.options.record.append(connection, { v, id, kind: 'ask.created', ts: now, data: data });
      if (proposed) await this.options.record.append(asCore(connection), { v: 'targets' in proposed ? 2 : 1, id: ulid(now), kind: 'plan.proposed', ts: now, data: proposed });
      await this.sync();
      const ask = this.asks.get(id)!;
      const route = isTheirs(data, connection.actor) ? null : await firstRoute({ worktree: this.sessions.get(ask.session)?.worktree, labels: async () => (await this.options.labels?.(ask.session)) ?? [], approval: source === APPROVAL_SOURCE }, connection.actor, String(data.question), this.options.plant);
      if (route) await this.options.record.append(asCore(connection), { v: 2, id: ulid(now), kind: 'ask.routed', subject: ask.handle, ts: now, data: { ...route, first: null } }).then(() => this.sync());
      if (this.covering(ask).length) ask.consulting = true;
      // A provisional taste call or choice goes on with the recommended option at once.
      if (data.provisional) this.hand(ask, data.recommended as string, null, true, null);
      return { handle: ask.handle, fresh: true };
    });
  }

  /**
   * What `ask` shows now (#3234): its pin, or for a pin to a document's revision that document's newest recorded one, so
   * an answer after the document moved says which revision it was given on.
   */
  private pinNow(ask: Ask): JsonValue | undefined {
    const pin = ask.data.pinned_to;
    const doc = docOf(pin as { kind?: unknown; ref?: unknown } | undefined);
    const newest = doc ? this.revisions.get(doc) : undefined;
    return newest ? { kind: 'doc_revision', ref: `${doc}@${newest.rev}` } : pin;
  }

  /** The pictures a taste call's pin lists: an evidence pin names its manifest; a document revision's, its document's newest revision's canonical document. */
  private pictured(ask: Ask): string[] | undefined {
    const pin = this.pinNow(ask) as { kind?: unknown; ref?: unknown } | undefined;
    const doc = docOf(pin);
    const manifest = pin?.kind === 'evidence' && typeof pin.ref === 'string' ? pin.ref : doc ? this.revisions.get(doc)?.hash : undefined;
    return ask.data.kind === 'taste' && manifest ? this.options.pictures?.(manifest) : undefined;
  }

  async answer(connection: Connection, handle: string, input: unknown): Promise<void> {
    const saved = await this.exclusive(async (): Promise<string | null> => {
      await this.sync();
      // A channel's answer with an account link you made (#65) answers that ask alone: never with authority, never a decision.
      const via = TRUSTED[connection.writer] ?? (connection.writer === 'channel' ? 'channel' as const : undefined);
      if (via === undefined) throw new AskRefused(`an answer counts only on the trusted path, not from ${connection.writer}`, { field: 'writer' });
      const v = 6;
      if (!isObj(input)) throw new AskRefused('an answer is an object', { field: 'input' });
      // The decision comes from the option you chose, never from the request.
      if ('decision' in input) throw new AskRefused('an answer carries no decision: it comes from the option you chose', { field: 'decision' });
      for (const key of Object.keys(input)) if (!ANSWER_FIELDS.has(key)) throw new AskRefused(`an answer has no field ${key}`, { field: key });
      const ask = this.asks.get(bare(handle));
      if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle });
      const { option, words, image, plan_hash: planHash, token, steps } = input;
      if (option !== undefined && typeof option !== 'string') throw new AskRefused('the option is an ID', { field: 'option' });
      if (words !== undefined && (typeof words !== 'string' || !words)) throw new AskRefused('words are text', { field: 'words' });
      if (image !== undefined && (typeof image !== 'string' || !SHA256.test(image))) throw new AskRefused('a screenshot is named by its SHA-256, in lower-case hex', { field: 'image' });
      if (option === undefined && words === undefined && image === undefined) throw new AskRefused('an answer chooses an option or says something', { field: 'option' });
      if (token !== undefined && (typeof token !== 'string' || !token)) throw new AskRefused('the click token is text', { field: 'token' });
      // The record refuses longer text or half a surrogate pair, and a refused answer must save no decision (they share one commit).
      for (const [field, text] of [['words', words], ['token', token]] as const) if (typeof text === 'string' && (text.length > 16384 || /\p{Surrogate}/u.test(text) || [...text].length > 8192)) throw new AskRefused(`${field} are well-formed text of at most 8192 characters`, { field });
      if (steps !== undefined && (!Array.isArray(steps) || !steps.every((i) => Number.isInteger(i) && (i as number) >= 0))) throw new AskRefused('steps are the indices of the batch to run', { field: 'steps' });
      const pictures = picturesOf(ask, via, input.pictures, this.pictured(ask));
      const now = this.options.now();
      if (!ask.closed && ask.pending.unanswerable) {
        await this.options.record.append({ ...CORE, ...ask.who, session: ask.session }, { v: 1, id: ulid(now), subject: ask.handle, ts: now, kind: 'ask.unanswerable', data: ask.pending.unanswerable });
        await this.sync();
      }
      if (via === 'channel') {
        if (ask.closed?.outcome === 'unanswerable') throw new AskRefused(this.unanswerableSays(ask), { ask: ask.handle, outcome: ask.closed.outcome });
        if (ask.closed) throw new AskRefused(`${ask.handle} closed as ${ask.closed.outcome}`, { ask: ask.handle, outcome: ask.closed.outcome });
        if (!channelMayAnswer(ask.data)) throw new AskRefused(`${ask.handle} is a ${String(ask.data.kind)} ask, which a channel's account link can't answer: it counts only on the trusted path`, { field: 'writer' });
        const picked = ask.options.find((o) => o.id === option);
        if (picked && picked.decision !== 'none') throw new AskRefused(`${ask.handle}'s ${picked.id} decides ${picked.decision}, which counts only on the trusted path`, { field: 'writer' });
        if (token !== undefined || steps !== undefined || planHash !== undefined) throw new AskRefused('a channel answer approves nothing', { field: 'token' });
      }
      if (ask.closed) {
        // A later answer to a closed ask is refused, and the refusal is recorded; nothing reaches the agent.
        const { outcome, at } = ask.closed;
        await this.options.record.append(asCore(connection), {
          v: 1, id: ulid(now), kind: 'answer.refused', subject: ask.handle, ts: now,
          data: { outcome, closed_at: at, via, option: option ?? null },
        });
        await this.sync();
        if (outcome === 'unanswerable') throw new AskRefused(this.unanswerableSays(ask), { ask: ask.handle, outcome, closed_at: at });
        throw new AskRefused(`${ask.handle} closed as ${outcome} at ${new Date(at).toISOString()}`, { ask: ask.handle, outcome, closed_at: at });
      }
      const already = this.covering(ask).find((d) => d.state === 'active' && d.pos > ask.pos && ask.options.some((o) => o.id === d.answer));
      if (already) {
        await this.options.record.append(asCore({ ...CORE, ...ask.who, session: ask.session }), { v: 1, id: ulid(now), kind: 'decision.applied', subject: ask.handle, ts: now, data: { decision: already.handle, ask: ask.handle } });
        await this.options.record.append(asCore(connection), { v: 1, id: ulid(now), kind: 'answer.refused', subject: ask.handle, ts: now, data: { outcome: 'decided_for_you', closed_at: now, via, option: option ?? null } });
        await this.sync();
        this.hand(ask, already.answer, null, false, ask.options.find((o) => o.id === already.answer)!.decision, already.handle, null, null);
        throw new AskRefused(`${ask.handle} was already answered ${already.answer} by ${this.asks.get(bare(already.ask))?.by ?? 'someone'} (${already.handle}); the first answer stands, so overrule ${already.handle} to change it`, { ask: ask.handle, outcome: 'decided_for_you', closed_at: now });
      }
      // A sign-in task closes only on its probe (#1349): "I did it", or any other answer, leaves it open, saying what the
      // probe reads; a signed-in reading closes it at the next tick. With no probe, it is any block's task.
      const agent = this.options.signIn ? this.signInAgent(ask) : undefined;
      if (agent !== undefined) {
        ask.missing = { check: String(ask.data.proves), reasons: [`your answer doesn't close a sign-in: ${this.probeSays(agent, ask.created)}`], link: null };
        return null;
      }
      const chosen = option === undefined ? undefined : ask.options.find((o) => o.id === option);
      if (option !== undefined && !chosen) throw new AskRefused(`${ask.handle} has no option ${option}`, { option });
      // Words alone are none.
      const decision: Decision = chosen?.decision ?? 'none';
      // Approving part of a batch runs only those (#327): `steps` names, by index into the batch this ask showed in,
      // the asks whose plans run; each named one takes its own allow option, bound to its own plan. The rest stay open.
      const batch = steps === undefined ? [] : this.showing.members(ask.handle);
      if (steps !== undefined) {
        if (decision !== 'allow') throw new AskRefused('steps go with an approval', { field: 'steps' });
        if (!batch.length) throw new AskRefused(`${ask.handle} showed in no batch, so it has no steps`, { field: 'steps', ask: ask.handle });
        const indices = [...new Set(steps as number[])].sort((a, b) => a - b);
        const out = indices.find((i) => i >= batch.length);
        if (out !== undefined) throw new AskRefused(`the batch has ${batch.length} steps, not a step ${out}`, { field: 'steps' });
        if (!indices.some((i) => batch[i] === ask.handle)) throw new AskRefused(`${ask.handle} isn't among the steps it approves`, { field: 'steps', ask: ask.handle });
      }
      // Each member runs the plan it shows, the newest the core proposed for it (the card shows that one too).
      const others = steps === undefined ? [] : [...new Set(steps as number[])].sort((a, b) => a - b).map((i) => batch[i]!).filter((h) => h !== ask.handle).flatMap((h) => {
        const member = this.asks.get(bare(h));
        const allow = member?.options.find((o) => o.decision === 'allow');
        return member && !member.closed && allow ? [{ member, allow }] : [];
      });
      if (decision === 'allow') {
        // An approval binds to the digest of the plan you were shown and to your click's token.
        if ((planHash ?? null) !== (ask.plan?.hash ?? null)) throw new AskRefused(`${ask.handle}'s approval names a plan it didn't show`, { field: 'plan_hash' });
        if (token === undefined) throw new AskRefused('an approval binds to its click token', { field: 'token' });
      }
      // A yes to a step that can't be undone is answered now, and the step starts only after the hub's hold (#1101):
      // this ask, and each member of the batch, whose plan holds one. The rest run at once.
      const until = now + HOLD_MS;
      const holds = new Set(decision === 'allow' && via !== 'channel' ? [ask, ...others.map((o) => o.member)].filter((a) => this.holdsYes(a)) : []);
      // The fold's "answer them together" answers, with its recommended option, each open ask of its thread that
      // you've seen: the ones it holds and the ones already on their own cards. An ask still queued for a batch
      // isn't answered unseen, and one whose recommended option approves, or an unblock, waits for its own card.
      // Answering for several asks at once is for the person they were raised for alone.
      if (ask.fold && chosen?.id === TOGETHER && (ask.who.actor !== connection.actor || ask.who.scope !== connection.scope)) {
        throw new AskRefused(`${ask.handle} was raised for ${ask.who.actor} in ${ask.who.scope}`, { field: 'ask', ask: ask.handle });
      }
      const together = ask.fold && chosen?.id === TOGETHER
        ? this.openIn(ask.thread).flatMap((a) => {
          const recommended = a.options.find((o) => o.id === a.data.recommended);
          // Only asks you've seen, in this exception or on their own card and not put off with Later; an unblock closes only on its check.
          const seen = (a.folded === ask.handle || !this.inFold(a)) && a.shown && a.later === undefined;
          return a !== ask && a.who.actor === ask.who.actor && a.who.scope === ask.who.scope && seen && a.data.kind !== 'unblock' && recommended && recommended.decision !== 'allow' ? [{ a, option: recommended }] : [];
        })
        : [];
      // Each one is delivered as soon as it's recorded, so a write that fails partway leaves the rest open, not closed unheard.
      for (const { a, option: o } of together) {
        await this.options.record.append(asCore(connection), {
          v, id: ulid(now), kind: 'ask.answered', subject: a.handle, ts: now,
          data: { answer: o.id, option: o.id, plan_hash: null, decision: o.decision, via, verified: true, on: this.pinNow(a)!, token: null, words: null, image: null },
        });
        await this.sync();
        this.hand(a, o.id, null, false, o.decision);
        ask.receiptAlso.push(a.handle);
      }
      // The same question from other threads, shown through this card, takes the same option.
      const riders = chosen ? this.open().filter((a) => this.rides(a) === ask) : [];
      // An option you chose is saved as a decision for the ask's repo, or its session, whatever its words claim. A
      // block's task saves none: "I did it" answers this block, and the next one of its kind needs doing again (#85).
      // A card with a target only the agent read (#1098), or for a plug-in's send, saves your answer for this ask only.
      const scope = chosen && via !== 'channel' && !ask.fold && !ask.block && this.keys.alone(ask) === null ? this.scopeOf(ask) : null;
      await allThrough([this.options.record.append(asCore(connection), {
        v: pictures ? 7 : v, id: ulid(now), kind: 'ask.answered', subject: ask.handle, ts: now,
        data: {
          answer: option ?? (words as string | undefined) ?? (image as string), option: chosen?.id ?? null, plan_hash: decision === 'allow' ? ask.plan?.hash ?? null : null, decision,
          via, verified: true, on: this.pinNow(ask)!, token: token ?? null, words: (words as string | undefined) ?? null, image: (image as string | undefined) ?? null,
          ...(pictures ? { pictures } : {}),
        },
      }), scope === null || holds.has(ask) ? undefined : this.saveAt(connection, ask, scope, chosen!.id)]); // one turn, so one durable commit holds both (#22)
      await this.sync();
      const give = (): void => this.hand(ask, chosen?.id ?? null, (words as string | undefined) ?? null, false, decision, null, null, null, (image as string | undefined) ?? null);
      // A held yes saves its decision once its step starts.
      if (holds.has(ask)) await this.holdSteps(connection, ask, until, give, scope);
      else give();
      for (const rider of riders) {
        await this.options.record.append(asCore({ ...connection, ...rider.who }), {
          v, id: ulid(now), kind: 'ask.answered', subject: rider.handle, ts: now,
          data: { answer: chosen!.id, option: chosen!.id, plan_hash: null, decision, via, verified: true, on: this.pinNow(rider)!, token: null, words: null, image: null },
        });
        await this.sync();
        // The same question through this card is held with it.
        const ride = (): void => this.hand(rider, chosen!.id, null, false, decision);
        if (holds.has(ask)) await this.holdSteps(connection, rider, until, ride, null);
        else ride();
        ask.receiptAlso.push(rider.handle);
      }
      for (const { member, allow } of others) {
        await this.options.record.append(asCore({ ...connection, ...member.who }), {
          v, id: ulid(now), kind: 'ask.answered', subject: member.handle, ts: now,
          data: { answer: allow.id, option: allow.id, plan_hash: member.plan?.hash ?? null, decision: allow.decision, via, verified: true, on: this.pinNow(member)!, token: token ?? null, words: null, image: null },
        });
        await this.sync();
        const run = (): void => this.hand(member, allow.id, null, false, allow.decision);
        if (holds.has(member)) await this.holdSteps(connection, member, until, run, null);
        else run();
        ask.receiptAlso.push(member.handle);
      }
      await this.settle();
      return scope === null || holds.has(ask) ? null : String(ask.data.key);
    });
    if (saved !== null) await this.reconsult(saved);
  }

  // ---- The hold before what can't be undone (#1101; design: Plans before acting).

  /**
   * Whether the hub holds the steps your yes to `ask` runs: its plan has one that can't be undone and acts where others see
   * it or DeepBuild can't put it back (a push, a send, a delete outside staging, an outside post), which the plan marks
   * public. A permission granted on your machine runs at once.
   */
  private holdsYes(ask: Ask): boolean {
    if (this.options.plant === 'hold-starts-at-click' || !ask.plan) return false;
    return this.options.plant === 'batch-holds-all' || this.unrecoverable(ask).length > 0;
  }

  /** The steps of an ask's plan the hold covers, each as it says what it does. */
  private unrecoverable(ask: Ask): string[] {
    const steps = ask.plan?.steps ?? [];
    const held = steps.filter((step) => cantUndo(step) && step.public);
    return (held.length || this.options.plant !== 'batch-holds-all' ? held : steps).map((step) => step.does);
  }

  /** Your answered yes to `ask`, its steps held until `until` (#1101): recorded, and how they start kept for then. */
  private async holdSteps(connection: Connection, ask: Ask, until: number, give: () => void, save: string | null): Promise<void> {
    const now = this.options.now();
    await this.options.record.append(asCore({ ...connection, ...ask.who }), { v: 1, id: ulid(now), kind: 'approval.held', subject: ask.handle, ts: now, data: { until, steps: this.unrecoverable(ask) } });
    await this.sync();
    if (ask.held) ask.held.run = { give, connection, save };
  }

  /** A held step withdrawn before it started (#1101), by your Undo or the hub starting again: its ask is open again. */
  private async withdraw(ask: Ask, restarted: boolean, connection?: Connection): Promise<void> {
    const now = this.options.now();
    const as = connection ? asCore({ ...connection, ...ask.who }) : { ...CORE, ...ask.who, ...(ask.session ? { session: ask.session } : {}) };
    const steps = ask.held?.steps ?? this.unrecoverable(ask);
    await this.options.record.append(as, { v: 1, id: ulid(now), kind: 'approval.withdrawn', subject: ask.handle, ts: now, data: { steps: steps.length ? steps : (ask.plan?.steps ?? []).map((s) => s.does), restarted } });
    await this.sync();
  }

  /**
   * Each held step whose hold is over starts: recorded, your answer handed on as it was given, and the decision it saves
   * saved. One the log holds from before the hub started again is withdrawn, so it never runs unseen.
   */
  private async endHolds(): Promise<void> {
    const now = this.options.now();
    for (const ask of [...this.asks.values()]) {
      const held = ask.held;
      if (!held || ask.closed?.outcome !== 'answered') continue;
      if (!held.run && this.options.plant !== 'restart-runs-held') {
        await this.withdraw(ask, true);
        continue;
      }
      if (now < held.until) continue;
      const run = held.run ?? { give: () => this.hand(ask, ask.closed?.answer ?? null, null, false, 'allow'), connection: { ...CORE, ...ask.who }, save: null };
      await this.options.record.append({ ...CORE, ...ask.who, ...(ask.session ? { session: ask.session } : {}) }, { v: 1, id: ulid(now), kind: 'approval.started', subject: ask.handle, ts: now, data: { steps: held.steps } });
      await this.sync();
      run.give();
      if (run.save !== null && ask.closed.answer !== undefined) {
        await this.saveAt(run.connection, ask, run.save, ask.closed.answer);
        void this.reconsult(String(ask.data.key)).catch(() => undefined);
      }
    }
  }

  /** The steps Undo on `ask`'s card withdraws (#1101): its own, held, and each other its same yes holds, by its click. */
  private heldBy(ask: Ask): Ask[] {
    const token = ask.approval?.token ?? null;
    const same = (a: Ask): boolean => a === ask || (token !== null && a.approval?.token === token);
    // The planted Undo withdraws the batch's steps that already ran too.
    const ran = (a: Ask): boolean => this.options.plant === 'undo-withdraws-ran' && a.closed?.outcome === 'answered';
    return [...this.asks.values()].filter((a) => a.closed?.outcome === 'answered' && same(a) && (a.held !== undefined || ran(a)));
  }

  holding(handle: string): Promise<boolean> {
    return this.exclusive(async () => {
      await this.sync();
      await this.endHolds();
      const ask = this.asks.get(bare(handle));
      return ask !== undefined && this.heldBy(ask).some((a) => a.held);
    });
  }

  stepHeld(handle: string): Promise<boolean> {
    return this.exclusive(async () => {
      await this.sync();
      await this.endHolds();
      return this.asks.get(bare(handle))?.held !== undefined;
    });
  }

  heldUntil(): number | null {
    const until = [...this.asks.values()].flatMap((a) => (a.held?.run ? [a.held.until] : []));
    return until.length ? Math.min(...until) : null;
  }

  away(from: number, to: number): Promise<void> {
    return this.exclusive(async () => {
      await this.sync();
      await this.deadlines.moveAway(from, to);
      await this.settle();
    });
  }

  notifications(off: boolean): Promise<void> {
    return this.exclusive(async () => {
      await this.sync();
      const since = this.notificationsOff;
      this.notificationsOff = off ? since ?? this.options.now() : undefined;
      if (off || since === undefined) return;
      for (const ask of this.open()) if (!seenCard(ask)) await this.deadlines.moveUnseen(ask, since);
      await this.sync();
      await this.settle();
    });
  }

  async tick(): Promise<void> {
    const reopened = await this.exclusive(async () => this.open().filter((a) => a.reopened && delete a.reopened).map((a) => a.handle));
    for (const handle of reopened) await this.consult(handle).catch(() => undefined);
    await this.exclusive(async () => { for (const handle of reopened) delete this.asks.get(bare(handle))?.consulting; await this.sync(); await this.settle(); });
  }

  batchDue(): Promise<boolean> { return this.exclusive(async () => this.showing.batchDue(this.options.now())); }
  routeDue(): Promise<boolean> { return this.exclusive(async () => { await this.sync(); const now = this.options.now(); return this.offline.size > 0 || this.open().some((a) => secondRouteDue(a, now)); }); }

  card(handle: string): Promise<Card> {
    return this.exclusive(async () => {
      await this.sync();
      const ask = this.asks.get(bare(handle));
      if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle });
      return this.cardOf(ask, true);
    });
  }

  needsYou(): Promise<Card[]> {
    return this.exclusive(async () => {
      await this.sync();
      // The same question from another thread shows through the older one's card.
      const shown = this.open().filter((a) => this.status(a) === 'shown' && !this.rides(a));
      // One load runs each git command once per worktree and commit (#2647): its cards share what git said.
      const said: GitSaid = new Map();
      return Promise.all(shown.map((a) => this.cardOf(a, true, said)));
    });
  }

  holds(session: string, step: Step): Promise<string[]> {
    return this.exclusive(async () => {
      await this.sync();
      // Under a provisional ask, work goes on; only a step that leaves the machine waits for the answer.
      if (!step.leaves_machine) return [];
      const thread = this.threadOf(session);
      const held = this.openIn(thread).filter((a) => a.data.provisional === true);
      // A session held on an ask: it shows at once, cap or not.
      // A folded ask shows through its thread's exception, itself included there.
      const cards = new Set(held.flatMap((a) => (this.inFold(a) ? [...this.openIn(a.thread).filter((f) => f.handle === a.folded), a] : [a])));
      await this.showNow([...cards].filter((a) => !a.shown || a.later !== undefined).sort((a, b) => a.pos - b.pos));
      return held.map((a) => a.handle);
    });
  }

  async handTo(handle: string, person: string, people: readonly string[]): Promise<HandTargets> {
    const ask = await this.synced(handle);
    return handTargets(ask, person, people, await approversFor(ask, this.sessions.get(ask.session)?.worktree));
  }

  async handOn(connection: Connection, handle: string, to: string, why: string, people: readonly string[]): Promise<void> {
    const known = await this.synced(handle), approvers = await approversFor(known, this.sessions.get(known.session)?.worktree);
    return this.exclusive(async () => {
      await this.sync();
      if (TRUSTED[connection.writer] === undefined) throw new AskRefused(`A hand-on counts only as a person's own action, not from ${connection.writer}`, { field: 'writer' });
      const ask = this.asks.get(bare(handle)); if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle });
      const line = why.trim();
      if (!line || line.length > 500 || /[\r\n]/.test(line)) throw new AskRefused('Say why in one line of 1 to 500 characters', { field: 'why', ask: ask.handle });
      const refused = handRefusal(ask, connection.actor, to, people, approvers);
      if (refused !== null) throw new AskRefused(refused, { field: 'to', ask: ask.handle, ...(ask.closed ? { outcome: ask.closed.outcome, closed_at: ask.closed.at } : {}) });
      const now = this.options.now();
      await this.options.record.append(asCore(connection), { v: 1, id: ulid(now), kind: 'ask.handed', subject: ask.handle, ts: now, data: { from: connection.actor, to, why: line } });
      await this.handedWrong(ask, to, now);
      await this.sync();
      await this.settle();
    });
  }

  private synced(handle: string): Promise<Ask> {
    return this.exclusive(async () => { await this.sync(); const ask = this.asks.get(bare(handle)); if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle }); return ask; });
  }

  private async handedWrong(ask: Ask, to: string, now: number): Promise<void> {
    const as = { ...CORE, ...ask.who, ...(ask.session ? { session: ask.session } : {}) };
    if (this.options.plant === 'deadline-restart') await this.options.record.append(as, { v: 1, id: ulid(now), kind: 'deadline.moved', subject: ask.handle, ts: now, data: { span: now + ask.wait - (ask.data.deadline as number), deadline: now + ask.wait, because: 'notice' } });
    if (this.options.plant !== 'second-ask') return;
    const id = ulid(now);
    await this.options.record.append(as, { v: 'may_answer' in ask.data ? 6 : 1, id, kind: 'ask.created', ts: now, data: { ...ask.data, deadline: now + ask.wait } });
    await this.options.record.append(as, { v: 2, id: ulid(now), kind: 'ask.routed', subject: `ask:${id}`, ts: now, data: { to, first: null, next: null, because: 'owners' } });
  }

  /** Later until `before` ms ahead of the ask's deadline, the earliest it could hide (#1462). */
  async laterBefore(connection: Connection, handle: string, before: number): Promise<void> {
    await this.sync();
    const ask = this.asks.get(bare(handle));
    if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle });
    return this.later(connection, handle, Math.max(0, this.dueBy(ask) - before));
  }

  later(connection: Connection, handle: string, until: number): Promise<void> {
    return this.exclusive(async () => {
      await this.sync();
      if (TRUSTED[connection.writer] === undefined) throw new AskRefused(`Later counts only on the trusted path, not from ${connection.writer}`, { field: 'writer' });
      const ask = this.asks.get(bare(handle));
      if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle });
      if (ask.closed) throw new AskRefused(`${ask.handle} closed as ${ask.closed.outcome}`, { ask: ask.handle, outcome: ask.closed.outcome, closed_at: ask.closed.at });
      // Later hides an ask from the person it was raised for, so only they put it off.
      if (ask.who.actor !== connection.actor || ask.who.scope !== connection.scope) throw new AskRefused(`${ask.handle} was raised for ${ask.who.actor} in ${ask.who.scope}`, { field: 'ask', ask: ask.handle });
      // An ask the fold holds shows only through its exception, so Later goes there.
      if (this.inFold(ask)) throw new AskRefused(`${ask.handle} shows in ${ask.folded}; put that off instead`, { field: 'ask', ask: ask.handle });
      // For the exception, the earliest deadline among the asks it holds: none of them may pass hidden.
      const deadline = this.dueBy(ask);
      if (!Number.isSafeInteger(until) || until < 0) throw new AskRefused('Later takes a time in ms since the epoch', { field: 'until' });
      if (until >= deadline) throw new AskRefused(`Later can't pass ${ask.handle}'s deadline, ${new Date(deadline).toISOString()}`, { field: 'until', ask: ask.handle });
      const now = this.options.now();
      await this.options.record.append(asCore(connection), { v: 1, id: ulid(now), kind: 'ask.later', subject: ask.handle, ts: now, data: { until } });
      await this.sync();
      await this.settle();
    });
  }

  undo(connection: Connection, handle: string): Promise<void> {
    return this.exclusive(async () => {
      await this.sync();
      if (TRUSTED[connection.writer] === undefined) throw new AskRefused(`an undo counts only on the trusted path, not from ${connection.writer}`, { field: 'writer' });
      const ask = this.asks.get(bare(handle));
      if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle });
      // Undo inside the hold (#1101): each step your yes on this card holds is withdrawn and never starts, and its ask is
      // open again; a step that already started stays as it ran.
      await this.endHolds();
      const held = this.heldBy(ask);
      if (held.some((a) => a.held)) {
        // The planted host takes the Undo and lets the steps run anyway.
        if (this.options.plant !== 'undo-runs-anyway') for (const a of held) await this.withdraw(a, false, connection);
        // The planted host closes each as declined instead.
        if (this.options.plant === 'undo-closes-declined') {
          const now = this.options.now();
          for (const a of held) {
            const no = a.options.find((o) => o.decision === 'deny');
            if (!no || a.closed) continue;
            await this.options.record.append(asCore({ ...connection, ...a.who }), { v: 6, id: ulid(now), kind: 'ask.answered', subject: a.handle, ts: now, data: { answer: no.id, option: no.id, plan_hash: null, decision: 'deny', via: TRUSTED[connection.writer]!, verified: true, on: this.pinNow(a)!, token: null, words: null, image: null } });
            await this.sync();
            this.hand(a, no.id, null, false, 'deny');
          }
        }
        await this.settle();
        return;
      }
      // Only a default is undone: an answer stands, and an open ask has nothing to undo.
      if (ask.closed?.outcome !== 'defaulted') {
        throw new AskRefused(ask.closed ? `${ask.handle} closed as ${ask.closed.outcome}, not by its default` : `${ask.handle} is open; there's no default to undo`, { ask: ask.handle, ...(ask.closed ? { outcome: ask.closed.outcome, closed_at: ask.closed.at } : {}) });
      }
      const now = this.options.now();
      const deadline = now + ask.wait;
      await this.options.record.append(asCore({ ...connection, ...ask.who }), { v: 1, id: ulid(now), kind: 'default.undone', subject: ask.handle, ts: now, data: { deadline } });
      await this.sync();
      await this.settle();
    });
  }

  inbox(): Promise<InboxRow[]> {
    return this.exclusive(async () => {
      await this.sync();
      const now = this.options.now();
      // A block someone else owns never reaches your inbox; the request drafted for it does.
      return [...this.asks.values()].filter((a) => !a.theirs).map((a) => ({
        ask: a.handle, kind: a.data.kind as AskKind, session: a.session, status: this.status(a),
        outcome: a.closed?.outcome ?? 'unanswered', closed_at: a.closed?.at ?? null, owner: String(a.data.owner), routes: [...a.routes], handed: a.handed.map((h) => ({ ...h })), next: nextRoute(a), answered_by: answeredBy(a, (h) => this.asks.get(bare(h)), (d) => this.decisions.get(d)?.ask), age: now - a.created,
        request: a.request ? { ...a.request } : null, decision: a.closed?.decision ?? null, missing: a.closed ? null : a.missing ?? null, words: [...a.words],
        holder: a.fold, folded: !a.closed && this.inFold(a) ? a.folded! : null, actor: a.who.actor, scope: a.who.scope,
      }));
    });
  }

  stillFails(check: string, reasons: string[], cleared?: string): Promise<void> {
    return this.exclusive(async () => {
      await this.sync();
      for (const a of this.open()) if (a.data.kind === 'unblock' && a.data.proves === check) { if (cleared) a.pending.moot ??= { because: 'item_cleared', item: cleared }; else a.missing = { check, reasons: [...reasons], link: null }; }
      if (cleared) await this.settle();
    });
  }

  signIn(connection: Connection, agent: string, unblocks: string): Promise<string> {
    return this.exclusive(async () => {
      await this.sync();
      const signature = signInSignature(agent);
      const open = this.blockTasks.get(signature);
      if (open) return open.handle;
      const now = this.options.now();
      const template = askSources().find((r) => r.source === BLOCK_SOURCE)!.fixture.ask as Obj;
      const { deadline: _deadline, ...rest } = template;
      const data = this.fill(undefined, {
        ...rest, ...signInText(agent, false), owner: connection.actor, key: blockKey(signature), pinned_to: { kind: 'evidence', ref: sha256Hex(new TextEncoder().encode(signature)) },
        unblocks: [unblocks], proves: signInProbe(agent),
      }, now) as Obj;
      const id = ulid(now);
      const checked = validate('ask.created@6', { v: 6, id, kind: 'ask.created', writer: 'core', actor: connection.actor, scope: connection.scope, ts: now, data });
      if (!checked.ok) throw new AskRefused(`ask.created@6 refuses the sign-in task at ${checked.issues[0]!.path}: ${checked.issues[0]!.remediation}`, { field: checked.issues[0]!.path, source: BLOCK_SOURCE });
      await this.options.record.append({ ...CORE, actor: connection.actor, scope: connection.scope }, { v: 6, id, kind: 'ask.created', ts: now, data });
      await this.sync();
      await this.settle();
      return `ask:${id}`;
    });
  }

  authorized(handle: string, planHash: string): Promise<string | null> {
    return this.exclusive(async () => {
      await this.sync();
      await this.endHolds();
      const ask = this.asks.get(bare(handle));
      // A step the hub still holds hasn't been let run (#1101).
      if (ask?.held) return null;
      const approval = ask?.closed?.outcome === 'answered' ? ask.approval : undefined;
      return approval?.decision === 'allow' && approval.hash === planHash ? approval.token : null;
    });
  }

  async beforeStep(handle: string, step: PlanStep): Promise<StepCheck> {
    const check = await this.exclusive(async (): Promise<StepCheck | { again: Ask; key: string }> => {
      await this.sync();
      await this.endHolds();
      const ask = this.asks.get(bare(handle));
      if (!ask || ask.data.kind !== 'authority') throw new AskRefused(`${handle} is no authority ask`, { ask: handle });
      // Its steps wait out the hub's hold first (#1101).
      if (ask.held) return { run: false, ask: ask.handle };
      const marked = markStep(step);
      const approval = ask.closed?.outcome === 'answered' && ask.approval?.decision === 'allow' ? ask.approval : undefined;
      // Not yet answered, or answered anything but yes: the run waits on the ask itself.
      if (!approval) return { run: false, ask: ask.handle };
      // Your yes covers the plan it bound, and of it only the steps switched on.
      const at = approval.hash !== null && approval.hash === ask.plan?.hash
        ? ask.plan.steps.findIndex((s, i) => sameStep(s, marked) && (approval.steps === null || approval.steps.includes(i))) : -1;
      if (at >= 0) return { run: true };
      // Outside it: asked again, once, for that step.
      const key = sha256Hex(canonicalize({ again: ask.handle, step: marked as unknown as JsonValue }));
      const asked = this.open().find((a) => a.data.key === key);
      return asked ? { run: false, ask: asked.handle } : { again: ask, key };
    });
    if (!('again' in check)) return check;
    const { again: ask, key } = check;
    const now = this.options.now();
    const raised = await this.raise({ ...CORE, ...ask.who, ...(ask.session ? { session: ask.session } : {}) }, OUTSIDE_SOURCE, {
      kind: 'authority', may_answer: 'trusted_path', question: `The run ${ask.handle} approved would also: ${step.does}. Your yes didn't cover it. Let it?`.slice(0, 8192),
      options: ask.options.map((o) => ({ ...o })), recommended: null, deadline: now + ask.wait, fallback: ask.data.fallback!,
      default: ask.options.find((o) => o.decision === 'deny')!.id, provisional: false, owner: ask.data.owner!, key, pinned_to: ask.data.pinned_to!,
    }, { steps: [step], diff: sha256Hex(canonicalize({ outside: ask.handle, key })) });
    return { run: false, ask: raised };
  }

  batch(batch: string): Promise<BatchCard> {
    return this.exclusive(async () => {
      await this.sync();
      return { batch, steps: this.batchSteps(batch) };
    });
  }

  approveBatch(connection: Connection, batch: string, input: { token: string; switches: { ask: string; step: number; on: boolean }[] }): Promise<void> {
    return this.exclusive(async () => {
      await this.sync();
      const via = TRUSTED[connection.writer];
      if (via === undefined) throw new AskRefused(`an answer counts only on the trusted path, not from ${connection.writer}`, { field: 'writer' });
      if (!isObj(input) || typeof input.token !== 'string' || !input.token) throw new AskRefused('an approval binds to its click token', { field: 'token' });
      if (!Array.isArray(input.switches)) throw new AskRefused('a batch is approved with the switches you turned', { field: 'switches' });
      const steps = this.batchSteps(batch);
      if (!steps.length) throw new AskRefused(`${batch} shows no plan to approve`, { field: 'batch' });
      // Each step keeps the switch it started with unless you turned its own.
      const on = new Map(steps.map((s) => [`${s.ask}#${s.step}`, s.on]));
      for (const sw of input.switches) {
        const id = isObj(sw) ? `${String(sw.ask)}#${String(sw.step)}` : '';
        if (!on.has(id) || typeof sw.on !== 'boolean') throw new AskRefused(`${batch} has no step ${id}`, { field: 'switches' });
        on.set(id, sw.on);
      }
      const now = this.options.now();
      for (const handle of new Set(steps.map((s) => s.ask))) {
        const ask = this.asks.get(bare(handle))!;
        const allow = ask.options.find((o) => o.decision === 'allow');
        if (!allow || !ask.plan) continue;
        const chosen = steps.filter((s) => s.ask === handle && on.get(`${s.ask}#${s.step}`)).map((s) => s.step);
        // A plan with none of its steps switched on isn't approved: it waits for its own card.
        if (!chosen.length) continue;
        await this.options.record.append(asCore({ ...connection, ...ask.who }), {
          v: 3, id: ulid(now), kind: 'ask.answered', subject: ask.handle, ts: now,
          data: { answer: allow.id, plan_hash: ask.plan.hash, decision: 'allow', via, verified: true, on: this.pinNow(ask)!, token: input.token, steps: chosen },
        });
        await this.sync();
        this.hand(ask, allow.id, null, false, 'allow');
      }
      await this.settle();
    });
  }

  private batchSteps(batch: string): BatchCard['steps'] { return this.showing.batchSteps(batch); }

  registerResolver(name: string, resolver: Resolver): () => void {
    return this.gate.registerResolver(name, resolver);
  }

  async saveDecision(connection: Connection, handle: string, scope: DecisionScope): Promise<string> {
    const saved = await this.exclusive(async () => {
      await this.sync();
      if (TRUSTED[connection.writer] === undefined) throw new AskRefused(`a decision is saved only on the trusted path, not from ${connection.writer}`, { field: 'writer' });
      const ask = this.asks.get(bare(handle));
      if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle });
      const answer = ask.closed?.outcome === 'answered' ? ask.closed.answer : undefined;
      if (answer === undefined || !ask.options.some((o) => o.id === answer)) throw new AskRefused(`${ask.handle} wasn't answered with an option, so there is no decision to save`, { ask: ask.handle });
      const alone = this.keys.alone(ask);
      if (alone !== null) throw new AskRefused(`${ask.handle} ${alone}, so your answer holds for this ask only`, { field: 'scope', ask: ask.handle });
      let at: string;
      if (scope === 'all') at = 'all';
      else if (scope === 'session') {
        if (!ask.session) throw new AskRefused(`${ask.handle} was raised in no session`, { field: 'scope', ask: ask.handle });
        at = `session:${letters(ask.session)}`;
      } else {
        const repo = this.repoOf(ask.session);
        if (repo === null) throw new AskRefused(`${ask.handle}'s session started in no repo the record knows`, { field: 'scope', ask: ask.handle });
        at = `repo:${repo}`;
      }
      // Saving at a scope overrules nothing by itself.
      return { decision: await this.saveAt(connection, ask, at, answer, false), key: String(ask.data.key) };
    });
    await this.reconsult(saved.key);
    return saved.decision;
  }

  async overrule(connection: Connection, handle: string, input: { option: string; plan_hash?: string | null; token?: string }): Promise<string> {
    const saved = await this.exclusive(async () => {
      await this.sync();
      if (TRUSTED[connection.writer] === undefined) throw new AskRefused(`an overrule counts only on the trusted path, not from ${connection.writer}`, { field: 'writer' });
      const ask = this.asks.get(bare(handle));
      if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle });
      const old = ask.closed?.outcome === 'decided_for_you' ? ask.closed.decision : undefined;
      if (old === undefined) throw new AskRefused(`${ask.handle} wasn't decided for you, so there's no automatic answer to overrule`, { ask: ask.handle });
      const option = ask.options.find((o) => o.id === input.option);
      if (!option) throw new AskRefused(`${ask.handle} has no option ${String(input.option)}`, { option: String(input.option) });
      if (option.id === ask.closed!.answer) throw new AskRefused(`${old} already answered ${ask.handle} with ${option.id}`, { option: option.id });
      // An approval binds to the plan it was shown and to your click's token, as on the card.
      if (option.decision === 'allow') {
        if ((input.plan_hash ?? null) !== (ask.plan?.hash ?? null)) throw new AskRefused(`${ask.handle}'s approval names a plan it didn't show`, { field: 'plan_hash' });
        if (typeof input.token !== 'string' || !input.token) throw new AskRefused('an approval binds to its click token', { field: 'token' });
      }
      const scope = this.scopeOf(ask);
      if (scope === null) throw new AskRefused(`${ask.handle} was raised in no session or repo to save your answer for`, { field: 'scope', ask: ask.handle });
      // The decision that answered is overruled at the ask's scope, whatever else covers it there.
      const decision = await this.saveAt(connection, ask, scope, option.id);
      if (!this.decisions.get(old)?.overruled.has(scope)) {
        const now = this.options.now();
        await this.options.record.append(asCore(connection), { v: 2, id: ulid(now), kind: 'decision.overruled', subject: old, ts: now, data: { decision: old, at: scope } });
        await this.sync();
      }
      // The agent hears your answer, which undoes the one the decision gave.
      this.hand(ask, option.id, null, false, option.decision, null, ask.closed!.answer ?? null);
      return { decision, key: String(ask.data.key) };
    });
    await this.reconsult(saved.key);
    return saved.decision;
  }

  async widen(connection: Connection, handle: string, decision: string): Promise<void> {
    const key = await this.exclusive(async () => {
      await this.sync();
      if (TRUSTED[connection.writer] === undefined) throw new AskRefused(`a wider scope is confirmed only on the trusted path, not from ${connection.writer}`, { field: 'writer' });
      const ask = this.asks.get(bare(handle));
      if (!ask) throw new AskRefused(`${handle} is no ask`, { ask: handle });
      if (ask.closed) throw new AskRefused(`${ask.handle} closed as ${ask.closed.outcome}`, { ask: ask.handle, outcome: ask.closed.outcome, closed_at: ask.closed.at });
      // Only an active decision of the ask's own key widens: wider, it then covers the ask. A frozen rule's evidence
      // can't decide yet, and a revoked one answers nothing.
      const held = await this.heldOf(decision);
      if (!held) throw new AskRefused(`${decision} is no decision`, { field: 'decision', ask: ask.handle });
      if (held.state !== 'active') throw new AskRefused(`${decision} is ${held.state}, so it can't widen`, { field: 'decision', ask: ask.handle });
      if (held.key !== ask.data.key) throw new AskRefused(`${decision} answers another question than ${ask.handle}, so a wider scope wouldn't cover it`, { field: 'decision', ask: ask.handle });
      const lines = linesOf(ask.data.subject);
      if (needsPerson(ask.data).length || this.keys.alone(ask) !== null || (held.bound !== null && lines !== null && lines > held.bound)) throw new AskRefused(`${decision} can't cover ${ask.handle} at any scope`, { field: 'decision', ask: ask.handle });
      const option = ask.options.find((o) => o.id === held.answer);
      if (!option) throw new AskRefused(`${ask.handle} has no option ${held.answer}`, { option: held.answer });
      const widened = await this.saveAt(connection, ask, 'all', held.answer, false);
      const now = this.options.now();
      await this.options.record.append(asCore({ ...connection, ...ask.who, session: ask.session }), { v: 1, id: ulid(now), kind: 'decision.applied', subject: ask.handle, ts: now, data: { decision: widened, ask: ask.handle } });
      await this.sync();
      this.hand(ask, option.id, null, false, option.decision, widened);
      await this.settle();
      return String(ask.data.key);
    });
    await this.reconsult(key);
  }

  revokeDecision(connection: Connection, handle: string): Promise<void> {
    return this.exclusive(async () => {
      await this.sync();
      if (TRUSTED[connection.writer] === undefined) throw new AskRefused(`a decision is revoked only on the trusted path, not from ${connection.writer}`, { field: 'writer' });
      const decision = await this.heldOf(handle);
      if (!decision) throw new AskRefused(`${handle} is no decision`, { field: 'decision' });
      if (decision.state === 'revoked') throw new AskRefused(`${handle} is already revoked or overruled`, { field: 'decision' });
      const now = this.options.now();
      await this.options.record.append(asCore(connection), { v: 1, id: ulid(now), kind: 'decision.revoked', subject: handle, ts: now, data: { decision: handle } });
      await this.sync();
    });
  }

  refusals(handle: string): Promise<Refusal[]> {
    return this.exclusive(async () => {
      await this.sync();
      return this.gate.refusals(handle);
    });
  }

  private repoOf(session: string | undefined): string | null { return this.keys.repoOf(session); }

  /**
   * Every resolver, outside the lock, then their answers under it. An answer counts only when it names a decision
   * that covers the ask (`uncovered`) and chooses that decision's option; anything else is refused, naming the
   * resolver and the decision. The answers that count are applied when they agree, citing the decision; when they
   * disagree nothing is applied, and the ask reaches you showing each. An ask closed meanwhile takes no answer.
   */
  private async consult(handle: string): Promise<void> {
    // With no resolver there is nothing to ask, and no card (its diff of the worktree) to build.
    if (!this.gate.size) return;
    const asked = await this.exclusive(async (): Promise<ResolverAsk | null> => {
      await this.sync();
      const ask = this.asks.get(bare(handle));
      if (!ask || ask.closed) return null;
      const subject = isObj(ask.data.subject) ? (ask.data.subject as unknown as Subject) : null;
      const { routes: _routes, next: _next, answered_by: _by, handed: _handed, ...card } = await this.cardOf(ask);
      return { ...card, session: ask.session, key: String(ask.data.key), repo: this.repoOf(ask.session), subject };
    });
    if (!asked) return;
    const answers = await this.gate.collect(handle, asked);
    if (!answers.length) return;
    await this.exclusive(async () => {
      await this.sync();
      const ask = this.asks.get(bare(handle));
      if (!ask) return;
      await this.gate.accept(handle, ask, answers);
    });
  }

  judged(connection: Connection, handle: string, judged: { rule: Tally; yours: Tally; margin: number; judgment: Judgment }): Promise<RuleState> {
    return this.exclusive(async () => {
      await this.sync();
      if (!JUDGES.has(connection.writer)) throw new AskRefused(`a standing rule is judged by resolver-decisions, not ${connection.writer}`, { field: 'writer' });
      const decision = await this.heldOf(handle);
      if (!decision) throw new AskRefused(`${handle} is no decision`, { field: 'decision' });
      const { rule, yours, margin, judgment } = judged;
      const next = VERDICT_STATE[judgment?.verdict];
      if (!next) throw new AskRefused('a judgment says widen, undecided or FAIL', { field: 'verdict' });
      // Revoked is final; a judgment that leaves the state as it is records nothing.
      if (decision.state === 'revoked' || decision.state === next) return decision.state;
      const now = this.options.now();
      await this.options.record.append(asCore(connection), {
        v: 1, id: ulid(now), kind: 'decision.judged', subject: handle, ts: now,
        data: {
          decision: handle, state: next, verdict: judgment.verdict,
          rule: { cases: rule.cases, broke: rule.broke, lower: judgment.rule.lower, upper: judgment.rule.upper },
          yours: { cases: yours.cases, broke: yours.broke, upper: judgment.yours }, margin, limit: judgment.limit, more: judgment.more,
        },
      });
      await this.sync();
      return decision.state;
    });
  }

  /** After a decision is saved, each open ask of its key is offered to the resolvers again: one it covers closes as decided for you. */
  private async reconsult(key: string): Promise<void> {
    const open = await this.exclusive(async () => {
      await this.sync();
      return this.open().filter((a) => a.data.key === key).map((a) => a.handle);
    });
    for (const handle of open) await this.consult(handle);
  }

  /**
   * Your answer saved as a decision at a scope, under the lock: and, when you chose an option that decisions covering
   * the ask contradict, each of them overruled at that scope, where they keep answering elsewhere. Its handle.
   */
  private async saveAt(connection: Connection, ask: Ask, scope: string, answer: string, overrules = true): Promise<string> {
    const contradicted = !overrules || needsPerson(ask.data).length ? [] : this.covering(ask).filter((d) => d.answer !== answer);
    const now = this.options.now();
    const id = ulid(now);
    const as = asCore(connection);
    await allThrough([{ v: 1, id, kind: 'decision.created', subject: ask.handle, ts: now, data: { key: String(ask.data.key), scope, answer, ask: ask.handle } }, ...contradicted.map((d) => ({ v: 2, id: ulid(now), kind: 'decision.overruled', subject: d.handle, ts: now, data: { decision: d.handle, at: scope } }))].map((event) => this.options.record.append(as, event))); // one turn, in this order: durable in one commit (#22)
    await this.sync();
    return `decision:${id}`;
  }

  private threadOf(session: string | undefined): string {
    return session === undefined ? '' : this.sessions.get(session)?.thread ?? session;
  }

  /** Your config.json's asks block, with the done.yaml of the session's repo over it key by key. */
  private settingsFor(session: string | undefined): Obj {
    const worktree = session === undefined ? undefined : this.sessions.get(session)?.worktree;
    const key = worktree ?? '';
    let settings = this.read.get(key);
    if (!settings) {
      const home = this.options.home;
      const yours = home === undefined ? {} : readJson(join(home, 'config.json')).asks;
      settings = over(isObj(yours) ? yours : {}, worktree === undefined ? {} : doneYamlAsks(worktree));
      this.read.set(key, settings);
    }
    return settings;
  }

  /** An ask's deadline and default, from the settings for its kind, where the place that raised it left them out. */
  private fill(session: string | undefined, raised: unknown, now: number): unknown {
    if (!isObj(raised) || (raised.deadline !== undefined && raised.default !== undefined)) return raised;
    const kind = String(raised.kind);
    const settings = this.settingsFor(session);
    const data: Obj = { ...raised };
    if (data.deadline === undefined) {
      const wait = duration(isObj(settings.deadline) ? settings.deadline[kind] : undefined);
      // A value nobody declared leaves what depends on it BLOCKED, naming the value.
      if (wait === undefined) throw new AskRefused(`BLOCKED: no deadline for ${kind} asks is declared in your settings or the repo's done.yaml (asks.deadline.${kind})`, { field: 'deadline' });
      data.deadline = now + wait;
    }
    if (data.default === undefined) {
      const policy = isObj(settings.default) ? settings.default[kind] : undefined;
      if (policy === undefined) throw new AskRefused(`BLOCKED: no default for ${kind} asks is declared in your settings or the repo's done.yaml (asks.default.${kind})`, { field: 'default' });
      const options = Array.isArray(data.options) ? data.options.filter(isObj) : [];
      // Only these two name an option by themselves; for the others the raiser names the option that keeps things as they are.
      const id = policy === 'recommended' ? data.recommended : policy === 'no' ? options.find((o) => o.decision === 'deny')?.id : undefined;
      if (typeof id !== 'string') throw new AskRefused(`the ${kind} ask names no option for its default, ${String(policy)}`, { field: 'default' });
      data.default = id;
    }
    return data;
  }

  private status(ask: Ask): InboxStatus { return this.showing.status(ask); }
  private inFold(ask: Ask): boolean { return this.showing.inFold(ask); }
  private inSight(ask: Ask): boolean { return this.showing.inSight(ask); }
  private showNow(asks: Ask[]): Promise<boolean> { return this.showing.showNow(asks); }
  private show(): Promise<boolean> { return this.showing.show(); }
  private dueBy(ask: Ask): number { return this.showing.dueBy(ask); }

  /** The open asks in log order: asks enter the map only from apply, which reads the log in order. */
  private open(): Ask[] {
    return [...this.asks.values()].filter((a) => !a.closed);
  }
  /** The thread's open asks in log order. */
  private openIn(thread: string): Ask[] {
    return (this.threads.get(thread) ?? []).filter((a) => !a.closed);
  }

  private hand(ask: Ask, option: string | null, words: string | null, provisional: boolean, decision: Decision | null, because: string | null = null, undid: string | null = null, budget: BudgetLeft | null = null, image: string | null = null): void {
    const chosen = ask.options.find((o) => o.id === option);
    const recommended = ask.data.recommended as string | null;
    // A different answer undoes the option a provisional ask went on with, or the one an overruled decision gave.
    const undoes = undid ?? (!provisional && ask.data.provisional === true && option !== null && option !== recommended ? recommended : null);
    this.options.deliver({ ask: ask.handle, session: ask.session, option, decision: decision ?? chosen?.decision ?? 'none', words, image, provisional, undoes, because, budget });
  }

  private rides(ask: Ask): Ask | undefined { return this.showing.rides(ask); }
  /**
   * Places each target of a plan from the record of the ask's session (#1098): the prompts a person typed in it, the
   * decisions covering the ask and the plans they were saved from, the remotes its worktree configures, and its
   * archived transcript.
   */
  private async place(ask: Ask, steps: PlanStep[]): Promise<CardTarget[]> {
    for (const [n, st] of steps.entries()) {
      for (const t of st.targets ?? []) {
        if (!isObj(t) || !KINDS.has(t.kind) || typeof t.ref !== 'string' || !t.ref.trim()) throw new AskRefused(`step ${n}'s targets each name a kind (${[...KINDS].join(', ')}) and a ref`, { field: `plan/steps/${n}/targets` });
      }
    }
    const { session } = ask;
    const record = this.options.record;
    const prompts = session
      ? ((await record.raw(`SELECT json_extract(data, '$.text') AS text FROM events WHERE session_id = ? AND kind = 'user.ask' AND json_extract(data, '$.from') IN ('person', 'app')`, [session])) as { text: string }[]).map((r) => String(r.text))
      : [];
    const decisions: { handle: string; targets: Set<string> }[] = [];
    for (const d of this.covering(ask)) {
      let planned = this.asks.get(bare(d.ask))?.plan?.steps;
      if (!planned) {
        // The plan its answer bound: the newest the core proposed before it (#1580).
        const [row] = (await record.raw(`SELECT data FROM events WHERE kind = 'plan.proposed' AND writer = 'core' AND json_extract(data, '$.ask') = ? AND log_pos < COALESCE((SELECT MIN(log_pos) FROM events WHERE kind = 'ask.answered' AND subject = ?), 9007199254740991) ORDER BY log_pos DESC LIMIT 1`, [d.ask, d.ask])) as { data: string }[];
        planned = row ? (JSON.parse(row.data) as { steps: PlanStep[] }).steps : [];
      }
      decisions.push({ handle: d.handle, targets: targetsOf(planned) });
    }
    const transcript = (session ? await record.transcript(letters(session)) : undefined) ?? [];
    return place(steps, { session: letters(session), prompts, transcript, remotes: remotesOf(this.sessions.get(session)?.worktree), decisions }, this.options.plant);
  }

  private scopeOf(ask: Ask): string | null { return this.keys.scopeOf(ask); }
  private scopeCovers(scope: string, ask: Ask): boolean { return this.keys.scopeCovers(scope, ask); }
  private covering(ask: Ask): HeldDecision[] { return this.keys.covering(ask); }
  private suggest(ask: Ask): Card['suggested'] { return this.keys.suggest(ask); }

  /**
   * What the card shows. `presented` is a read through the card surface (`card`, `needsYou`): the first such read
   * fixes what the card says it saves; a resolver's read never presents it.
   */
  private async cardOf(ask: Ask, presented = false, said?: GitSaid): Promise<Card> {
    if (presented && ask.saves === undefined && !ask.closed) {
      ask.saves = this.savesOf(ask);
      if (this.notificationsOff !== undefined) {
        await this.deadlines.moveUnseen(ask, this.notificationsOff);
        await this.sync();
      }
    }
    return {
      ask: ask.handle,
      kind: ask.data.kind as AskKind,
      options: ask.options.map((o) => ({ id: o.id, label: o.label, decision: o.decision })),
      plan: ask.plan ? structuredClone(ask.plan) : null,
      words: [...ask.words],
      changed: await changedSince(ask.data.pinned_to as Obj, this.sessions.get(ask.session)?.worktree, said),
      folded: ask.fold ? this.openIn(ask.thread).filter((a) => a.folded === ask.handle && (a.shown || !a.unread)).map((a) => a.handle) : [],
      undo: ask.closed?.outcome === 'defaulted',
      cost_usd: typeof ask.data.cost_usd === 'number' ? ask.data.cost_usd : null,
      suggested: this.suggest(ask),
      conflict: ask.conflict.map((c) => ({ ...c })),
      needs_person: needsPerson(ask.data),
      budget: ask.budget && !ask.closed ? { ...ask.budget } : null,
      missing: ask.missing && !ask.closed ? { ...ask.missing, reasons: [...ask.missing.reasons] } : null,
      saves: ask.saves ?? null,
      receipt: ask.closed?.outcome === 'answered' && ask.closed.answer !== undefined ? { answer: ask.closed.answer, also: [...ask.receiptAlso] } : null,
      targets: (ask.targets ?? []).map((t) => ({ ...t })),
      routes: [...ask.routes], next: nextRoute(ask), handed: ask.handed.map((h) => ({ ...h })),
      answered_by: answeredBy(ask, (h) => this.asks.get(bare(h)), (d) => this.decisions.get(d)?.ask),
    };
  }

  /** What an answer to the ask would be saved as, said as what answering will do (nothing is saved yet, #1455), and how many other open asks that decision would then answer. */
  private savesOf(ask: Ask): Card['saves'] {
    if (ask.fold || ask.theirs || !ask.options.length) return null;
    if (this.keys.alone(ask) !== null) return { scope: 'Answering saves it for this ask only', also: 0 };
    const scope = this.scopeOf(ask);
    if (scope === null) return null;
    const project = this.sessions.get(ask.session)?.project;
    const words = scope.startsWith('repo:') && project ? `Answering saves it for this repo (${project})` : 'Answering saves it for this session';
    const also = this.open().filter((a) => a !== ask && !a.theirs && !a.fold && a.data.key === ask.data.key && this.scopeCovers(scope, a)).length;
    return { scope: words, also };
  }

  private askerGone(e: Event): void {
    const session = e.session!;
    if ((e.kind === 'session.gone' || e.writer === 'core') && !this.goneEnds.has(session)) this.goneEnds.set(session, { because: e.kind === 'session.gone' ? 'session_gone' : 'session_ended', session: `session:${letters(session)}`, ended_at: e.ts });
    const thread = this.threadOf(session);
    if ([...this.sessions].some(([other, info]) => other !== session && info.thread === thread && !this.endOrder.has(other))) return;
    for (const a of this.openIn(thread)) {
      const gone = this.goneEnds.get(a.session);
      if (gone && !a.block && !a.signIn && !a.theirs && !a.request && a.data.kind !== 'unblock') a.pending.unanswerable ??= gone;
    }
  }

  private unanswerableSays(ask: Ask): string {
    return `${ask.handle} can't be answered: session ${ask.session} ended at ${new Date(ask.closed?.ended ?? ask.closed?.at ?? 0).toISOString()}, so nothing can take your answer; resume the session from its row`;
  }

  private runsOn(session: string, thread: string): void {
    this.goneEnds.delete(session);
    for (const a of this.openIn(thread)) delete a.pending.unanswerable;
  }

  /**
   * Past the newest ended sessions, each one with no ask open or undoable leaves memory: its asks, its attempts and
   * cursor, and the decisions only it could use. The record keeps them all: the session starting again reads its
   * decisions back (`rehydrate`), so it is never asked what it answered (invariant 4). One overruled at a scope stays,
   * since the record's table doesn't keep the scopes. Its stops and what was said of them (#85) go too.
   */
  private forgetEnded(): void {
    for (const session of [...this.endOrder.keys()].slice(0, Math.max(0, this.endOrder.size - ENDED_KEPT))) {
      // A thread with an ask open reads its sessions' attempts and exceptions, and its session's asks may be among them.
      if (this.openIn(this.threadOf(session)).length) continue;
      // A stop not read yet, or one a block task open or closing covers, is still to be acted on: its resume reads them.
      if (this.fresh.has(session) || [...this.blockTasks.values(), ...this.resumes].some((t) => t.block!.stops.has(session))) continue;
      const asks = [...this.asks.values()].filter((a) => a.session === session);
      // A default you can still undo keeps its session: the undo reads the ask.
      if (asks.some((a) => a.closed?.outcome === 'defaulted')) continue;
      for (const ask of asks) {
        this.asks.delete(ask.id);
        this.gate.forget(ask.handle);
        this.requested.delete(ask.handle);
        this.showing.forget(ask.handle);
        without(this.threads, ask.thread, ask);
      }
      this.goneEnds.delete(session);
      for (const held of [...this.decisions.values()].filter((h) => h.scope === `session:${letters(session)}` && !h.overruled.size)) {
        this.decisions.delete(held.handle);
        without(this.byKey, held.key, held);
        if (held.subject) without(this.byNear, nearOf(held.kind, held.subject), held);
      }
      for (const stop of this.stops.get(session) ?? []) {
        this.stopIds.delete(stop.id);
        this.covered.delete(stop.id);
        this.pins.delete(stop.id);
      }
      for (const kept of [this.stops, this.stopTimes, this.typedAt, this.continued, this.ended, this.replaced, this.done]) kept.delete(session);
      this.attempts.delete(session);
      this.unread.delete(session);
      this.running.delete(session);
      this.midTurn.delete(session);
      this.sessions.delete(session);
      this.endOrder.delete(session);
      this.forgot = true;
    }
  }

  /** Reads what the log gained since the last read. */
  private async sync(): Promise<void> {
    // The log's head first: with nothing past the cursor nothing is read, and the cursor ends at the head, past the other kinds' events, which are scanned once.
    const head = Number(((await this.options.record.raw('SELECT max(log_pos) AS head FROM events')) as { head: number | null }[])[0]?.head ?? 0);
    // The planted wrong program leaves tool.before out of its kinds.
    const kinds = this.options.plant === 'asks-without-tool-before' ? APPLIED.filter((kind) => kind !== 'tool.before') : APPLIED;
    for (const scope = this.cursor === 0 && head > 0 ? { only: { through: head, of: await sessionsInSight(this.options.record, ENDED_KEPT) } } : {}; this.cursor < head;) {
      const page = await this.options.record.read({ after: this.cursor, limit: PAGE, kinds, most: true, ...scope });
      for (const event of page) await this.apply(event);
      this.cursor = page.length < PAGE ? Math.max(head, page.at(-1)?.log_pos ?? 0) : page[page.length - 1]!.log_pos;
    }
  }

  /** An ask's data as it was raised, from the record: one that left memory (#824). */
  private async askData(handle: string): Promise<Obj | undefined> {
    if (!this.forgot) return undefined;
    const [row] = (await this.options.record.raw('SELECT data FROM events WHERE id = ? AND kind = ?', [bare(handle), 'ask.created'])) as { data: string }[];
    const data: unknown = row ? JSON.parse(row.data) : undefined;
    return isObj(data) ? data : undefined;
  }
  /** A decision you saved, held once with what its ask says it covers: its kind, its subject and its change's size. */
  private hold(base: Pick<HeldDecision, 'handle' | 'key' | 'scope' | 'answer' | 'ask' | 'state' | 'pos'>, from: Obj | undefined): HeldDecision {
    const known = this.decisions.get(base.handle);
    if (known) return known;
    const subject = from && isObj(from.subject) ? from.subject : null;
    const held: HeldDecision = { ...base, kind: String(from?.kind ?? ''), subject, bound: boundFor(linesOf(subject)), overruled: new Set() };
    this.decisions.set(held.handle, held);
    this.byKey.set(held.key, [...(this.byKey.get(held.key) ?? []), held]);
    if (subject) {
      const near = nearOf(held.kind, subject);
      this.byNear.set(near, [...(this.byNear.get(near) ?? []), held]);
    }
    return held;
  }
  /** A decision as the record's table has it, held from there: one that left memory with its session (#824). */
  private async readBack(row: { id: string; key: string; scope: string; answer: string; ask_id: string; state: string }): Promise<HeldDecision> {
    const ask = `ask:${row.ask_id}`;
    return this.hold({ handle: `decision:${row.id}`, key: row.key, scope: String(JSON.parse(row.scope)), answer: String(JSON.parse(row.answer)), ask, state: STATES.has(row.state) ? row.state as RuleState : 'active', pos: 0 }, await this.askData(ask));
  }
  /** A decision by its handle: held, or read back from the record for one that left memory; undefined for none. */
  private async heldOf(handle: string): Promise<HeldDecision | undefined> {
    const known = this.decisions.get(handle);
    if (known || !this.forgot) return known;
    const [row] = (await this.options.record.raw('SELECT id, key, scope, answer, ask_id, state FROM decisions WHERE id = ?', [handle.replace(/^decision:/, '')])) as { id: string; key: string; scope: string; answer: string; ask_id: string; state: string }[];
    return row ? this.readBack(row) : undefined;
  }
  /**
   * A session starting: the decisions saved at its scope before that, which left memory with it, come back from the
   * record (#824). Later ones arrive through the log, so a replay holds each once.
   */
  private async rehydrate(session: string, before: number): Promise<void> {
    if (!this.forgot) return;
    const rows = (await this.options.record.raw('SELECT d.id, d.key, d.scope, d.answer, d.ask_id, d.state FROM decisions d JOIN events e ON e.id = d.id WHERE d.scope = ? AND e.log_pos < ?', [JSON.stringify(`session:${letters(session)}`), before])) as { id: string; key: string; scope: string; answer: string; ask_id: string; state: string }[];
    for (const row of rows) if (!this.decisions.has(`decision:${row.id}`)) await this.readBack(row);
  }

  private async apply(e: Event): Promise<void> {
    const d: Obj = isObj(e.data) ? e.data : {};
    const target = e.subject?.startsWith('ask:') ? this.asks.get(bare(e.subject)) : undefined;
    // A hook of a session whose process read as gone says it runs on.
    if (e.writer === 'hook' && e.session && e.kind !== 'session.end' && this.endOrder.get(e.session) === 'session.gone') { this.endOrder.delete(e.session); this.runsOn(e.session, this.threadOf(e.session)); }
    switch (e.kind) {
      case 'session.start':
        // A session started in another's place in the same process (the session tree's lineage) replaced its attempt.
        if (typeof d.parent === 'string') for (const session of [d.parent, ...this.stops.keys()]) if (session === d.parent || letters(session) === letters(d.parent)) this.replaced.set(session, e.ts);
        // A session started again is back: its earlier end no longer says you stopped it.
        if (e.session) {
          this.ended.delete(e.session);
          this.endOrder.delete(e.session);
          this.sessions.set(e.session, { thread: String(d.thread), worktree: String(d.worktree), project: e.project ?? null, agent: String(d.agent ?? e.agent ?? '') });
          this.runsOn(e.session, String(d.thread));
          await this.rehydrate(e.session, e.log_pos);
        }
        return;
      case 'agent.stop': {
        for (const a of this.open()) if (a.session === e.session && a.recheck) a.pending.dropped = true;
        if (e.session) this.running.delete(e.session);
        // The hook's record of a stop: its cause from the closed set and, from the adapter's facts, who owns the block
        // and its signature. A stop without a signature is its own block, by cause.
        if (!e.session || e.writer !== 'hook') return;
        // A child session's stop (a subagent's, agent.stop@5 naming the child) is no turn end of the session: it
        // neither starts the continue count again nor makes the session's own newest stop stale.
        if (typeof d.child === 'string') {
          if (this.options.plant === 'child-ask-unanswerable') for (const a of this.open()) if (a.session === e.session) a.pending.unanswerable ??= { because: 'session_ended', session: `session:${letters(e.session)}`, ended_at: e.ts };
          return;
        }
        const cause = String(d.cause);
        const stop: Stop = {
          id: e.id, session: e.session, ts: e.ts, pos: e.log_pos, cause, owner: typeof d.owner === 'string' ? d.owner : 'agent',
          signature: typeof d.signature === 'string' ? d.signature : cause, resets: typeof d.plan_resets === 'number' ? d.plan_resets : null,
          // A turn that ended normally is a Stop (outcome finished); one that ended on an API error is a StopFailure (failed).
          finished: d.outcome !== 'failed', who: { actor: e.actor, scope: e.scope },
        };
        const top = this.newest(e.session);
        const times = this.stopTimes.get(e.session) ?? this.stopTimes.set(e.session, { before: -Infinity, last: -Infinity, from: e.log_pos }).get(e.session)!;
        // Stamped after the newest, every stop so far was stamped before it; stamped before the newest, it is one of those.
        if (top && stop.ts > top.ts) times.before = times.last;
        else if (top && stop.ts < top.ts && stop.finished) times.before = Math.max(times.before, stop.ts);
        if (stop.finished) times.last = Math.max(times.last, stop.ts);
        // Only the session's newest is held from here; a stop stamped before it is never the newest, so nothing reads it.
        if (!top || newer(stop, top)) {
          this.stops.set(e.session, [...(this.stops.get(e.session) ?? []), stop]);
          this.stopIds.set(stop.id, stop);
          if (top) this.release(top);
        }
        this.signatures.set(blockKey(stop.signature), stop.signature);
        this.fresh.add(e.session);
        return;
      }
      case 'session.continued': {
        if (e.writer !== 'core' || !e.session) return;
        const stop = String(d.stop);
        const because = String(d.because);
        // The stamp of the stop it continued from, which `continuedSince` reads: a newer stop of its session applied
        // first has let that stop go, so it is read back from the record (#2653).
        const at = because === 'task_closed' ? undefined : this.stopIds.get(stop)?.ts ?? await this.stampOf(stop, e.log_pos);
        this.continued.set(e.session, [...(this.continued.get(e.session) ?? []), { stop, because, ts: e.ts, ...(at === undefined ? {} : { at }) }]);
        return;
      }
      case 'session.end':
      case 'session.gone':
        // A session you stopped (its SessionEnd, or the core's end for a Codex process that exited without one, #1023)
        // isn't resumed by a task closing: a continue would wake nobody.
        if (e.kind === 'session.end' && (e.writer === 'hook' || e.writer === 'core') && e.session) this.ended.set(e.session, e.ts);
        // Only a verified end counts toward forgetting: an unverified one ends nothing, as in the hub.
        if (e.session && !e.unverified) { this.endOrder.set(e.session, e.kind); this.askerGone(e); this.forgetEnded(); }
        return;
      case 'task.closed': {
        // A task closed by a verdict: the session whose prompt opened it (task_ref session:<id>#<message>), and the
        // sessions whose attempts were at it, have nothing left to resume into.
        const subject = typeof e.subject === 'string' ? e.subject : '';
        const own = /^session:([0-9A-Za-z]+)#/.exec(subject)?.[1];
        if (own) for (const session of this.stops.keys()) if (letters(session) === own) this.done.set(session, e.ts);
        if (subject.startsWith('task:')) for (const [session, tasks] of this.attempts) if (tasks.has(subject)) this.done.set(session, e.ts);
        return;
      }
      case 'ask.created': {
        const thread = this.threadOf(e.session);
        const fold = e.writer === 'core' && d.key === foldKey(thread);
        const theirs = isTheirs(d, e.actor);
        // A stop's task (#85): raised by the core under its block's key, one open per signature. A later session's
        // joins the open one, superseded by it, so one task unblocks every session the block stopped.
        const signature = e.writer === 'core' && d.kind === 'unblock' ? this.signatures.get(String(d.key)) : undefined;
        const joins = signature === undefined ? undefined : this.blockTasks.get(signature);
        // A request the core drafted names its block as its subject and is keyed on the block's subject.
        const block = e.writer === 'core' && e.subject?.startsWith('ask:') ? this.asks.get(bare(e.subject)) : undefined;
        const request = block?.theirs && !this.requested.has(block.handle) && d.key === requestKey(block) ? { to: String(block.data.owner), block: block.handle } : undefined;
        const inThread = this.openIn(thread);
        const open = inThread.filter((a) => !a.fold);
        // An agent's sign-in task (#1349), like a task of DeepBuild's own items (#1531), shows at once (showing.ts), so it never
        // folds into an exception, and isn't held for your message, which the agent stopped on it won't take a step to read.
        // Only the core files one, under an agent's sign-in signature, from a Send or a lapsed sign-in; an agent naming a probe files none.
        const signIn = (signature !== undefined && this.signInAgents.has(signature)) || (e.writer === 'core' && String(d.proves ?? '').startsWith('doctor '));
        const holder = fold || theirs || signIn ? undefined : inThread.find((a) => a.fold && a.who.actor === e.actor && a.who.scope === e.scope);
        const ask: Ask = {
          id: e.id, handle: `ask:${e.id}`, data: d, options: d.options as Option[], session: e.session ?? '', who: { actor: e.actor, scope: e.scope }, thread, pos: e.log_pos,
          fold, ...(holder ? { folded: holder.handle } : {}), theirs, ...(signIn ? { signIn: true as const } : {}), ...(request ? { request } : {}), words: [], receiptAlso: [], decided: new Set(), pending: {}, conflict: [], routes: [], handed: [],
          created: e.ts, wait: (d.deadline as number) - e.ts, due: d.deadline as number, since: e.ts, shown: false, unread: !signIn && e.session !== undefined && this.unread.has(e.session), hubs: e.writer === 'core' && d.kind === 'exception',
          ...(signature === undefined ? {} : { block: { signature, stops: this.coveringStops(d) } }),
        };
        if (request) this.requested.set(request.block, ask.handle);
        if (ask.block) {
          for (const id of ask.block.stops.values()) {
            this.covered.add(id);
            this.pin(id);
          }
          if (joins) ask.pending.superseded = joins.handle;
          else this.blockTasks.set(ask.block.signature, ask);
        }
        // A newer ask on the same subject in the same thread supersedes the older one, and keeps what it decided.
        for (const older of joins ? [] : open) {
          if (older.data.key !== d.key) continue;
          older.pending.superseded = ask.handle;
          for (const path of older.decided) ask.decided.add(path);
        }
        this.asks.set(e.id, ask);
        const asks = this.threads.get(thread);
        if (asks) asks.push(ask);
        else this.threads.set(thread, [ask]);
        return;
      }
      case 'ask.routed': {
        if (e.writer !== 'core' || !target) return;
        target.routes.push(String(d.to));
        target.next = typeof d.next === 'string' ? d.next : null;
        return;
      }
      case 'ask.handed': {
        if (e.writer !== 'core' || !target || target.closed) return;
        target.handed.push({ by: String(d.from), to: String(d.to), why: String(d.why), at: e.ts });
        target.routes.push(String(d.to));
        return;
      }
      case 'plan.proposed': {
        // The plan an ask shows is the newest the core proposed for it while it is open; your yes binds that one, and
        // a card showing an earlier one is refused at its hash (#1580). An agent's plan.proposed binds nothing.
        const ask = this.asks.get(bare(String(d.ask)));
        if (ask && !ask.closed && e.writer === 'core') {
          ask.plan = { hash: String(d.hash), steps: d.steps as unknown as PlanStep[] };
          if (Array.isArray(d.targets)) ask.targets = d.targets as unknown as CardTarget[];
          else delete ask.targets;
        }
        return;
      }
      case 'decision.created': {
        if (e.writer !== 'core') return;
        // What it covers comes from the ask it was saved from, read back when the ask left memory before its answer's decision landed.
        const kept = this.asks.get(bare(String(d.ask)));
        this.hold({ handle: `decision:${e.id}`, key: String(d.key), scope: String(d.scope), answer: String(d.answer), ask: String(d.ask), state: 'active', pos: e.log_pos }, kept ? kept.data : await this.askData(String(d.ask)));
        return;
      }
      // Revoked or overruled (#667) on the trusted path: it covers nothing from then on; overruled at one scope
      // (decision.overruled@2), nothing there.
      case 'decision.revoked':
      case 'decision.overruled': {
        const decision = e.writer === 'core' ? this.decisions.get(String(d.decision)) : undefined;
        if (decision && e.kind === 'decision.overruled' && typeof d.at === 'string') decision.overruled.add(d.at);
        else if (decision) decision.state = 'revoked';
        return;
      }
      // A standing rule judged by what later broke: revoked is final.
      case 'decision.judged': {
        const decision = e.writer === 'core' ? this.decisions.get(String(d.decision)) : undefined;
        if (decision && decision.state !== 'revoked' && STATES.has(String(d.state))) decision.state = d.state as RuleState;
        return;
      }
      case 'decision.applied':
      case 'ask.answered':
      case 'ask.defaulted':
      case 'ask.escalated':
      case 'ask.cancelled':
      case 'ask.superseded':
      case 'ask.moot':
      case 'ask.unanswerable': {
        const ask = e.kind === 'decision.applied' ? this.asks.get(bare(String(d.ask))) : target;
        // The first close to append decides, and no agent closes an ask.
        if (!ask || ask.closed || isAgent(e.writer)) return;
        if (e.kind === 'decision.applied') {
          const origin = this.asks.get(bare(this.decisions.get(String(d.decision))?.ask ?? ''));
          if (origin && origin !== ask) origin.receiptAlso.push(ask.handle);
        }
        ask.closed = {
          outcome: CLOSING[e.kind] ?? 'decided_for_you', at: e.ts, ...(typeof d.answer === 'string' ? { answer: d.answer } : {}),
          ...(e.kind === 'ask.unanswerable' && typeof d.ended_at === 'number' ? { ended: d.ended_at } : {}),
          ...(e.kind === 'decision.applied' ? { decision: String(d.decision), answer: this.decisions.get(String(d.decision))?.answer ?? '' } : {}),
        };
        if (e.kind === 'ask.answered') {
          ask.by = e.actor;
          const steps = Array.isArray(d.steps) ? d.steps.filter((n): n is number => typeof n === 'number') : null;
          ask.approval = { hash: (d.plan_hash as string | null) ?? null, token: (d.token as string | null | undefined) ?? null, decision: String(d.decision), steps };
        }
        if (ask.block) {
          if (this.blockTasks.get(ask.block.signature) === ask) this.blockTasks.delete(ask.block.signature);
          // A session's task folded into the shared one: the shared task covers its stop from then on.
          const into = e.kind === 'ask.superseded' ? this.asks.get(bare(String(d.by))) : undefined;
          if (into?.block) {
            for (const [session, id] of ask.block.stops) {
              const was = into.block.stops.get(session);
              into.block.stops.set(session, id);
              if (into.closed && into.closed.outcome !== 'defaulted') continue;
              this.pin(id);
              if (was !== undefined) this.unpin(was);
            }
          }
          // Closed for good, it reads its stops no more; one closed by its default opens again on an undo, so it keeps them.
          if (ask.closed.outcome !== 'defaulted') for (const id of ask.block.stops.values()) this.unpin(id);
          // Closed on its check, or by your "I did it" (its done option; until the done gate re-runs the check on that
          // answer, #323, the next turn is the check: a block that holds stops the session again): its sessions
          // resume. "Leave it blocked" and a default leave them stopped, as the option says.
          if (e.kind === 'ask.moot' || (e.kind === 'ask.answered' && d.answer === 'done')) this.resumes.add(ask);
        }
        // An ask the exception held but hadn't shown yet wasn't in what you closed: it gets its own card.
        if (ask.fold) for (const a of this.openIn(ask.thread)) if (a.folded === ask.handle && !a.shown) delete a.folded;
        // A block that's moot, its check passed or its attempt replaced, needs no request: that one's moot too.
        const request = e.kind === 'ask.moot' ? this.asks.get(bare(this.requested.get(ask.handle) ?? '')) : undefined;
        if (request && !request.closed) request.pending.moot ??= d;
        return;
      }
      case 'approval.held':
        // Your answered yes, its steps held before they start (#1101).
        if (target?.closed?.outcome === 'answered' && e.writer === 'core' && typeof d.until === 'number') target.held = { until: d.until, steps: Array.isArray(d.steps) ? d.steps.map(String) : [] };
        return;
      case 'approval.started':
        if (target && e.writer === 'core') delete target.held;
        return;
      case 'approval.withdrawn':
        // Withdrawn before its steps started: the ask is open again, unanswered, still shown, its deadline as it was.
        if (!target || target.closed?.outcome !== 'answered' || e.writer !== 'core') return;
        delete target.held;
        delete target.closed;
        delete target.approval;
        target.receiptAlso = [];
        if (target.block && !this.blockTasks.has(target.block.signature)) this.blockTasks.set(target.block.signature, target);
        return;
      case 'default.undone':
        // Open again, still shown, with the new deadline the undo gave it; it no longer waits in an exception.
        if (!target || target.closed?.outcome !== 'defaulted' || e.writer !== 'core' || typeof d.deadline !== 'number') return;
        delete target.closed;
        delete target.folded;
        target.data = { ...target.data, deadline: d.deadline };
        target.due = d.deadline;
        if (target.block && !this.blockTasks.has(target.block.signature)) this.blockTasks.set(target.block.signature, target);
        return;
      case 'deadline.moved':
        // Later by the time the hub couldn't show it, or to its minimum notice once it showed (#908).
        if (!target || target.closed || e.writer !== 'core' || typeof d.deadline !== 'number') return;
        target.data = { ...target.data, deadline: d.deadline };
        if (d.because !== 'away') target.due = d.deadline;
        return;
      case 'doc.patched': {
        // A document's next revision: a taste call pinned to it judges the pictures this one lists (#3234).
        const kept = typeof d.doc === 'string' ? this.revisions.get(d.doc) : undefined;
        if (typeof d.doc === 'string' && Number.isInteger(d.rev) && typeof d.hash === 'string' && (!kept || (d.rev as number) >= kept.rev)) this.revisions.set(d.doc, { rev: d.rev as number, hash: d.hash });
        return;
      }
      case 'ask.batched':
        this.showing.apply(e, d);
        return;
      case 'ask.later':
        // The core records your Later once later() has checked it against every deadline it could hide.
        if (target && !target.closed && e.writer === 'core' && target.who.actor === e.actor && target.who.scope === e.scope && typeof d.until === 'number' && d.until < this.dueBy(target)) target.later = d.until;
        return;
      case 'tool.before':
        if (e.session) this.running.add(e.session);
        // A deep_ask is what a turn that hadn't read your mid-turn message raises: it is no step that reads it.
        if (d.kind === 'mcp' && d.server === 'deep' && e.session && this.midTurn.has(e.session)) return;
        // The agent's next step reads what you typed: asks held for it wait like any other now, if they still stand.
        if (!e.session || !this.unread.delete(e.session)) return;
        this.midTurn.delete(e.session);
        for (const a of this.open()) if (a.session === e.session && a.unread) [a.unread, a.since, a.recheck] = [false, e.ts, true];
        return;
      case 'user.ask': {
        if (d.from === 'person' && e.session) {
          this.unread.add(e.session);
          if (this.running.has(e.session)) this.midTurn.add(e.session);
          this.typedAt.set(e.session, Math.max(this.typedAt.get(e.session) ?? -Infinity, e.ts));
        }
        if (d.from !== 'person' || typeof d.text !== 'string') return;
        const thread = this.threadOf(e.session);
        const open = this.openIn(thread);
        // Typed text never answers an authority ask: it shows beside it, for one tap on the card.
        for (const a of open) if (a.data.kind === 'authority' || a.hubs) a.words.push(d.text);
        // It answers only a question in sight: not one queued for a batch, put off with Later, or in a hidden exception.
        const question = open.filter((a) => TYPED_KINDS.has(a.data.kind as string) && !a.fold && !a.hubs && this.inSight(a)).at(-1);
        if (question && d.text && question.pending.typed === undefined) question.pending.typed = d.text;
        return;
      }
      case 'verdict.made': {
        const requirements = Array.isArray(d.requirements) ? d.requirements : [];
        if (!requirements.length) return;
        const checks = (outcome: string) => new Set(requirements.filter((r) => isObj(r) && r.outcome === outcome).map((r) => (r as Obj).check));
        const passed = d.outcome === 'PASS' ? checks('PASS') : new Set<JsonValue | undefined>();
        const failed = checks('FAIL');
        const reasons = Array.isArray(d.reasons) ? d.reasons.filter((r): r is string => typeof r === 'string') : [];
        for (const a of this.open()) {
          if (a.data.kind !== 'unblock') continue;
          if (passed.has(a.data.proves!)) a.pending.moot ??= { because: 'check_passed', verdict: String(d.verdict) };
          // Its check ran and still fails: the task stays open, its card saying what's missing (#85).
          else if (failed.has(a.data.proves!)) a.missing = { check: String(a.data.proves), reasons, link: chatThread(a.data)?.link ?? null };
        }
        return;
      }
      case 'claim.made': {
        // A newer attempt at a task from another thread replaces each older one: their asks are moot.
        if (!e.session || typeof d.task_ref !== 'string' || typeof d.attempt !== 'number') return;
        const thread = this.threadOf(e.session);
        for (const [session, tasks] of this.attempts) {
          const older = tasks.get(d.task_ref);
          if (older === undefined || older >= d.attempt || this.threadOf(session) === thread) continue;
          const by = { because: 'attempt_replaced', session: `session:${e.session}` };
          for (const a of this.openIn(this.threadOf(session))) a.pending.moot ??= by;
          this.replaced.set(session, e.ts);
        }
        const tasks = this.attempts.get(e.session) ?? this.attempts.set(e.session, new Map()).get(e.session)!;
        tasks.set(d.task_ref, Math.max(tasks.get(d.task_ref) ?? 0, d.attempt));
        return;
      }
      case 'tool.after': {
        // What a session edits while a provisional choice goes on is what that choice decided.
        if ((d.kind !== 'edit' && d.kind !== 'write') || !Array.isArray(d.paths)) return;
        const worktree = e.session ? this.sessions.get(e.session)?.worktree : undefined;
        const thread = this.threadOf(e.session ?? undefined);
        const paths = d.paths.filter((p): p is string => typeof p === 'string').map((p) => (worktree && p.startsWith(`${worktree}/`) ? p.slice(worktree.length + 1) : p));
        for (const a of this.openIn(thread)) if (a.data.kind === 'choice' && a.data.provisional === true) for (const p of paths) a.decided.add(p);
        return;
      }
    }
  }

  /** Appends what the state calls for until it calls for nothing more. */
  private async settle(): Promise<void> {
    // The asks that had shown before this call: only they can take a default in it, whatever the clock reads.
    // One under Later, or held by an exception under Later, wasn't in sight.
    const seen = new Set(this.open().filter((a) => this.inSight(a)).map((a) => a.handle));
    // The core's first call: the hub was down from the last time it appended until now.
    if (!this.opened) {
      this.opened = true;
      // When the hub last ran before this core opened (#908): the newest event the core appended among those read so far, of any kind, a stop's hub.stopped included but not the one a start appends for a crash, which carries the start's time.
      const [last] = (await this.options.record.raw(`SELECT max(ts) AS ts FROM events WHERE log_pos <= ${this.cursor} AND writer = 'core' AND NOT (kind = 'hub.stopped' AND json_extract(data, '$.reason') IS 'crashed')`)) as { ts: number | null }[];
      if (last && last.ts !== null) await this.deadlines.moveAway(last.ts, this.options.now());
      for (const ask of this.open()) if (!ask.shown && this.covering(ask).length) ask.consulting = ask.reopened = true;
    }
    // Held steps whose hold is over start; one held before the hub started again is withdrawn (#1101).
    await this.endHolds();
    // Each open chat-app task's thread, read once a call through the connector.
    await readThreads(this.open(), this.options.threads);
    this.readNetwork();
    this.readSignIn();
    for (let acted = true; acted;) {
      // A block someone else owns gets its request drafted first, so the request shows when the block is raised.
      acted = false;
      for (const block of this.open()) {
        if (!block.theirs || this.requested.has(block.handle)) continue;
        await this.draftRequest(block);
        acted = true;
      }
      // What the sessions' stops call for: a task, its sessions' resumes, an automatic continue (#85).
      if (await this.stopsSettled(this.options.now())) acted = true;
      // What shows comes first, so no ask takes its default before it has shown.
      if (await this.show()) acted = true;
      if (await this.deadlines.giveNotice()) acted = true;
      const now = this.options.now();
      for (const ask of this.open()) {
        const as = { ...CORE, ...ask.who, ...(ask.session ? { session: ask.session } : {}) };
        const base = { v: 1, id: ulid(now), subject: ask.handle, ts: now };
        if (ask.pending.superseded) {
          await this.options.record.append(as, { ...base, kind: 'ask.superseded', data: { by: ask.pending.superseded } });
        } else if (ask.pending.moot) {
          await this.options.record.append(as, { ...base, v: ask.pending.moot.because === 'item_cleared' ? 3 : MOOT_V2.has(String(ask.pending.moot.because)) ? 2 : 1, kind: 'ask.moot', data: ask.pending.moot });
        } else if (ask.pending.unanswerable) {
          await this.options.record.append(as, { ...base, kind: 'ask.unanswerable', data: ask.pending.unanswerable });
        } else if (ask.pending.dropped) {
          // The agent read your message and ended its turn without raising this again: it no longer stands (#84).
          await this.options.record.append(as, { ...base, kind: 'ask.cancelled', data: { answer: ask.data.default as string, plan_hash: null, decision: 'none' } });
        } else if (ask.pending.typed !== undefined) {
          // Typed in the session: the answer to that question only, unverified, never a decision.
          await this.options.record.append(as, {
            ...base, v: 4, kind: 'ask.answered',
            data: { answer: ask.pending.typed, plan_hash: null, decision: 'none', via: 'session', verified: false, on: this.pinNow(ask)!, token: null, words: ask.pending.typed, image: null },
          });
        } else if (ask.fold && !this.openIn(ask.thread).some((a) => a.folded === ask.handle)) {
          // An exception that holds no open ask has nothing left to ask, as when the ask it was raised for never landed.
          await this.options.record.append(as, { ...base, kind: 'ask.cancelled', data: { answer: ask.data.default as string, plan_hash: null, decision: 'none' } });
        } else if (await this.reoffer(ask, as, now)) {
          // Offered again on the new commit: the new ask supersedes this one.
        } else if (secondRouteDue(ask, now)) {
          await this.options.record.append(as, { ...base, v: 2, kind: 'ask.routed', data: { to: ask.next!, first: ask.routes[0]!, next: null, because: 'half_deadline' } });
        } else if (now >= (ask.data.deadline as number) && (seen.has(ask.handle) || ask.theirs) && (this.notificationsOff === undefined || seenCard(ask))) {
          // Shown before this call: an ask the hub first shows now, after downtime past its deadline, stays in
          // Needs you until a later call, so it can be seen before its default. A block someone else owns never
          // shows to you: at its deadline it stays BLOCKED, by the default its raiser named.
          // Past its deadline the default applies; nothing defaults to allow, and an authority ask defaults to no.
          // Either takes the option that says no, which raise() made sure of; the decision is that option's own.
          const option = ask.options.find((o) => o.id === ask.data.default);
          const answer = ask.data.kind === 'authority' || option?.decision === 'allow' ? ask.options.find((o) => o.decision === 'deny') : option;
          const decision: Decision = answer?.decision ?? 'none';
          await this.options.record.append(as, { ...base, kind: 'ask.defaulted', data: { answer: answer?.id ?? 'no', plan_hash: null, decision } });
          await this.sync();
          this.hand(ask, answer?.id ?? null, null, false, decision);
        } else continue;
        acted = true;
      }
      // Once its exception closes, by your answer or its default, a folded ask waits for its own default: the
      // exception isn't raised again for asks it already showed you.
      await this.sync();
    }
  }

  // ---- Stops (#85): a block's task, its sessions' resumes, and the one automatic continue.

  /** A session's newest stop, by deep-hook's stamp (then by log order), or none. */
  private newest(session: string): Stop | undefined {
    let top: Stop | undefined;
    for (const stop of this.stops.get(session) ?? []) if (!top || newer(stop, top)) top = stop;
    return top;
  }
  /** A task open, or closed by a default that can be undone, covers the stop: it stays while one does. */
  private pin(id: string): void {
    this.pins.set(id, (this.pins.get(id) ?? 0) + 1);
  }
  private unpin(id: string): void {
    const left = (this.pins.get(id) ?? 0) - 1;
    if (left > 0) {
      this.pins.set(id, left);
      return;
    }
    this.pins.delete(id);
    const stop = this.stopIds.get(id);
    if (stop) this.release(stop);
  }
  /** Lets a stop go once no rule reads it: no longer its session's newest, and no task open or undoable covers it. */
  private release(stop: Stop): void {
    if (this.pins.has(stop.id) || this.newest(stop.session) === stop) return;
    this.stops.set(stop.session, (this.stops.get(stop.session) ?? []).filter((s) => s !== stop));
    this.stopIds.delete(stop.id);
    // Whether a task covered it is read of a session's newest only, which this stop can never be again.
    this.covered.delete(stop.id);
  }
  /**
   * The stamp of a stop a continue names, read back from the record: memory let it go when a newer stop of its session
   * was applied before the continue (#2653). Only a stop memory would otherwise still hold counts: the hook's own, not a
   * child's, applied before the continue and since its session last left memory.
   */
  private async stampOf(id: string, before: number): Promise<number | undefined> {
    const [row] = (await this.options.record.raw(`SELECT ts, session_id AS session, log_pos AS pos FROM events WHERE id = ? AND kind = 'agent.stop' AND writer = 'hook' AND log_pos < ? AND json_type(data, '$.child') IS NOT 'text'`, [id, before])) as { ts: number; session: string | null; pos: number }[];
    const from = row?.session ? this.stopTimes.get(row.session)?.from : undefined;
    return from !== undefined && Number(row!.pos) >= from ? Number(row!.ts) : undefined;
  }
  /** The stop a task covers in each session it unblocks: that session's newest when the task was raised. */
  private coveringStops(data: Obj): Map<string, string> {
    const stops = new Map<string, string>();
    for (const handle of Array.isArray(data.unblocks) ? data.unblocks : []) {
      const session = typeof handle === 'string' && handle.startsWith('session:') ? handle.slice('session:'.length) : undefined;
      const stop = session === undefined ? undefined : this.newest(session) ?? this.newest([...this.stops.keys()].find((s) => letters(s) === session) ?? '');
      if (stop) stops.set(stop.session, stop.id);
    }
    return stops;
  }
  private wasContinued(stop: Stop): boolean {
    return (this.continued.get(stop.session) ?? []).some((c) => c.stop === stop.id);
  }
  /** Whether a prompt you typed reached the session after the stop: the session is yours again, not the core's to continue or task. */
  private typedAfter(stop: Stop): boolean {
    return (this.typedAt.get(stop.session) ?? -Infinity) > stop.ts;
  }
  /**
   * Whether the session already had its one automatic continue since its last turn that ended normally: a continue
   * from an earlier stop stamped after the session's newest finished stop before this one (a Stop, not a StopFailure),
   * after your last prompt, or after the last resume of a task that closed, whichever is latest; each starts the
   * count again. Counted per session, never per stop: a second transient stop right after a continue gets none. Read
   * of the session's newest stop, whose earlier finished stops' latest stamp the session keeps once they've gone.
   */
  private continuedSince(stop: Stop): boolean {
    const resumed = (this.continued.get(stop.session) ?? []).filter((c) => c.because === 'task_closed').map((c) => c.ts);
    const since = Math.max(this.typedAt.get(stop.session) ?? -Infinity, ...resumed, this.stopTimes.get(stop.session)?.before ?? -Infinity);
    return (this.continued.get(stop.session) ?? []).some((c) => {
      const earlier = c.because !== 'task_closed' ? c.at ?? this.stopIds.get(c.stop)?.ts : undefined;
      return earlier !== undefined && earlier > since && earlier < stop.ts;
    });
  }

  /**
   * What the sessions' stops call for: for a block only you can clear or a spent plan window, one task shared by every
   * session the same block stopped, and its sessions' resumes once it closed on its check; for a transient the service
   * owns or a context overflow, one automatic continue per turn you started, while the stop is the session's newest,
   * under 10 minutes old by its stamp when the core first sees it, with nothing typed since. A stop is read once; a
   * refusal, a block someone else owns, and any other cause get nothing: the session stays stopped with its cause on its row.
   */
  private async stopsSettled(now: number): Promise<boolean> {
    let acted = false;
    for (const [session, id] of [...this.offline]) { const stop = this.newest(session); if (stop?.id === id && !this.typedAfter(stop) && this.reached < stop.ts) continue; this.offline.delete(session); if (stop?.id === id && !this.typedAfter(stop)) { await this.continueFrom(stop, 'transient', null, now); acted = true; } }
    for (const session of [...this.fresh]) {
      this.fresh.delete(session);
      const stop = this.newest(session);
      if (!stop || this.wasContinued(stop) || this.typedAfter(stop)) continue;
      if (stop.cause === 'timed_out' && stop.owner === 'you') { if (this.options.plant === 'offline-spends-attempts') { await this.continueFrom(stop, 'transient', null, now); acted = true; } else this.offline.set(session, stop.id); continue; }
      if (stop.owner === 'you' || stop.cause === 'plan_window_spent') {
        if (this.covered.has(stop.id)) continue;
        if (await this.raiseBlock(stop, now)) { acted = true; if (this.options.plant === 'continues-before-reset' && stop.cause === 'plan_window_spent') await this.continueFrom(stop, 'transient', null, now); }
        else this.fresh.add(session); // BLOCKED on the settings: kept for the next tick the hub owes (a stop or verdict landing, an open ask).
      } else if ((TRANSIENT.has(stop.cause) || stop.cause === 'context_overflow') && (this.options.errorTurnHook ?? shippedErrorTurnHook)(this.sessions.get(session)?.agent ?? '')
        && now - stop.ts < CONTINUE_WINDOW && !this.continuedSince(stop)) {
        await this.continueFrom(stop, stop.cause === 'context_overflow' ? 'context_overflow' : 'transient', null, now);
        acted = true;
      }
    }
    // A spent window's task closes at its reset: the time is its check, and no check runs.
    for (const task of this.blockTasks.values()) {
      const resets = Math.max(...[...task.block!.stops.values()].map((id) => this.stopIds.get(id)?.resets ?? -Infinity));
      if (Number.isFinite(resets) && !task.pending.moot && (now >= resets || windowHasRoomSince(this.options.windows?.read(task.block!.signature), task.created, now))) task.pending.moot = { because: 'window_reset', at: Math.min(resets, now) };
    }
    // A task closed on its check: each session it unblocks resumes from the stop it covered, while that stop is still
    // the session's newest and nothing was typed since; a newer stop decides for itself. A session you stopped, one
    // whose attempt was replaced, and one whose task closed are skipped, and the record says why.
    for (const task of [...this.resumes]) {
      this.resumes.delete(task);
      for (const [session, id] of task.block!.stops) {
        const stop = this.newest(session);
        const why = !stop || stop.id !== id ? 'a newer stop of it decides for itself' : this.wasContinued(stop) ? 'it already continued from that stop' : this.typedAfter(stop) ? 'a message you typed reached it since'
          : (this.ended.get(session) ?? -Infinity) > stop.ts ? 'you stopped it after the stop' : (this.replaced.get(session) ?? -Infinity) > stop.ts ? 'a newer attempt replaced its attempt after the stop' : (this.done.get(session) ?? -Infinity) > stop.ts ? 'its task closed after the stop' : undefined;
        if (why) {
          if (stop) await this.skipped(stop, task.handle, why, now);
          continue;
        }
        await this.continueFrom(stop!, 'task_closed', task.handle, now);
        acted = true;
      }
    }
    return acted;
  }

  /**
   * The task for a stop's block, from ask.sources@2's stop.block row: keyed on the block's signature, pinned to it,
   * owned by the person it stopped, unblocking the session, proved by the block's check. With a task of the same block
   * open, the session's joins it (superseded by it as soon as it's recorded). The deadline comes from your settings, as
   * for any unblock; with none declared the task is BLOCKED (false, the stop kept for the next tick the hub owes) and
   * the session stays stopped with its cause on its row. A spent window's stop always carries its reset (agent.stop@4
   * requires plan_resets on that cause), so its task always has the time that closes it.
   */
  private async raiseBlock(stop: Stop, now: number): Promise<boolean> {
    const template = askSources().find((r) => r.source === BLOCK_SOURCE)!.fixture.ask as Obj;
    const { deadline: _deadline, ...rest } = template;
    // A lapsed sign-in is the agent's one sign-in task, proved by its probe (#1349).
    const agent = SIGN_IN.has(stop.cause) ? this.sessions.get(stop.session)?.agent || undefined : undefined;
    const unfilled: Obj = {
      ...rest, ...blockText(stop, agent), owner: stop.who.actor, key: blockKey(stop.signature), pinned_to: { kind: 'evidence', ref: sha256Hex(new TextEncoder().encode(stop.signature)) },
      unblocks: [`session:${letters(stop.session)}`], proves: agent ? signInProbe(agent) : `${stop.cause}@${stop.signature}`,
    };
    let data: Obj;
    try {
      data = this.fill(stop.session, unfilled, now) as Obj;
    } catch (error) {
      if (error instanceof AskRefused) return false;
      throw error;
    }
    const id = ulid(now);
    const checked = validate('ask.created@6', { v: 6, id, kind: 'ask.created', writer: 'core', actor: stop.who.actor, scope: stop.who.scope, ts: now, data });
    if (!checked.ok) throw new AskRefused(`ask.created@6 refuses the block's task at ${checked.issues[0]!.path}: ${checked.issues[0]!.remediation}`, { field: checked.issues[0]!.path, source: BLOCK_SOURCE });
    await this.options.record.append({ ...CORE, ...stop.who, session: stop.session }, { v: 6, id, kind: 'ask.created', ts: now, data });
    await this.sync();
    return true;
  }

  /** Why a shared task's resume skipped a session (#85), kept as the session's reading so its row says so. */
  private async skipped(stop: Stop, task: string, why: string, now: number): Promise<void> {
    await this.options.record.append({ ...CORE, ...stop.who, session: stop.session }, {
      v: 2, id: ulid(now), kind: 'session.reading', subject: `session:${letters(stop.session)}`, ts: now, data: { reading: `DeepBuild didn't resume this session when ${task} closed: ${why}.`, code: 'other' },
    });
  }
  /** The continue the core starts in a stopped session: recorded first; the hub reads it and takes the route (#25). */
  private async continueFrom(stop: Stop, because: 'transient' | 'context_overflow' | 'task_closed', task: string | null, now: number): Promise<void> {
    await this.options.record.append({ ...CORE, ...stop.who, session: stop.session }, {
      v: 1, id: ulid(now), kind: 'session.continued', subject: `session:${letters(stop.session)}`, ts: now, data: { stop: stop.id, because, task },
    });
    await this.sync();
  }

  /** Each open network task's check: a failed try is what's missing; the first that succeeds closes the task. */
  private readNetwork(): void {
    const tasks = [...this.blockTasks.values()].filter((t) => [...t.block!.stops.values()].some((id) => this.stopIds.get(id)?.cause === 'timed_out'));
    const tried = tasks.length || this.offline.size ? this.options.network?.read() : null;
    if (!tried) return;
    if (tried.reached) this.reached = Math.max(this.reached, tried.at);
    for (const task of tasks) {
      // A try from before the task says nothing of the block that raised it.
      if (tried.at < task.created) continue;
      if (tried.reached) task.pending.moot ??= { because: 'network_reached', host: tried.host };
      else task.missing = { check: String(task.data.proves), reasons: [`${tried.host} can't be reached yet`], link: null };
    }
  }

  /**
   * Each open sign-in task's check (#1349): its agent's probe. The first reading of signed in taken after the task was
   * raised closes it, naming the account the agent then records; any other is what's missing. Nothing else closes it.
   */
  private readSignIn(): void {
    const probe = this.options.signIn;
    if (!probe) return;
    for (const task of this.blockTasks.values()) {
      const agent = this.signInAgent(task);
      if (agent === undefined || task.pending.moot) continue;
      const read = probe.read(agent);
      if (read) this.probed.set(agent, read);
      // A reading from before the task says nothing of the sign-in that raised it.
      if (!read || read.at < task.created) continue;
      if (read.signedIn === true) task.pending.moot = { because: 'signed_in', agent, account: read.account };
      else task.missing = { check: String(task.data.proves), reasons: [this.probeSays(agent, task.created)], link: null };
    }
  }
  /** The agent whose sign-in a block task waits on: by its agent's sign-in signature, or a stop it covers whose cause is a sign-in. */
  private signInAgent(ask: Ask): string | undefined {
    if (!ask.block) return undefined;
    const known = this.signInAgents.get(ask.block.signature);
    if (known !== undefined) return known;
    for (const [session, id] of ask.block.stops) if (SIGN_IN.has(this.stopIds.get(id)?.cause ?? '')) return this.sessions.get(session)?.agent || undefined;
    return undefined;
  }
  /** What the agent's probe read last, since `since`, in words. */
  private probeSays(agent: string, since: number): string {
    const read = this.probed.get(agent);
    if (!read || read.at < since) return `${signInProbe(agent)} hasn't read signed in yet`;
    return read.signedIn === null ? `${signInProbe(agent)} couldn't run` : read.signedIn ? `${signInProbe(agent)} reads signed in` : `${signInProbe(agent)} reads not signed in`;
  }

  /** A provisional choice is offered again, pinned to the new commit, once a change touches what it decided. */
  private async reoffer(ask: Ask, as: Connection, now: number): Promise<boolean> {
    if (ask.data.kind !== 'choice' || ask.data.provisional !== true || !ask.decided.size) return false;
    const changed = await changedSince(ask.data.pinned_to as Obj, this.sessions.get(ask.session)?.worktree);
    if (!changed?.files.some((file) => ask.decided.has(file))) return false;
    const data: Obj = { ...ask.data, pinned_to: { kind: 'commit', ref: changed.to } };
    await this.options.record.append(as, { v: 'may_answer' in data ? 6 : 1, id: ulid(now), kind: 'ask.created', ts: now, data }); // as it was raised: @6 with its declaration, or as before it
    return true;
  }

  /**
   * The request for the owner of a block that isn't yours, drafted into your inbox as an authority ask, since sending
   * it leaves the machine. It's pinned to what its block shows, so its card re-checks that source each time it's
   * made and says when the item has moved. It ends when its block would.
   */
  private async draftRequest(block: Ask): Promise<void> {
    const template = askSources().find((r) => r.source === REQUEST_SOURCE)!.fixture.ask as Obj;
    const now = this.options.now();
    const question = `Send ${String(block.data.owner)} this request? ${String(block.data.question)}`.slice(0, 8192);
    const data: Obj = { ...template, question, deadline: block.data.deadline!, owner: block.who.actor, key: requestKey(block), pinned_to: block.data.pinned_to! };
    const who = { ...CORE, ...block.who, ...(block.session ? { session: block.session } : {}) };
    const id = ulid(now);
    await this.options.record.append(who, { v: 6, id, kind: 'ask.created', subject: block.handle, ts: now, data });
    // Sending it leaves the machine, so it shows its plan: the one message, which can't be unsent (#69).
    const steps = [{ does: `Send ${String(block.data.owner)} the request: ${String(block.data.question)}`.slice(0, 8192), changes: [`a message to ${String(block.data.owner)}`], undo: CANT_UNDO, public: true, cost: 0 }];
    const diff = sha256Hex(canonicalize({ request: block.handle }));
    await this.options.record.append(who, { v: 1, id: ulid(now), kind: 'plan.proposed', ts: now, data: { ask: `ask:${id}`, steps, diff, hash: sha256Hex(canonicalize({ steps, diff })) } });
    await this.sync();
  }

  /** The exception "this session keeps asking", for a thread, pinned to the asks it holds. */
  private async raiseFold(thread: string, session: string | undefined, who: Ask['who'], holds: string[], deadline: number): Promise<void> {
    const template = askSources().find((r) => r.source === FOLD_SOURCE)!.fixture.ask as Obj;
    const now = this.options.now();
    const data: Obj = { ...template, deadline, key: foldKey(thread), pinned_to: { kind: 'evidence', ref: sha256Hex(canonicalize(holds)) } };
    await this.options.record.append({ ...CORE, ...who, ...(session ? { session } : {}) }, { v: 6, id: ulid(now), kind: 'ask.created', ts: now, data });
    await this.sync();
  }
}

/** A standing rule's states, and what each verdict moves it to. */
const STATES = new Set<string>(['active', 'frozen', 'revoked']);
const VERDICT_STATE: Readonly<Record<Judgment['verdict'], RuleState>> = { widen: 'active', undecided: 'frozen', FAIL: 'revoked' };
/** Who judges a standing rule: resolver-decisions, or the core on its timer. */
const JUDGES = new Set(['ext:resolver-decisions', 'core']);

export async function openAsks(options: AsksOptions): Promise<Asks> {
  const core = new AsksCore(options);
  await core.tick();
  // Plain functions, so a caller can wrap one method and keep the rest.
  return {
    raise: core.raise.bind(core), answer: core.answer.bind(core), tick: core.tick.bind(core), away: core.away.bind(core), notifications: core.notifications.bind(core), batchDue: core.batchDue.bind(core), routeDue: core.routeDue.bind(core), card: core.card.bind(core), handTo: core.handTo.bind(core), handOn: core.handOn.bind(core),
    needsYou: core.needsYou.bind(core), holds: core.holds.bind(core), authorized: core.authorized.bind(core),
    beforeStep: core.beforeStep.bind(core), batch: core.batch.bind(core), approveBatch: core.approveBatch.bind(core),
    later: core.later.bind(core), laterBefore: core.laterBefore.bind(core), undo: core.undo.bind(core), holding: core.holding.bind(core), stepHeld: core.stepHeld.bind(core), heldUntil: core.heldUntil.bind(core), inbox: core.inbox.bind(core), stillFails: core.stillFails.bind(core), signIn: core.signIn.bind(core),
    registerResolver: core.registerResolver.bind(core), saveDecision: core.saveDecision.bind(core), revokeDecision: core.revokeDecision.bind(core), refusals: core.refusals.bind(core),
    overrule: core.overrule.bind(core), widen: core.widen.bind(core), judged: core.judged.bind(core),
  };
}
