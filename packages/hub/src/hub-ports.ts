import { type Delivery } from '@deepbuild/asks';
import { Answers, type Answer } from './answers.js';
import { type HookMeta, type PayloadDrifts } from './wire.js';
import type { WatchCause } from './watch.js';
import type { CallContext, Cursor, Live, Routes, Session, Stamp } from './session-types.js';
import { type Obj } from "./hub-shared.js";
import { type Reach } from './could-do.js';
import { type RunKey } from './gate-runner.js';
import type { Variant } from './variants.js';
import { type ClaimState } from './verdict-chat.js';
import type { CheckSpec } from '@deepbuild/conformance';
import { type StackWant } from './stacks.js';
import { type Lesson } from './memory.js';
import { type StatusRow } from './status.js';
import { type Placed } from './rows.js';

/** The delivery capabilities consumed by another hub domain. */
export interface AnswerDeliveryPort {
  switches: Map<string, { session: string; commits: string[] }>;
  settling: Map<string, Set<() => void>>;
  routes: Map<string, Routes>;
  handed: Map<string, { session: string; at: number; timer: NodeJS.Timeout; via: 'wake' | 'next_prompt' | 'stop_hold'; hook?: string }>;
  answers: Answers;
  binds: Map<string, string>;
  answerWaiting: Set<string>;
  askWaits: Map<string, string>;
  waiting: Map<string, Set<() => void>>;
  later(session: string, cwd: string, text: string): void;
  promiseCarried(session: string, via: 'next_prompt' | 'stop_hold', prompt?: string): Promise<string | undefined>;
  forget(session: string): void;
  note(params: Obj, person?: string): Promise<Obj>;
  cap(agent: string): number;
  deliver(rows: Answer[], via: 'next_prompt' | 'stop_hold', hook?: { session: string; id: string }): Promise<string | undefined>;
  offer(session: string): void;
  unwoken(session: string, ask: string, prompt?: string): Promise<void>;
  waitAnswer(params: Obj, context: CallContext): Promise<Obj>;
  placed(params: Obj, context: CallContext): Promise<Obj>;
  stopWaiting(context: CallContext): Obj;
  sendBack(params: Obj): Obj;
  openOffers(): Promise<Obj[]>;
  saveOffered(params: Obj, context: CallContext): Promise<Obj>;
  readonly releases: boolean;
}

/** The judging capabilities consumed by another hub domain. */
export interface StopJudgingPort {
  lastMessage: Map<string, string>;
  lanes: Map<string, Promise<{ fast: string[]; slow: string[]; snapshot: string; readyAt: number; budgetCost?: string[]; changed?: boolean; findings: string[] }>>;
  claimRequirements: Map<string, Map<string, { id: string; text: string }>>;
  verdictWrites: Map<string, Promise<void>>;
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
  judgedLine(live: Live): Promise<string>;
  landedLine(session: string): Promise<string | undefined>;
  openedPr(session: string, agent: string, url: string): Promise<void>;
  prOf(session: string | null): Promise<string | undefined>;
  testVerdict(params: Obj): Promise<Obj>;
  ranFor(session: string, claim: string): Promise<void>;
  projectTrusted(cwd: string): Promise<boolean>;
  runEnded(run: string): Promise<string>;
  letGo(session: string): void;
  keeps(claim: string): boolean;
  readonly kept: ReadonlyMap<string, { laned: boolean }>;
  forget(session: string): void;
  runApproved(r: { claim: string; check: string; approved: string | null; command: string; commit: string; cwd: string; lane?: 'fast' | 'slow'; expected_ms?: number | null; deadline_ms?: number | null; env?: Record<string, string>; hosts?: string[]; standIns?: string[]; references?: { path: string; sha256: string }[]; overlay?: Record<string, string>; variant?: Variant; key?: RunKey; stack?: StackWant; gate?: true; playtest?: CheckSpec; wanted?: () => Promise<boolean> }): Promise<string>;
}

/** The memory capabilities consumed by another hub domain. */
export interface SessionMemoryPort {
  forget(session: string): void;
  lessons(): Promise<Lesson[]>;
  syncRules(): Promise<Obj>;
  draftRules(): Promise<Obj>;
  replayAddition(proposal: string, cwd: string, file: string, line: string, until: number): Promise<string>;
  sessionRules(params: Obj): Promise<Obj>;
  memoryAct(params: Obj, context: CallContext): Promise<Obj>;
  syncStanding(): Promise<void>;
  permissionsAnswered(ask: string, decision: string): boolean;
}

/** The transcripts capabilities consumed by another hub domain. */
export interface TranscriptsPort {
  cursors: Map<string, Cursor>;
  saveCursors(): void;
  writeCursors(): void;
  backfill(spec: Obj): Promise<number>;
}

/** The state capabilities consumed by another hub domain. */
export interface SessionStatePort {
  sessions: Map<string, Session>;
  live: Map<string, Live>;
  projects: Map<string, string>;
  sessionPeople: Map<string, string>;
  sessionMachines: Map<string, { machine: string; pid: number; cwd: string }>;
  sessionHosts: Map<string, string>;
  entered: Map<string, string>;
  turnsStarted: Map<string, string>;
  acks: Map<string, { text: string; task: string | undefined }[]>;
  midTurn: Map<string, string[]>;
  onScreen: Map<string, string>;
  states: Map<string, string>;
  rows: Map<string, Placed>;
  versioned: Set<string>;
  drifts: PayloadDrifts;
  liveOf(meta: HookMeta): Live;
  attention(session: string, agent: string, state: string): Promise<void>;
  seeRow(id: string): Promise<Obj>;
  statesSettled(): Promise<void>;
  startOf(pid: number, fresh?: boolean, host?: string): Promise<string | undefined>;
  head(session: string, cwd: string): Promise<{ sha: string; branch: string | null } | undefined>;
  waiterUnbound(session: string, parent: { pid: number; start: string } | undefined): { why: string; ended?: true } | undefined;
  sessionRows(seen?: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  rowsSeen(role: string, detail: boolean): Promise<Obj>;
  renameSession(params: Obj): Promise<Obj>;
  whySeen(role: string, params: Obj): Promise<Obj>;
  sessionWindow(params: Obj): void;
  statusSeen(role: string): Promise<StatusRow[]>;
  seenBy(role: string): string;
  agentAbove(peer: CallContext['peer']): Promise<string | undefined>;
  notAnAgent(context: CallContext, method: string): Promise<void>;
  provePeer(context: CallContext, method: string): Promise<string | undefined>;
}

/** The mcp capabilities consumed by another hub domain. */
export interface McpOperationsPort {
  stamps: Stamp[];
  forget(session: string): void;
  checksOf(worktree: string): Map<string, { run: string; deadline?: unknown; type?: string; host?: string; changes?: unknown; runs?: unknown; accept?: unknown; min_tests?: unknown; memory_mb?: unknown }>;
  pinOf(worktree: string, question: string): Promise<Obj>;
  proposeRuleRemoval(session: string, repo: string, target: string, change: string): Promise<Obj>;
}

/** The control capabilities consumed by another hub domain. */
export interface HubControlPort {
  trusted(method: string, params: Obj, context: CallContext, what: string, handle: string, revision: string): Promise<void>;
  onSwitchedTree(claim: string): Promise<string | undefined>;
  job(args: Obj, caller: string | undefined, task?: string): Promise<Obj>;
  attach(session: string, args: Obj): Promise<Obj>;
  /** Your answer to a brief's card (#1342): true when it was one. */
  briefAnswered(delivery: Delivery): boolean;
}

/** The session-flag capabilities consumed by another hub domain (#2019). */
export interface SessionFlagsPort {
  unpushed(session: string, agent: string): Promise<void>;
  watchOnly(session: string | undefined, agent: string, cause: WatchCause, on: boolean, version?: string, field?: string): Promise<void>;
  modelCalled(session: Session): (line: Obj) => Promise<void>;
}
