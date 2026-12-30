import type { HubEvents, HubRuntime, HookSchedule } from './hub-capabilities.js';
import { HumanAnswers } from './human-answers.js';
import { TrustedActions } from './trusted-actions.js';
import { EvidenceAccess } from './evidence-access.js';
import { HubReadings } from './hub-readings.js';
import { WorkspaceActions } from './workspace-actions.js';
import type { HumanControlPort } from './human-control-port.js';
import type { AnswerDeliveryPort, StopJudgingPort, SessionMemoryPort, TranscriptsPort, SessionStatePort } from './hub-ports.js';

import { realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { NumbersReads } from './numbers-port.js';
import { homedir } from 'node:os';

import { signInAgentOf, type Asks } from '@deepbuild/asks';

import { type Evidence, type EvidenceStore, type PutResult } from '@deepbuild/evidence';
import { openExtensionHost, type ExtensionHost, type ProjectTrust, type ViewShown } from '@deepbuild/extension-host';
import type { Supervisor } from '@deepbuild/supervisor';
import { lookup } from '@deepbuild/reading/lookup';
import { type RecordStore, ulid } from '@deepbuild/record';
import type { JsonValue } from '@deepbuild/contracts';
import { orderOf } from './rows.js';

import { type Checkouts } from '@deepbuild/gate';

import { Acceptance } from './acceptance.js';
import type { Landing } from './landing.js';
import type { Work } from './work.js';
import { type JobSpec, type Runner, type WindowReport } from '@deepbuild/runner';

import { EntriesWatch } from './entries-watch.js';

import { Confirmer } from './confirm.js';

import { rejectedDirections, syncRejected } from './memory.js';
import { AskTasks } from './ask-tasks.js';

import { Staging } from './staging.js';

import { creditOf, reachOf as ruleReach, reachSince } from './rules.js';

import { type Root } from './paths.js';
import { OWNER, People, personOf } from './people.js';

import type { WikiBuild, KnowledgeProvider } from './knowledge-port.js';
import { Teardowns } from './teardowns.js';
import { Agents } from './agents.js';
import { Box } from './box.js';

import { Channels, type ChannelAsk } from './channels.js';
import type { WorkspaceService, WorkspacesProvider } from './workspaces-port.js';
import { Devices } from './trusted.js';

import { OpenItems } from './open-items.js';

import { Runs } from './runs.js';
import type { CheckKinds } from './checks-port.js';

import { Stacks } from './stacks.js';
import { Starts } from './starts.js';
import { Drain, drainFor, drainHealth, drainWords } from './drain.js';
import { ancestorsOf, argsOf } from './children.js';

import { HeavyQueue } from './heavy.js';

import { LogReads } from './log-reads.js';
import { Hosts } from './hosts.js';
import { Jobs } from './jobs.js';
import { Libraries } from './libraries.js';

import { type Durable } from './vfs.js';
import { refuse, Refused, refusal, type CoreOptions } from './wire.js';
import type { ReceiverState } from './core-providers.js';
import { reported } from './setup-steps.js';
import { openSignIn, probeOnPath } from './sign-in.js';
import type { CallContext } from './session-types.js';
import { HubCanvas } from './hub-canvas.js';
import { decodeFrames } from './canvas.js';
import { Writes } from './receipts.js';

import { ghToken, type Obj, isObj, counting } from "./hub-shared.js";
import type { Delivery } from '@deepbuild/asks';
import type { IntakeService } from './intake-port.js';
import { compactWhenIdle } from './compaction.js';
import { DoctorTasks } from './doctor-tasks.js';
import { endRunning } from './run-program.js';
import type { Item } from './doctor.js';
import type { ForgeReads } from './forge-port.js';
import { ExtensionStages } from './extension-stage.js';
import { Pushes } from './pushes.js';
import { LivePlay } from './live-play.js';

interface HubControlOptions {
  settings: CoreOptions & { forge: string };
  services: {
    readonly wikiWritten: KnowledgeProvider['writtenOf'];
    readonly log: LogReads;
    readonly people: People;
    readonly numbers: NumbersReads;
    readonly telemetryDoctor: (env: NodeJS.ProcessEnv) => Promise<Item[]>;
    readonly forge: (api: string, token: string | undefined) => ForgeReads;
    readonly staging: Staging;
    readonly agents: Agents;
    readonly box: Box;
    readonly extensions: ExtensionHost | undefined;
    readonly supervisor: Supervisor;
    readonly trust: ProjectTrust;
    readonly runs: Runs;
    readonly hosts: Hosts;
    readonly sessionStarts: Starts;
    readonly heavy: HeavyQueue;
    readonly wikiBuild: WikiBuild;
    readonly raw: RecordStore['raw'];
    readonly root: Root;
    readonly record: RecordStore;
    readonly now: () => number;
    readonly acceptance: Acceptance;
    readonly landing: Landing;
    readonly work: Work;
    readonly runner: Runner;
    readonly checkKinds: () => Promise<CheckKinds>;
    readonly canvasSide: HubCanvas;
    readonly spaces: WorkspaceService;
    readonly asks: Asks;
    readonly tasks: AskTasks;
    readonly entries: EntriesWatch;
    readonly store: EvidenceStore;
    readonly devices: Devices;
    readonly confirmer: Confirmer;
    readonly teardowns: Teardowns;
    readonly openItems: OpenItems;
    readonly checkouts: Checkouts;
    readonly channels: Channels | undefined;
    readonly libraries: Libraries | undefined;
    readonly jobKinds: Jobs | undefined;
    readonly durable: Durable;
    readonly stacks: Stacks;
    /** Builds the one input (#1342); the composition root holds the concrete intake. */
    readonly intakeOf: WorkspacesProvider['intake'];
  };
  delivery: () => Pick<AnswerDeliveryPort, "note" | "openOffers" | "placed" | "saveOffered" | "sendBack" | "stopWaiting" | "switches" | "waitAnswer">;
  judging: () => Pick<StopJudgingPort, "keeps" | "lastMessage" | "prOf" | "reachOfSession" | "runEnded" | "stateOf" | "testVerdict" | "turnTaskOf">;
  state: () => Pick<SessionStatePort, "agentAbove" | "entered" | "liveOf" | "notAnAgent" | "provePeer" | "renameSession" | "whySeen" | "rowsSeen" | "seeRow" | "seenBy" | "sessionRows" | "sessionWindow" | "sessions" | "live" | "sessionHosts" | "startOf" | "states" | "statesSettled" | "statusSeen">;
  memory: () => Pick<SessionMemoryPort, "lessons" | "memoryAct" | "sessionRules" | "syncRules" | "draftRules" | "syncStanding">;
  transcripts: () => Pick<TranscriptsPort, "backfill">;
  telemetry: () => Promise<ReceiverState>;
  push: (sub: string, json: string) => void;
  events: Pick<HubEvents, "append" | "appendCore" | "appendReading" | "connection">;
kernel: Pick<HubRuntime, "blocked" | "jobs" | "ready">;
schedule: Pick<HookSchedule, "queue" | "replayLate" | "replaying" | "testClock">;

}

const subOf = (context: CallContext): string => {
  if (!context.sub) throw refuse('role', '/method', 'Only the app subscribes, on its own connection.', 'subscribe');
  return context.sub;
};

/** HubControl: owns its domain state; services are resolved only when used. */
export class HubControl {
  private readonly human: HumanAnswers;
  private readonly authority: TrustedActions;
  private readonly evidence: EvidenceAccess;
  private readonly readings: HubReadings;
  private readonly work: WorkspaceActions;
  whatsNext(session: string, cwd: string): Promise<string | undefined> { return this.readings.whatsNext(session, cwd); }
  warmNext(cwd: string): void { this.readings.warmNext(cwd); }

  constructor(private readonly options: HubControlOptions) {
    const control: HumanControlPort = { trusted: (method, params, context, what, handle, revision) => this.authority.trusted(method, params, context, what, handle, revision), revisionOf: (handle, ask) => this.human.revisionOf(handle, ask) };
    this.human = new HumanAnswers({ ...options, control: () => control });
    this.authority = new TrustedActions({ ...options, control: () => control });
    this.evidence = new EvidenceAccess(options);
    this.readings = new HubReadings(options);
    this.work = new WorkspaceActions(options);
  }

  /** A promotion's drain (#1334), held only while renewed (#2974): no session starts while it holds. */
  private readonly drain = new Drain(() => this.options.services.now(), argsOf);

  /** Every app or CLI write with an effect runs once per request ID, and its reply names its log position (#1577). */
  private readonly stages = new ExtensionStages({
    dir: () => join(this.options.services.root.dir, 'extensions', 'staged'), now: () => this.options.services.now(), extensions: () => this.options.services.extensions,
    scratch: (home) => openExtensionHost({ record: this.options.services.record, supervisor: this.options.services.supervisor, trust: this.options.services.trust, home, release: [], now: this.options.services.now }),
    raise: (source, ask, plan) => this.options.services.asks.raise(this.options.events.connection('core'), source, ask, plan),
    raw: (sql, params) => this.options.services.record.raw(sql, params), appendCore: (kind, data) => this.options.events.appendCore(kind, data), panelKits: (id) => this.authority.panelKits(id),
  });

  private readonly writes = new Writes({ record: () => this.options.services.record, plant: () => this.options.settings.plant });
  private readonly live = new LivePlay({
    plant: () => this.options.settings.plant,
    evidence: () => this.options.services.root.evidence,
    run: (args, caller) => this.options.services.jobKinds?.run(args, caller),
    tools: () => this.options.services.extensions?.jobs() ?? [],
    keep: (bytes, source) => this.keep(bytes, source),
    canvas: (call) => this.options.services.canvasSide.canvasCall(call),
    present: (doc) => this.options.services.canvasSide.presentAgain(doc),
    dir: () => join(this.options.services.root.dir, 'live'),
    now: () => this.options.services.now(),
    check: async (kind, spec) => this.options.services.extensions?.runCheck(kind, spec as never, { checkout: this.options.services.root.dir, deadline: 60_000 }),
  });

  private readonly pushes = new Pushes({
    agents: () => this.options.services.agents.read(), watched: () => this.options.services.agents.watched(), push: (sub, json) => this.options.push(sub, json),
    cells: (session, appearance) => this.options.services.canvasSide.canvasCall({ call: 'cells', session, tab: 'terminal', appearance }), played: (listener) => this.options.services.canvasSide.onPlayed(listener), feed: (session) => this.options.services.canvasSide.feedOf(session),
  });

  unsubscribe(sub: string): void { this.pushes.unsubscribe(sub); }

  dispatch(method: string, params: Obj, context: CallContext): Promise<unknown> {
    const done = this.writes.run(method, params, context, () => this.route(method, params, context));
    if (/^(agents|ask)\./.test(method) && !['agents.read', 'agents.subscribe'].includes(method)) void done.then(() => this.pushes.agentsMoved(), () => undefined);
    return done;
  }

  private async route(method: string, params: Obj, context: CallContext): Promise<unknown> {
    switch (method) {
      case 'hub.health':
      case 'health': return this.health(context.role);
      case 'session.wait': return this.options.delivery().waitAnswer(params, context);
      case 'session.delivered': return this.options.delivery().placed(params, context);
      case 'session.stop_waiting': return this.options.delivery().stopWaiting(context);
      case 'session.note': return this.options.delivery().note(params, personOf(context.role));
      case 'test.send_back': return this.options.delivery().sendBack(params);
      case 'test.verdict': return this.options.judging().testVerdict(params);
      case 'telemetry.start': return this.options.telemetry();
      case 'test.clock': return this.options.schedule.testClock(params);
      case 'events.read': return this.options.services.log.read(params, this.options.state().seenBy(context.role));
      // A session's page reads a window of it, older ones by page (#1576).
      case 'session.page': return this.options.services.log.reflecting(() => this.options.services.log.window(params, this.options.state().seenBy(context.role)));
      // Behind the state pass under way, so the rows it holds are the asks as they stand (#1463).
      // Each list read pages what settled and counts the queries it ran (#1576).
      case 'inbox.read': return counting(() => this.options.state().statesSettled().then(() => this.options.services.log.reflecting(() => this.human.inbox(params, personOf(context.role)))));
      case 'sessions.read': return counting(() => this.options.services.log.reflecting(() => this.options.state().sessionRows(this.options.state().seenBy(context.role), params)));
      case 'person.add': return this.authority.addPerson(params, context);
      case 'library.on': case 'library.off': case 'library.rule': return this.authority.library(method, params, context);
      case 'pack.rule': return this.authority.packRule(params, context);
      case 'job.rule': return this.authority.jobRule(params, context);
      case 'job.export': case 'job.import': return this.authority.jobMove(method, params, context);
      case 'person.invite': return this.authority.invitePerson(params, context);
      case 'person.revoke': return this.authority.revokePerson(params, context);
      case 'mcp.pair': case 'mcp.revoke': return this.authority.gatewayGrant(method, params, context);
      case 'mcp.audit': {
        if (context.role !== 'gateway') throw new Refused(refusal('role', '/method', 'Only the hub\'s MCP gateway records its calls.', method));
        await this.options.events.appendCore('mcp.remote_called', params);
        return {};
      }
      // An invite spent over the network (#1338): only the server's network hello calls it, with the key the joining machine proved.
      case 'person.join': {
        if (context.role !== 'network' || typeof params.key !== 'string') throw new Refused(refusal('role', '/method', 'An invite is spent only over the network, by the machine that proves its key.', method));
        const joined = this.options.services.people.redeem(params.invite, params.key);
        if (!joined) throw new Refused(refusal('credential', '/invite', 'This invite is spent, lapsed or not one this hub issued.'));
        return joined;
      }
      case 'numbers.read': return this.options.services.log.reflecting(async () => {
        const read = await this.options.services.numbers.read() as unknown as { rows: unknown[] };
        return { ...read, rows: [...read.rows, await this.human.handbacks()] } as unknown as Obj;
      });
      case 'numbers.baseline': await this.options.state().notAnAgent(context, method); return this.options.services.numbers.baseline(String(params.manifest));
      case 'race.start': return this.authority.race(params, context);
      case 'numbers.refresh': await this.options.state().notAnAgent(context, method); return this.options.services.numbers.refresh();
      case 'numbers.sample': await this.options.state().notAnAgent(context, method); return this.options.services.numbers.sample(Number(params.before), typeof params.manifest === 'string' ? params.manifest : undefined);
      case 'changes.read': return this.readings.change(params);
      case 'evidence.read': return this.evidence.evidence(params);
      case 'handle.read': return this.evidence.handle(params);
      case 'live.play': return this.live.play(params);
      case 'live.replay': return this.live.replay(params);
      case 'live.run': return this.live.run(params);
      case 'live.release': return this.live.release(params);
      case 'eval.report': {
        // Keep the report's exact serialization, not an outcome asserted by its caller. replayCheck reads its runs.
        let report: unknown;
        try { report = typeof params.report === 'string' ? JSON.parse(params.report) : undefined; } catch { /* refused below */ }
        if (!isObj(report) || !isObj(report.plan) || !Array.isArray(report.runs)) throw refuse('type', '/params/report', 'Send the finished eval report as JSON text holding its frozen plan and runs.');
        const put = await this.options.services.store.connect({ role: 'deepbuild', via: 'job' }).put({
          bytes: Buffer.from(params.report as string), kind: 'replay', source: 'config-eval',
          redaction: 'unknown', license: { name: 'session', allows: [] },
        });
        if (put.status !== 'stored') throw refuse('unavailable', '', `The evidence store refused the eval report: ${put.reason}`, '', true);
        const ev = put.evidence;
        await this.options.events.appendCore('evidence.stored', { sha256: ev.sha256, kind: ev.kind, type: ev.type, size: ev.size, origin: ev.origin, redaction: ev.redaction, license: ev.license.name, derived_from: [...ev.derivedFrom], step_times: [] });
        return { handle: `ev:${ev.sha256}` };
      }
      case 'ask.answer': return this.answer(params, context);
      case 'definition.add': {
        const task = String(params.task_ref ?? ''), source = String(params.source_id ?? '');
        if (!task || !source) throw refuse('required', '/params', 'Name the task and the source whose text goes in: task_ref and source_id.');
        await this.authority.trusted(method, params, context, `put what ${source} added into the definition of ${task} as yours`, `definition:${task}#${source}`, source);
        return this.options.services.tasks.add(task, source).catch((e: Error) => { throw refuse('not_found', '/params/source_id', e.message); });
      }
      case 'ask.card': return this.human.askCard(params, personOf(context.role));
      case 'ask.hand_on': return this.human.hand(params, context);
      case 'decision.overrule': return this.human.overrule(params, context);
      case 'ask.undo': return this.human.undo(params, context);
      case 'ask.take_over': return this.human.takeOver(params, context);
      case 'offer.save': return this.options.delivery().saveOffered(params, context);
      case 'staged.undo': return this.options.services.staging.undo(params, this.options.events.connection(context.role === 'app' ? 'app' : 'cli'));
      case 'learned.undo': {
        const since = typeof params.since === 'number' && Number.isFinite(params.since) ? params.since : undefined;
        if (since === undefined) throw refuse('required', '/params/since', 'Name the time to roll back from, in ms since the epoch.', params.since);
        return { rolled_back: await this.options.services.record.rollBack(this.options.events.connection(context.role === 'app' ? 'app' : 'cli'), { since }) };
      }
      case 'agents.propose': await this.options.kernel.ready; return this.options.services.agents.propose(params);
      case 'agents.read': return this.options.services.agents.read();
      case 'agents.subscribe': return this.pushes.subscribeAgents(subOf(context));
      case 'terminal.subscribe':
        if (params.session !== null && typeof params.session !== 'string') throw refuse('required', '/params/session', 'Name the session whose terminal to subscribe to.', params.session);
        if (params.appearance !== undefined && params.appearance !== 'dark' && params.appearance !== 'light') throw refuse('enum', '/params/appearance', 'Name the appearance as dark or light.', params.appearance);
        return this.pushes.subscribeTerminal(subOf(context), params.session, params.appearance);
      case 'box.read': await this.options.kernel.ready; return this.options.services.box.reads(String(params.words ?? ''), typeof params.repo === 'string' ? params.repo : undefined);
      case 'box.say': {
        await this.options.kernel.ready;
        const said = await this.options.services.box.say(String(params.words ?? ''), typeof params.repo === 'string' ? params.repo : undefined);
        // In the box with no project shown, words that ask for no change of the box's are the one input (#1342): a new
        // project's brief, from you, never an agent.
        if (said.other !== true || params.repo !== undefined) return said;
        await this.options.state().notAnAgent(context, method);
        return this.briefs().say(String(params.words ?? ''), Array.isArray(params.files) ? params.files.filter((s): s is string => typeof s === 'string') : [], typeof params.key === 'string' ? params.key : undefined);
      }
      case 'agents.restart': await this.options.kernel.ready; return this.options.services.agents.restart(params);
      case 'agents.undo': return this.options.services.agents.undo(params);
      case 'mcp.exec': return this.options.services.agents.exec(params);
      // A hosted terminal the hub keeps past a restart: what the app's tab reads and types into (#70).
      case 'terminal.open': return this.authority.terminal().open(this.options.events.connection('app'), params as unknown as Parameters<ExtensionHost['openTerminal']>[1]);
      case 'terminal.tab': return this.authority.terminal().tab(this.options.events.connection('app'), String(params.terminal)) as unknown as Obj;
      case 'terminal.input': return this.authority.terminal().rawInput(this.options.events.connection('app'), String(params.terminal), String(params.text)).then(() => ({ sent: true }));
      case 'secret.enter': return this.authority.enterSecret(params, context);
      case 'secret.list': return { held: await this.options.services.extensions?.heldSecrets() ?? [] };
      case 'device.code': return this.authority.pairCode(params, context);
      case 'device.pair': return this.authority.pair(params, context);
      case 'device.unpair': return this.authority.unpair(params, context);
      case 'channel.link': return this.authority.link(params, context);
      case 'confirm.enroll': return this.authority.enrollAgain(params, context);
      case 'extension.install': return this.authority.install(params, context);
      case 'extension.restart': return this.authority.restartExtension(params, context);
      case 'extension.disable': return this.authority.disableExtension(params, context);
      case 'project.trust': return this.authority.answerTrust(params, context);
      case 'extension.stage': return this.stages.stage(params, await this.options.state().agentAbove(context.peer));
      case 'extension.verify': return this.stages.verify(params);
      case 'extension.activate': return this.stages.activate(params);
      case 'extension.rollback': return this.stages.rollback(params, await this.options.state().agentAbove(context.peer));
      case 'view.crashed': return this.stages.crashed(params);
      case 'you.confirm': return this.authority.confirmCommand(params, context);
      case 'ask.confirm': return this.authority.confirmCard(params);
      case 'views.installed': return { views: this.options.services.extensions?.installedViews() ?? [] };
      case 'command.run': return this.authority.runCommand(params);
      // The app's action table (#1462): Later on an ask, and Pause on a session's row.
      case 'ask.later': return this.human.putOff(params);
      case 'session.pause': return this.human.pauseSession(params);
      case 'session.rename': return this.options.state().renameSession(params);
      // Why a session reads as it does (#2018), behind the state pass under way, as rows.read is.
      case 'row.why':
        this.options.schedule.replayLate();
        return (this.options.schedule.replaying ?? Promise.resolve()).then(() => this.options.schedule.queue(async () => undefined)).then(() => this.options.state().statesSettled()).then(() => this.options.services.log.reflecting(() => this.options.state().whySeen(context.role, params)));
      // A hook that ended before this read is in the row: one deep-hook spooled is replayed first, and one acknowledged has its turn on the core's queue.
      case 'status.read':
        this.options.schedule.replayLate();
        // The state pass under way lands first (#992): what deep status lists is in the record the app draws from.
        return (this.options.schedule.replaying ?? Promise.resolve()).then(() => this.options.schedule.queue(async () => undefined)).then(() => this.options.state().statesSettled()).then(() => this.options.services.log.reflecting(async () => ({ rows: await this.options.state().statusSeen(context.role) })));
      // The list's rows (#1463), as status.read waits for them: behind every hook received and the state pass under way.
      case 'rows.read':
        this.options.schedule.replayLate();
        return (this.options.schedule.replaying ?? Promise.resolve()).then(() => this.options.schedule.queue(async () => undefined)).then(() => this.options.state().statesSettled()).then(() => this.options.services.log.reflecting(async () => {
          const read = await this.options.state().rowsSeen(context.role, params.detail === true);
          const held = this.drain.read();
          return held ? { ...read, paused: drainWords(drainFor(held, context.role)) } : read;
        }));
      // A row's page was open a second while you were present (#1461): the row reads as read in every reader.
      case 'row.read':
        if (context.role !== 'app') throw refuse('role', '/method', 'Only the app says a row was seen.', method);
        if (typeof params.id !== 'string') throw refuse('type', '/params/id', 'Name the row by its id.', method);
        return this.options.state().statesSettled().then(() => this.options.schedule.queue(() => this.options.state().seeRow(String(params.id))));
      case 'card.used': {
        if (context.role !== 'app') throw refuse('role', '/method', 'Only the app records how its card was used.', method);
        if (typeof params.ask !== 'string') throw refuse('type', '/params/ask', 'Name the ask whose card it was.', method);
        const { row, seq, kind, at } = params;
        await this.options.events.appendCore('card.used', { row, seq, kind, at } as Obj, { subject: params.ask });
        return {};
      }
      case 'find.read':
        if (typeof params.query !== 'string') throw refuse('type', '/params/query', 'Give the words or the reference to look up.', method);
        return lookup(this.options.services.record, params.query);
      case 'guard.add': return this.authority.addGuard(params, context);
      case 'evidence.paste': return this.evidence.paste(params);
      case 'run.start': {
        const internal = ['command', 'outside', 'spec', 'stand_ins'].find((field) => field in params);
        if (internal) throw refuse('denied', `/params/${internal}`, `run.start runs its argv in the sandbox; ${internal} belongs to the gate's runs of a check you approved.`, method);
        return this.options.services.runs.start(params);
      }
      case 'test.run': return this.options.services.runs.start(params);
      case 'run.output': return this.options.services.runs.output(params);
      case 'host.list': return { hosts: this.options.services.hosts.names().map((name) => ({ name })) };
      case 'host.facts': return this.options.services.hosts.facts(params.host, params.refresh === true);
      // A root plan you said yes to, for `deep host run`, and what its run left on the host (#1945).
      case 'host.plan': return this.options.services.hosts.plan(params.ask);
      case 'host.ran': return this.options.services.hosts.ran(params.ask, params.run);
      case 'host.changes': return this.options.services.hosts.changes(params.host);
      case 'host.remove': return this.options.services.hosts.remove(params.host);
      case 'host.relay': return this.options.services.hosts.relay.propose(params);
      case 'host.add': return this.options.services.hosts.sessions.add(params.host);
      case 'start.approve': return this.options.services.sessionStarts.approve(params, { ...context, above: (await this.options.state().provePeer(context, method)) ?? null });
      case 'start.session':
        { const held = this.drain.read(); if (held) throw refuse('unavailable', '/method', `${drainWords(drainFor(held, context.role))} Start it again then.`, method, true); }
        { const low = this.options.settings.plant === 'starts-on-full-disk' ? undefined : this.doctor().diskLow(); if (low) throw refuse('unavailable', '/method', low, method, true); }
        return this.options.services.sessionStarts.startSession(params, context);
      // A promotion (#1334): the run pauses and its running turns are counted until none is left; the fixture claim
      // judged by this build's own verdict engine; and, on the build that came back, the rollback's one notice.
      case 'hub.drain':
        if (params.on === false) this.drain.lift(); else await this.drain.take(context.peer);
        // A turn runs while its session reads working, or waits on a permission prompt, as session.state records it.
        await this.options.state().statesSettled();
        return { turns: [...this.options.state().states.values()].filter((s) => s.startsWith('working/') || s === 'needs you/waiting').length };
      case 'hub.check': return this.readings.healthClaim();
      case 'build.rolled_back': return this.readings.rolledBack(params);
      case 'test.load': return this.readings.testLoad(params);
      case 'record.backup': if (!resolve(String(params.folder ?? '')).startsWith(`${this.options.services.root.dir}/versions/`)) await this.options.state().notAnAgent(context, method); return this.readings.backup(params);
      case 'hub.maintain': await this.options.state().notAnAgent(context, method); await this.evidence.retain(); return { storage: await this.options.services.record.compact() };
      case 'lease.wait': { const agent = typeof params.ticket === 'string' ? undefined : await this.options.state().provePeer(context, method); return this.options.services.heavy.wait(params, context.peer, async () => agent).catch((e: Error) => { throw new Refused(refusal('type', '/params', e.message, method)); }); }
      case 'lease.started': return this.options.services.heavy.started(params).catch((e: Error) => { throw new Refused(refusal('type', '/params', e.message, method)); });
      case 'lease.exited': return this.options.services.heavy.exited(params).catch((e: Error) => { throw new Refused(refusal('type', '/params', e.message, method)); });
      // deep-show's GPU lease (#3219): its place in the one queue, read against any `deep lease` above it, and its release.
      case 'lease.gpu': { const agent = typeof params.ticket === 'string' ? undefined : await this.options.state().provePeer(context, method); return this.options.services.heavy.gpu(params, context.peer, async () => agent, () => ancestorsOf(context.peer)).catch((e: Error) => { throw new Refused(refusal('type', '/params', e.message, method)); }); }
      case 'lease.release': return this.options.services.heavy.release(params).catch((e: Error) => { throw new Refused(refusal('type', '/params', e.message, method)); });
      case 'env.up': return this.work.envUp(params, { ...context, above: (await this.options.state().provePeer(context, method)) ?? null });
      case 'env.down': return this.work.envDown(params, { ...context, above: (await this.options.state().provePeer(context, method)) ?? null });
      // The steps setup took (#1100), each a `setup.step` event, only as its one list names them.
      case 'setup.report': { let steps; try { steps = reported(params); } catch (e) { throw new Refused(refusal('type', '/params/steps', (e as Error).message, method)); } for (const data of steps) await this.options.events.appendCore('setup.step', data); return {}; }
      case 'wiki.build': {
        const built = await this.options.services.wikiBuild.build();
        await syncRejected(this.options.services.raw, this.options.services.root.dir);
        return built;
      }
      case 'memory.list': {
        const person = personOf(context.role) ?? OWNER;
        const reads = (scope: string): boolean => (person === OWNER ? !scope.startsWith('person:') : scope === `person:${person}` || (scope.startsWith('repo:') && this.options.services.people.projects(person).has(scope.slice(5))));
        return { lessons: (await this.options.memory().lessons()).filter((l) => reads(l.scope)), rejected: (await rejectedDirections(this.options.services.raw)).filter((r) => reads(r.scope)) };
      }
      case 'memory.act': return this.options.memory().memoryAct(params, context);
      // The rules page (#344): written, a scope's reach over the last 30 days, the sessions a rule was given to, a session's set.
      // Behind every hook already received or spooled, so a session that just started is a repo the page reads.
      case 'rules.sync':
        this.options.schedule.replayLate();
        return (this.options.schedule.replaying ?? Promise.resolve()).then(() => this.options.schedule.queue(() => this.options.memory().syncRules()));
      case 'rules.draft':
        this.options.schedule.replayLate();
        return (this.options.schedule.replaying ?? Promise.resolve()).then(() => this.options.schedule.queue(() => this.options.memory().draftRules()));
      case 'rules.reach': return ruleReach(this.options.services.raw, realpathSync(String(params.repo)), String(params.scope), reachSince(this.options.services.now(), 30));
      case 'rules.credit': return { sessions: await creditOf(this.options.services.raw, String(params.rule)) };
      case 'session.rules': return this.options.memory().sessionRules(params);
      case 'acceptance.start': await this.options.state().notAnAgent(context, method); return this.options.services.acceptance.start(params);
      case 'acceptance.status': return this.options.services.acceptance.status(params);
      case 'acceptance.dispute': return this.options.services.acceptance.dispute(params);
      case 'acceptance.ended': return this.options.services.acceptance.ended(params).then(() => ({ ended: true }));
      // Landing in turn (#1331): `deep land judge`, `deep land` and `deep work --once`, from your own terminal.
      case 'land.judge': await this.options.state().notAnAgent(context, method); return this.work.workspaceCall(() => this.options.services.landing.judgeAll(String(params.repo ?? '')));
      case 'land.round': await this.options.state().notAnAgent(context, method); return this.work.workspaceCall(() => this.options.services.landing.land(String(params.repo ?? '')));
      // The work run (#1332): `deep work "<scope>"` raises its one approval, `deep work show` and `deep work pause`.
      case 'work.approve': return this.options.services.work.approve(params, { ...context, above: (await this.options.state().provePeer(context, method)) ?? null });
      case 'work.show': return this.options.services.work.show(params);
      case 'work.pause': return this.options.services.work.pause(params, personOf(context.role));
      case 'work.once': await this.options.state().notAnAgent(context, method); return this.work.workspaceCall(() => this.options.services.landing.workOnce(String(params.repo ?? ''), Array.isArray(params.issues) ? params.issues.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0) : []));
      case 'job.submit': {
        // A work job writes a job's workspace, so it runs only under that job's approval (#1527), never over RPC.
        if ((params.spec as { kind?: unknown } | undefined)?.kind === 'work') throw Error('a work job runs only under an approved job that repeats, never on request');
        return this.options.services.runner.submit(params.spec as JobSpec);
      }
      case 'job.status': return this.options.services.runner.status(String(params.job));
      case 'job.list': return { jobs: await this.options.services.runner.list() };
      case 'checks.kinds': return { kinds: (await this.options.services.checkKinds()).list(), registered: await this.options.services.extensions?.checks() ?? [] };
      case 'job.output': return { stdout: await this.options.services.runner.output(String(params.job)) };
      case 'test.decode': return { decoded: await decodeFrames(String(params.path), String(params.out), this.options.services.canvasSide.crashes) };
      case 'canvas.show': return this.options.services.canvasSide.showCli(params, context);
      case 'canvas.export': return this.options.services.canvasSide.exportStill(params);
      case 'canvas.revisions': return this.options.services.canvasSide.canvasCall({ call: 'revisions', doc: String(params.doc) });
      case 'canvas.messages': return this.options.services.canvasSide.canvasCall({ call: 'messages', session: String(params.session) });
      case 'canvas.user': return this.live.watched(params, await this.options.services.canvasSide.canvasUser(params, context));
      case 'canvas.drawn': return this.options.services.canvasSide.drawnBy(params, context);
      case 'work.fix': return await this.work.workspaceCall(() => this.work.fixItem(String(params.id ?? ''), typeof params.cwd === 'string' ? params.cwd : homedir()));
      case 'workspace.new': return await this.work.workspaceCall(() => this.options.services.spaces.make(String(params.topic ?? ''), typeof params.folder === 'string' ? params.folder : undefined));
      case 'workspace.move': return await this.work.workspaceCall(() => this.options.services.spaces.move(String(params.id), String(params.folder)));
      case 'workspace.revert': await this.options.state().notAnAgent(context, method); return await this.work.workspaceCall(() => (params.commit === undefined ? this.options.services.spaces.back(String(params.id)) : this.options.services.spaces.revert(String(params.id), String(params.commit))));
      case 'workspace.task': return await this.work.workspaceCall(() => this.options.services.spaces.task(String(params.id), params));
      case 'workspace.diff': return await this.work.workspaceCall(() => this.options.services.spaces.diff(String(params.id)));
      case 'workspace.drift': return await this.work.workspaceCall(() => this.options.services.spaces.drift(String(params.id)));
      case 'project.views': return { views: this.options.services.extensions!.projectViews() };
      // The app API's views/shown and views/hidden (#262): which views it shows, which decides the while-shown cadences.
      case 'views.shown':
      case 'views.hidden': {
        if (context.role !== 'app') throw refuse('role', '/method', 'Only the app reports the views it shows.', method);
        if (!this.options.services.extensions) throw new Refused(refusal('unavailable', '', 'The hub has no extension host yet; try again once it is ready.', method, true));
        const report = params as unknown as ViewShown;
        await (method === 'views.shown' ? this.options.services.extensions.viewsShown(this.options.events.connection('app'), report) : this.options.services.extensions.viewsHidden(this.options.events.connection('app'), report))
          .catch((e: Error) => { throw new Refused(refusal('type', '/params', e.message, method)); });
        return { reported: true };
      }
      case 'notifications.report': {
        if (context.role !== 'app') throw refuse('role', '/method', 'Only the app reports its notification setting.', method);
        const setting = params.setting;
        if (setting !== 'allowed' && setting !== 'denied' && setting !== 'alerts_none') throw refuse('type', '/params/setting', 'The setting is allowed, denied or alerts_none.', method);
        this.readings.notifications = setting;
        await this.options.services.asks.notifications(setting !== 'allowed');
        return { reported: true };
      }
      case 'app.focus': {
        if (context.role !== 'app') throw refuse('role', '/method', 'Only the app reports whether its window is the key one.', method);
        if (typeof params.focused !== 'boolean') throw refuse('type', '/params/focused', 'focused is true or false.', method);
        this.options.services.channels?.focus(params.focused);
        return { reported: true };
      }
      case 'doctor.fix': {
        const handle = params.ask;
        if (typeof handle !== 'string' || !/^ask:[0-9A-Za-z]+$/.test(handle)) throw refuse('handle_syntax', '/params/ask', 'Name the task by its handle, ask:<id>.', handle);
        if (context.role.startsWith('mcp')) {
          const parent = context.parent;
          const by = context.session ?? [...this.options.state().sessions.values()].find((s) => parent && s.pid === parent.pid && s.start === parent.start)?.id ?? await this.options.state().agentAbove(parent);
          throw refuse('role', '/method', `${handle} stays open: a fix asked for over MCP${by ? ` by agent session ${by}` : ''} runs nothing; only the Fix button in the app runs one.`, method);
        }
        await this.authority.trusted(method, params, context, `run DeepBuild's fix for ${handle}`, handle, 'fix');
        return this.doctor().fix(handle);
      }
      // The sign-in task's one button (#1349): the agent's own sign-in command, started on the trusted path; it closes nothing.
      case 'signin.open': {
        if (context.role !== 'app') throw refuse('role', '/method', 'Only the app starts an agent\'s sign-in.', method);
        const handle = params.ask;
        if (typeof handle !== 'string' || !/^ask:[0-9A-Za-z]+$/.test(handle)) throw refuse('handle_syntax', '/params/ask', 'Name the sign-in task by its handle, ask:<id>.', handle);
        const [task] = (await this.options.services.raw(`SELECT data FROM events WHERE id = ? AND kind = 'ask.created'`, [handle.slice(4)])) as { data: string }[];
        const agent = task ? signInAgentOf(JSON.parse(task.data)) : undefined;
        if (!agent) throw refuse('not_found', '/params/ask', `${handle} is no agent's sign-in task.`, handle);
        if (!openSignIn(agent, this.options.services.agents.loginPath(), this.options.settings.plant)) {
          throw refuse('not_found', '/params/ask', `No sign-in command for ${agent} is on your login shell's PATH.`, handle);
        }
        return { started: true };
      }
      case 'windows.report': return this.options.services.runner.report(params as unknown as WindowReport).then(() => { this.options.services.tasks.windowChanged(); this.options.state().sessionWindow(params); return { reported: true }; });
      default: throw new Refused(refusal('unknown_method', '/method', `The hub serves no method ${method}.`, method));
    }
  }

  async answer(params: Obj, context: CallContext, channel?: { channel: string; proof: 'device' | 'account_link'; plan_hash: string | null }): Promise<Obj> {
    const result = await this.human.answer(params, context, channel);
    // Acknowledging the answer also settles its card/session rows; they must not trail into the next call's effects.
    await this.options.state().statesSettled();
    return result;
  }

  async onSwitchedTree(claim: string): Promise<string | undefined> { return this.human.onSwitchedTree(claim); }

  async didIt(handle: string, session: string, data: Obj): Promise<void> { return this.human.didIt(handle, session, data); }

  async raiseTask(session: string, agent: string, ask: Obj): Promise<void> { return this.human.raiseTask(session, agent, ask); }

  async channelAsks(): Promise<ChannelAsk[]> { return this.human.channelAsks(); }

  hubId(): string { return this.authority.hubId(); }

  async trusted(method: string, params: Obj, context: CallContext, what: string, handle: string, revision: string): Promise<void> { return this.authority.trusted(method, params, context, what, handle, revision); }

  async panelKits(id: string, unrun = false): Promise<string | undefined> { return this.authority.panelKits(id, unrun); }

  async runCommand(action: string): Promise<void> { await this.authority.runCommand({ action }); }

  async job(args: Obj, caller: string | undefined, task?: string): Promise<Obj> { return this.authority.job(args, caller, task); }

  async keep(bytes: Uint8Array, source: string, sealed?: true): Promise<string> { return this.evidence.keep(bytes, source, sealed); }

  async stored(put: PutResult, what: string): Promise<Evidence> { return this.evidence.stored(put, what); }

  async attach(session: string, args: Obj): Promise<Obj> { return this.evidence.attach(session, args); }

  async retain(): Promise<void> { return this.evidence.retain(); }
  async retainAndCompactWhenIdle(): Promise<void> {
    await this.evidence.retain();
    await compactWhenIdle(this.options.services.record, this.options.state().states.values());
  }

  async notifierGone(): Promise<void> {
    this.options.services.channels?.focus(false);
    return this.readings.notifierGone();
  }

  async health(role: string): Promise<Obj> {
    const health = { ...(await this.readings.health(role.startsWith('person:') ? this.options.state().seenBy(role) : undefined)), doctor: this.doctor().shown() };
    const held = this.drain.read();
    return held ? { ...health, drain: drainHealth(drainFor(held, role)) } : health;
  }

  private doctorTasks: DoctorTasks | undefined;
  private doctor(): DoctorTasks {
    const s = this.options.services;
    return this.doctorTasks ??= new DoctorTasks({
      root: s.root.dir, plant: this.options.settings.plant, now: s.now, raw: s.raw, loginPath: () => s.agents.loginPath(), notifications: () => this.readings.notifications, telemetry: s.telemetryDoctor,
      raise: (ask) => s.asks.raise(this.options.events.connection('core'), 'doctor.item', ask),
      cleared: (proves, item) => s.asks.stillFails(proves, [], item),
      stillFails: (proves, reasons) => s.asks.stillFails(proves, reasons),
      fixed: (data) => this.options.events.appendCore('doctor.fixed', data, { v: 1, subject: String(data.ask) }),
    });
  }
  doctorTick(): Promise<void> { return this.doctor().tick(); }
  doctorClose(): Promise<void> { this.doctorTasks?.close(); return endRunning(); }
  doctorStale(): void { this.doctorTasks?.stopInputsMayHaveChanged(); }

  async forgeRepos(): Promise<string[]> { return this.readings.forgeRepos(); }

  /** The one input (#1342), built on first use. */
  private intake: IntakeService | undefined;
  private briefs(): IntakeService {
    const s = this.options.services;
    return this.intake ??= s.intakeOf({
      root: s.root.dir, now: s.now, plant: this.options.settings.plant, forge: this.options.settings.forge,
      token: async () => process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? await ghToken(),
      raw: s.raw, appendCore: (kind, data, extra) => this.options.events.appendCore(kind, data, extra), keep: (bytes, source) => this.keep(bytes, source), evidence: (sha) => s.store.read(sha),
      runner: () => s.runner, asks: () => s.asks, spaces: () => s.spaces, signedIn: (agent) => probeOnPath(agent, s.agents.loginPath()),
      start: (ask, folder, scope) => s.work.under(ask, folder, scope),
      row: async (id, row) => {
        const ts = s.now();
        await this.options.events.append(this.options.events.connection('core'), { v: 2, id: ulid(ts), kind: 'row.set', ts, data: row ? { listed: true, order: orderOf(row), ...row } as unknown as JsonValue : { id, listed: false } });
      },
    });
  }
  briefAnswered(delivery: Delivery): boolean { return this.briefs().answered(delivery); }
  briefsDue(): Promise<boolean> { return this.briefs().due(); }

  async enteredProject(session: string, cwd: string): Promise<void> { return this.work.enteredProject(session, cwd); }

  async leftProject(session: string): Promise<void> { return this.work.leftProject(session); }
}
