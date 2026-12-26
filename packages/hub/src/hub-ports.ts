

import { type Delivery, type Resolver } from '@deepbuild/asks';

import { type Connection, type EventInput } from '@deepbuild/record';

import { type PromiseState } from './promises.js';
import { Answers, type Answer } from './answers.js';

import { type Draft, type HookMeta } from './wire.js';
import type { WatchCause } from './watch.js';
import type { CallContext, Routes, Note } from './session-types.js';

import { type Obj } from "./hub-shared.js";

import type { ClaimRequirement, PaidKind } from '@deepbuild/gate';


import { type Reach } from './could-do.js';

import { type ClaimCheck, type DefinitionState, type RunKey, type StatePin } from './gate-runner.js';
import type { Variant } from './variants.js';

import { type ClaimState } from './verdict-chat.js';

import type { KindCheck } from './checks-port.js';
import type { CheckSpec } from '@deepbuild/conformance';
import { type StackWant } from './stacks.js';

import type { Live, Counter } from './session-types.js';

import { type Lesson } from './memory.js';

import { type Piece } from './context-fit.js';
import { type RuleFileBefore } from './rules.js';

import type { Session, Cursor } from './session-types.js';

import { UsageTail } from '@deepbuild/readings';

import { type StatusRow } from './status.js';
import { type Placed, type Row, type RunningJob } from './rows.js';

import { type CarriedBy } from './rules-heard.js';
import { type IndexFill } from './search.js';

import type { Stamp } from './session-types.js';

import { type Evidence, type PutResult } from '@deepbuild/evidence';

import { type ChannelAsk } from './channels.js';

/** The delivery capabilities consumed by another hub domain. */
export interface AnswerDeliveryPort {
  switches: Map<string, { session: string; commits: string[] }>;
  continuedPos: number;
  unknownSends: Map<string, Map<string, { label: string; pr: boolean; denied?: boolean; done?: boolean }>>;
  settling: Map<string, Set<() => void>>;
  routes: Map<string, Routes>;
  handed: Map<string, { session: string; at: number; timer: NodeJS.Timeout; via: 'wake' | 'next_prompt' | 'stop_hold'; hook?: string }>;
  unread: Map<string, string>;
  carried: Map<string, Note[]>;
  prompts: Map<string, string>;
  answers: Answers;
  binds: Map<string, string>;
  answerWaiting: Set<string>;
  typedAt: Map<string, number>;
  promises: Map<string, PromiseState & { timer?: NodeJS.Timeout | undefined; asked?: boolean; handed?: boolean }>;
  precheck: Resolver;
  askWaits: Map<string, string>;
  waiting: Map<string, Set<() => void>>;
  later(session: string, cwd: string, text: string): void;
  promised(meta: HookMeta): Promise<void>;
  promiseCarried(session: string, via: 'next_prompt' | 'stop_hold', prompt?: string): Promise<string | undefined>;
  promiseDueFor(session: string): boolean;
  restore(): Promise<void>;
  restoreTurns(of?: string): Promise<void>;
  forget(session: string): void;
  appNotes(drafts: Draft[], session: string): void;
  noteText(notes: Note[]): string;
  note(params: Obj, person?: string): Promise<Obj>;
  routesOf(session: string, cwd?: string): Routes;
  track(meta: HookMeta): void;
  cap(agent: string): number;
  deliver(rows: Answer[], via: 'next_prompt' | 'stop_hold', hook?: { session: string; id: string }): Promise<string | undefined>;
  heardBy(ask: string): Promise<void>;
  answered(delivery: Delivery): void;
  offer(session: string): void;
  continues(): Promise<void>;
  continueBlock(session: string, because: string, task: string | null, stop: string | undefined): Promise<string>;
  resent(meta: HookMeta): Promise<string | undefined>;
  prAfter(meta: HookMeta, command: unknown): Promise<void>;
  unwoken(session: string, ask: string, prompt?: string): Promise<void>;
  replaced(session: string): Promise<void>;
  woken(session: string, token: string): Promise<boolean | undefined>;
  waitAnswer(params: Obj, context: CallContext): Promise<Obj>;
  placed(params: Obj, context: CallContext): Promise<Obj>;
  stopWaiting(context: CallContext): Obj;
  waiterGone(key: number): void;
  sendBack(params: Obj): Obj;
  permission(meta: HookMeta, until?: number, inPaseo?: boolean): Promise<{ decision: 'allow' | 'deny' | 'none'; because?: string }>;
  paseoOwner(meta: HookMeta): Promise<string | null>;
  paseoAppAnswer(meta: HookMeta): Promise<Obj>;
  offerBack(meta: HookMeta): Promise<void>;
  typedSaves(session: string): Promise<void>;
  openOffers(): Promise<Obj[]>;
  saveOffered(params: Obj, context: CallContext): Promise<Obj>;
  readonly releases: boolean;
}

/** The judging capabilities consumed by another hub domain. */
export interface StopJudgingPort {
  lastMessage: Map<string, string>;
  counters: Map<string, Counter>;
  lanes: Map<string, Promise<{ fast: string[]; slow: string[]; snapshot: string; readyAt: number; budgetCost?: string[]; changed?: boolean; findings: string[] }>>;
  claimRequirements: Map<string, Map<string, { id: string; text: string }>>;
  nudgeable: Set<string>;
  idleSent: Map<string, Set<string>>;
  completions: Map<string, number>;
  unresolvedTargets: Map<string, { req: string; reason: string }[]>;
  kindChecks: Map<string, Map<string, KindCheck>>;
  verdictWrites: Map<string, Promise<void>>;
  closesGate(session: string, command: string, cwd: string): Promise<string | undefined>;
  priceOf(check: string, of?: 'prices' | 'costs'): number | null;
  priceLocked(d: { session: string; agent: string; task_ref: string; requirements: { id: string; check: string | null; paid?: PaidKind }[] }): Promise<void>;
  delivery(d: Delivery): void;
  stallGate(meta: HookMeta, claim: string, sendBack: string | undefined): Promise<string | undefined>;
  lineStanding(session: string): Promise<string | undefined>;
  heldLine(session: string, line: string): Promise<string>;
  requirementsOf(session: string): Promise<{ id: string; text: string }[]>;
  smallestOf(claim: string): Promise<string | undefined>;
  provisionalCarried(session: string): Promise<string | undefined>;
  reachOfSession(session: string): Promise<Reach>;
  questionHolds(session: string): Promise<boolean>;
  prDelivery(judged: Live): Promise<string | null | undefined>;
  stillNeeded(meta: HookMeta, claim: string): Promise<void>;
  completion(meta: HookMeta, claim: string, sendBack: string | undefined): Promise<string | null | undefined>;
  noWorkOnce(session: string, claim: string): Promise<boolean>;
  idleOrResumed(meta: HookMeta, judged: Live | undefined, sentBack: boolean): Promise<string | undefined>;
  backgroundCapped(session: string, checks: string[]): Promise<void>;
  laneOf(claim: string, until: number, slowToo: boolean, said?: Set<string>): Promise<{ fast: string[]; slow: string[]; unjudged: string[]; readyAt: number; budgetCost?: string[]; changed?: boolean; sendBack?: string } | undefined>;
  sizedAt(claim: string, meta: HookMeta, deadline: number): Promise<string | undefined>;
  slowStop(meta: HookMeta, r: Routes, claim: string, held: number, turnEnds: () => Promise<void>): Promise<string | undefined>;
  late: { follow(session: string, claim: string, unjudged?: readonly string[]): Promise<void>; delete(claim: string): void; atPrompt(session: string): string | undefined; toWake(session: string): Promise<string[]> };
  stopHold(meta: HookMeta, r: Routes, until: number): Promise<string | undefined>;
  claimed(session: string, claim: string): void;
  stateOf(claim: string): Promise<ClaimState | undefined>;
  judging(meta: HookMeta): Promise<Live | undefined>;
  turnTaskOf(session: string, live: Live): Promise<string>;
  watchEnded(session: string, id: string, why: string): Promise<void>;
  judgeEnded(session: string): Promise<void>;
  judgedAcrossRestart(): Promise<void>;
  judgedLine(live: Live): Promise<string>;
  landedLine(session: string): Promise<string | undefined>;
  openedPr(session: string, agent: string, url: string): Promise<void>;
  codexStop(meta: HookMeta, data: Obj, live: Live): Promise<void>;
  prOf(session: string | null): Promise<string | undefined>;
  testVerdict(params: Obj): Promise<Obj>;
  ranFor(session: string, claim: string): Promise<void>;
  runClaim(r: { claim: string; session: string; task: string; commit: string; base: string; cwd: string; deliverables: string[]; requirements: { req: string; id: string; text: string; depth: string; oracle: string; on_base: 'fails' | 'passes'; check: string | null; score?: ClaimRequirement['score'] }[]; checks: (Pick<ClaimCheck, 'check' | 'approved' | 'on_base' | 'asserts' | 'req' | 'surface' | 'expected_ms' | 'deadline_ms' | 'references' | 'runs' | 'held_out' | 'timing'> & { command?: string; paid?: PaidKind })[]; definition: DefinitionState; joins?: boolean; state?: StatePin }): Promise<void>;
  projectTrusted(cwd: string): Promise<boolean>;
  buildProduct(b: { cwd: string; command: string }): Promise<{ code: number | null; tail: string }>;
  runEnded(run: string): Promise<string>;
  judged(claim: string): Promise<void>;
  letGo(session: string): void;
  keeps(claim: string): boolean;
  readonly kept: ReadonlyMap<string, { laned: boolean }>;
  forget(session: string): void;
  runApproved(r: { claim: string; check: string; approved: string | null; command: string; commit: string; cwd: string; lane?: 'fast' | 'slow'; expected_ms?: number | null; deadline_ms?: number | null; env?: Record<string, string>; hosts?: string[]; standIns?: string[]; references?: { path: string; sha256: string }[]; overlay?: Record<string, string>; variant?: Variant; key?: RunKey; stack?: StackWant; gate?: true; playtest?: CheckSpec }): Promise<string>;
  invalid(claim: string, commit: string, reason: string, outcome?: 'INVALID' | 'INCONCLUSIVE'): Promise<void>;
  stopRule(count: Counter): boolean;
  isAnswer(count: Counter): boolean;
  counterOf(session: string): Promise<Counter>;
  stopReply(meta: HookMeta, until: number, r: Routes, stepped: () => number): Promise<{ context?: string; block?: string; message?: string }>;
}

/** The memory capabilities consumed by another hub domain. */
export interface SessionMemoryPort {
  tasted: Map<string, Set<string>>;
  ruleState: Map<string, { given: CarriedBy; typed: Set<string>; full: boolean; editing: Map<string, RuleFileBefore[]> }>;
  firstPrompted: Set<string>;
  forget(session: string): void;
  judgeRules(): Promise<void>;
  tasteAt(session: string, cwd: string, said: string, starting: boolean): Promise<string | undefined>;
  lessons(): Promise<Lesson[]>;
  ruleStateOf(session: string): void;
  startRules(meta: HookMeta): Promise<Piece[] | undefined>;
  promptRules(meta: HookMeta): Promise<Piece[] | undefined>;
  ruleHook(meta: HookMeta): Promise<void>;
  syncRules(): Promise<Obj>;
  draftRules(): Promise<Obj>;
  removeRule(lesson: Lesson): Promise<Obj>;
  replayAddition(proposal: string, cwd: string, file: string, line: string, until: number): Promise<string>;
  sessionRules(params: Obj): Promise<Obj>;
  memoryAct(params: Obj, context: CallContext): Promise<Obj>;
  syncStanding(): Promise<void>;
  permissionsAnswered(ask: string, decision: string): boolean;
}

/** The transcripts capabilities consumed by another hub domain. */
export interface TranscriptsPort {
  cursors: Map<string, Cursor>;
  judge(session: Session): void;
  saveCursors(): void;
  writeCursors(): void;
  backfill(spec: Obj): Promise<number>;
}

/** The state capabilities consumed by another hub domain. */
export interface SessionStatePort {
  sessions: Map<string, Session>;
  live: Map<string, Live>;
  endedOrder: Set<string>;
  projects: Map<string, string>;
  sessionPeople: Map<string, string>;
  sessionMachines: Map<string, { machine: string; pid: number; cwd: string }>;
  sessionHosts: Map<string, string>;
  entered: Map<string, string>;
  tails: Map<string, UsageTail>;
  turnsStarted: Map<string, string>;
  acks: Map<string, { text: string; task: string | undefined }[]>;
  midTurn: Map<string, string[]>;
  onScreen: Map<string, string>;
  states: Map<string, string>;
  statesRead: boolean;
  stating: Promise<void> | undefined;
  rows: Map<string, Placed>;
  rowsFirst: boolean;
  versioned: Set<string>;
  miscalled: Set<string>;
  readings: Set<string>;
  parentArgs(meta: HookMeta): Promise<string>;
  liveOf(meta: HookMeta): Live;
  follow(drafts: Draft[], meta: HookMeta, verified: boolean): void;
  attention(session: string, agent: string, state: string): Promise<void>;
  asksYou(session: string): Promise<boolean>;
  goneSessions(): Promise<boolean>;
  sessionOver(session: Session): void;
  archivedThreads(): Promise<boolean>;
  appended(input: EventInput, session: string | undefined): void;
  stateSoon(): void;
  seeRow(id: string): Promise<Obj>;
  statesSettled(): Promise<void>;
  recordStates(): Promise<void>;
  jobShown(job: RunningJob, running: boolean): void;
  jobRowAppend(id: string, row: Row | null): void;
  quietDue(): Promise<void>;
  threadOf(session: Session, source: string | undefined): Promise<string>;
  childOf(session: Session, agent: string): Promise<void>;
  whose(meta: HookMeta, seq: string | undefined): Promise<{ job?: string; wait?: string; reading?: { job: string; text: string } }>;
  park(job: string): Promise<void>;
  startOf(pid: number, fresh?: boolean, host?: string): Promise<string | undefined>;
  head(session: string, cwd: string): Promise<{ sha: string; branch: string | null } | undefined>;
  verify(meta: HookMeta): Promise<boolean>;
  forgetEnded(): void;
  waiterHello(fd: number | undefined, session: string, at: number): Promise<{ session: string; parent?: { pid: number; start: string } } | { refused: string }>;
  waiterUnbound(session: string, parent: { pid: number; start: string } | undefined): { why: string; ended?: true } | undefined;
  mcpHello(fd: number | undefined, claimed: { pid: number; start: string } | undefined, paseo?: string, person?: string): Promise<{ session: string | null; parent?: { pid: number; start: string } }>;
  sessionRows(seen?: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  rowsSeen(role: string, detail: boolean): Promise<Obj>;
  renameSession(params: Obj): Promise<Obj>;
  whySeen(role: string, params: Obj): Promise<Obj>;
  sessionWindow(params: Obj): void;
  statusSeen(role: string): Promise<StatusRow[]>;
  seenBy(role: string): string;
  agentAbove(peer: CallContext['peer']): Promise<string | undefined>;
  notAnAgent(context: CallContext, method: string): Promise<void>;
}

/** The mcp capabilities consumed by another hub domain. */
export interface McpOperationsPort {
  stamps: Stamp[];
  forget(session: string): void;
  index: Promise<IndexFill | undefined>;
  mcpCall(params: Obj, context: CallContext): Promise<unknown>;
  agentConnection(session: string): Connection;
  checksOf(worktree: string): Map<string, { run: string; deadline?: unknown; type?: string; host?: string; changes?: unknown; runs?: unknown; accept?: unknown; min_tests?: unknown; memory_mb?: unknown }>;
  pinOf(worktree: string, question: string): Promise<Obj>;
  proposeRuleRemoval(session: string, repo: string, target: string, change: string): Promise<Obj>;
}

/** The control capabilities consumed by another hub domain. */
export interface HubControlPort {
  dispatch(method: string, params: Obj, context: CallContext): Promise<unknown>;
  notifierGone(): Promise<void>;
  health(role: string): Promise<Obj>;
  hubId(): string;
  trusted(method: string, params: Obj, context: CallContext, what: string, handle: string, revision: string): Promise<void>;
  answer(params: Obj, context: CallContext, channel?: { channel: string; proof: 'device' | 'account_link'; plan_hash: string | null }): Promise<Obj>;
  onSwitchedTree(claim: string): Promise<string | undefined>;
  didIt(handle: string, session: string, data: Obj): Promise<void>;
  raiseTask(session: string, agent: string, ask: Obj): Promise<void>;
  channelAsks(): Promise<ChannelAsk[]>;
  panelKits(id: string, unrun?: boolean): Promise<string | undefined>;
  job(args: Obj, caller: string | undefined, task?: string): Promise<Obj>;
  enteredProject(session: string, cwd: string): Promise<void>;
  leftProject(session: string): Promise<void>;
  keep(bytes: Uint8Array, source: string): Promise<string>;
  stored(put: PutResult, what: string): Promise<Evidence>;
  attach(session: string, args: Obj): Promise<Obj>;
  retain(): Promise<void>;
  forgeRepos(): Promise<string[]>;
  /** Your answer to a brief's card (#1342): true when it was one. */
  briefAnswered(delivery: Delivery): boolean;
  briefsDue(): Promise<boolean>;
}

/** The session-flag capabilities consumed by another hub domain (#2019). */
export interface SessionFlagsPort {
  unpushed(session: string, agent: string): Promise<void>;
  watchOnly(session: string | undefined, agent: string, cause: WatchCause, on: boolean, version?: string): Promise<void>;
  modelCalled(session: Session): (line: Obj) => Promise<void>;
}
