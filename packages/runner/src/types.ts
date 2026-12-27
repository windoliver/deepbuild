// The runner's public shapes (#159): a job DeepBuild runs on your own agent, headless, apart from your sessions.
import type { StopCause } from '@deepbuild/adapters';
import type { Asks } from '@deepbuild/asks';
import type { Ledger } from '@deepbuild/budget';
import type { RecordStore } from '@deepbuild/record';
import type { Grant, Launch, Supervisor } from '@deepbuild/supervisor';

export type Agent = 'claude-code' | 'codex' | 'pi';
/** draft: the drafting job; review: the review check's second model; read: wiki reads and reading by reference;
 *  smoke: an agent release's live smoke test, the one kind that may run a version its facts don't cover yet;
 *  acceptance: the blind acceptance job (#1328), which writes only its issue's test folder; work: a model turn of a job
 *  that repeats (#1527), in that job's workspace, the one folder it writes; difference: names requests to compare (#5165). */
export const JOB_KINDS = ['draft', 'review', 'read', 'smoke', 'acceptance', 'eval', 'work', 'difference'] as const;
export type JobKind = (typeof JOB_KINDS)[number];
/** A trusted eval orchestrates sandboxed replays, not an agent asked to judge itself. Never accepted over RPC. */
export type EvaluationWork = (context: {
  job: string; folder: string; env: Record<string, string>; signal: AbortSignal;
  /** Each model turn waits on that agent's account, including the judge's. */
  checkpoint(agent: Agent): Promise<void>;
  /** The replay's confined process, owned and reaped by the supervisor. */
  execute(launch: Launch, grant: Grant, prompt: string, deadline: number): Promise<unknown[]>;
  /** Probe/judge on the agent's ordinary isolated read-only launch, within this eval (no extra job). */
  read(agent: Agent, model: string, prompt: string, deadline: number): Promise<unknown[]>;
}) => Promise<string>;
export const INPUT_KINDS = ['issue', 'design', 'base', 'criterion'] as const;
/** One thing a blind job reads, by handle: an issue's body, a design document or a criterion by its SHA-256, or the base commit; or a difference job's result and reference. */
export interface JobInput { kind: (typeof INPUT_KINDS)[number] | 'result' | 'reference'; ref: string; sha256?: string }
/** A stdio MCP server, as Claude Code's mcpServers entries take it. */
export interface McpServer { command: string; args?: string[]; env?: Record<string, string> }
/** A sub-agent, as Claude Code's `--agents` entries take it. */
export interface Subagent { description: string; prompt: string; model: string }
export interface JobSpec {
  kind: JobKind;
  agent: Agent;
  /** On the agent's stdin, as given. */
  prompt: string;
  /** The model to launch; by default the facts' readOnlyJob launch's. */
  model?: string;
  /** The account it runs on; by default the one the agent records beside your sign-in. */
  account?: string;
  /** The issue it serves: what a budget's scope covers. */
  issue?: string;
  /** The task and claim waiting on it, which show BLOCKED while it waits. */
  task?: string;
  claim?: string;
  /** When it needs code: its folder is a checkout of this commit of this repo, and nothing else of it. */
  checkout?: { repo: string; commit: string };
  /** An acceptance job's inputs, exactly: its record lists them, and it reads nothing else. */
  inputs?: JobInput[];
  /** An acceptance job's one folder it writes, in its checkout: `tests/acceptance/<issue>`. */
  writes?: string;
  /** A work job's folder (#1527): a folder the hub made for it, an absolute path: a copy of the job's workspace, or its dry run's empty folder, and the one folder it writes. */
  workspace?: string;
  /** The only MCP servers it gets; their tools are allowed without asking. */
  mcp?: Record<string, McpServer>;
  /** Sub-agents it may hand work to, by name, each on its own model: Claude Code's `--agents`, with its Task tool. */
  subagents?: Record<string, Subagent>;
  /** What its MCP servers need besides its own folder: the programs they run from, and the sockets they reach. */
  grant?: { read?: string[]; sockets?: string[]; write?: string[] };
  /** Held through the supervisor while any of its processes runs. */
  leases?: { kind: string; key?: string }[];
  /** From its start; the deadline stops its group. */
  deadline_ms?: number;
  /** How long it may print nothing while the platform reports no CPU or disk use by it. */
  output_timeout_ms?: number;
}
/** The stop's closed set (agent.stop@2), as the adapters name it. */
export type { StopCause };
/** waiting: recorded, not started (`blocked` says on what); stopping: a stop sent and not yet confirmed;
 *  stopped: every process of it proven gone, without a final result; lost: found after a crash and reported, never run. */
export type JobState = 'waiting' | 'running' | 'stopping' | 'stopped' | 'finished' | 'refused' | 'lost';
export interface Blocked {
  status: 'BLOCKED';
  /** 'plan window', 'first reading', 'budget' or 'standing approval'. */
  cause: string;
  owner: 'you';
  since: number;
  /** The task and claim waiting on it. */
  on: string[];
  account?: string;
  ask?: string;
  /** What it waits on, in words. */
  why?: string;
}
export interface JobRecord {
  /** `run:<ULID>`: the job's run, as the supervisor and sandbox.denied name it. */
  job: string;
  kind: JobKind;
  agent: Agent;
  account: string | null;
  state: JobState;
  blocked?: Blocked;
  /** Why it never started, naming what refused it. */
  refused?: string;
  /** Its own folder under <root>/jobs/, kept after it ends. */
  folder: string;
  /** What it was given to read, when it is a blind job. */
  inputs?: JobInput[];
  /** The binary it resolved on the login shell's PATH, and its version. */
  binary?: { path: string; version: string };
  /** Recorded before the prompt is written. */
  pid?: number;
  pgid?: number;
  start?: string;
  /** The session ID read from its own output. */
  session?: string;
  /** The model that answered, from its output as the facts say: the one with the most output tokens in its usage, or 'unknown'. */
  model?: string;
  stop?: { cause: StopCause };
  usage?: { input: number; cached: number; output: number };
  cost_usd?: number;
  /** What was still running after its final result's grace, each `pid:<n>`. */
  lingered?: string[];
  /** The final result's text. */
  result?: string;
  /** Its run, in ms since the epoch on the real clock: from its process's start until every process of it is proven gone. */
  ran?: { from: number; to?: number };
}
/** A window snapshot an agent reported locally, in the agent's own shape: Claude Code's status line `rate_limits`
 *  (`five_hour`/`seven_day`: `used_percentage`, `resets_at` in Unix seconds); a Codex token event's `rate_limits`. */
export interface WindowReport { agent: Agent; account: string; rate_limits: unknown }
/** The planted wrong programs the acceptance tests select; tests only. */
export type Plant = 'records-launched-model' | 'checkout-of-session-head' | 'worktree-of-mirror' | 'widens-range-on-smoke' | 'first-model-listed'
  // #2650's: a runner that keeps every ended job with its output, and one that answers '' for an ended job still inside the bound.
  | 'churn-keeps-every-output' | 'empty-output-inside-bound'
  | 'utility-passes-tools' | 'utility-skips-scrub';
export interface UtilityModel { kind: 'http_chat' | 'http_messages' | 'local_http'; url: string; model: string; secret_handle?: string; max_tokens?: number; timeout_ms?: number }
export interface UtilityJob { task: 'title' | 'summary'; text: string; issue: string }
export type UtilityResult =
  | { status: 'done'; text: string; run?: string; usage?: { input: number; output: number } }
  | { status: 'BLOCKED'; cause: 'budget' | 'price'; run: string; ask?: string; why: string }
  | { status: 'failed'; run?: string; why: string };
export interface RunnerOptions {
  record: RecordStore;
  asks: Asks;
  supervisor: Supervisor;
  ledger: Ledger;
  /** The clock of records, windows, waits and daily counts; processes and graces run in real time. */
  now: () => number;
  /** The hub's root: jobs run in <root>/jobs/<run token>/. */
  root: string;
  /** The login shell's PATH that setup recorded. */
  loginPath: string;
  /** The hub's environment, which the allowlist filters; HOME is your sign-in home. */
  env: Readonly<Record<string, string | undefined>>;
  settings: { plan: { reserve_pct: number }; asks: { unblock: { deadline_ms: number } }; utility_model?: UtilityModel };
  /** A generic password from your login Keychain by service name, or undefined: where an agent keeps its sign-in
   * on macOS (Claude Code does), which a job's sandbox refuses. Read fresh for each job that bills your plan. */
  keychain?: (service: string) => Promise<string | undefined>;
  plant?: Plant;
}
export interface Runner {
  /** Records it, then starts it if it may; resolves once it is recorded and started, waiting or refused. */
  submit(spec: JobSpec, evaluate?: EvaluationWork): Promise<JobRecord>;
  /** Its end: finished, stopped, refused or lost. */
  wait(job: string): Promise<JobRecord>;
  /** deep.runner.run(job): submit, then wait. */
  run(spec: JobSpec): Promise<JobRecord>;
  status(job: string): Promise<JobRecord>;
  /** Every job the record holds, newest last: an ended job past the newest 64 as the record holds it (#2650). */
  list(): Promise<JobRecord[]>;
  /** The jobs held in memory, newest last: every live one and the newest 64 ended. What the hook path reads (#2650). */
  recent(): Promise<JobRecord[]>;
  /**
   * Of the jobs held in memory, newest last, only those whose session ID is `session` or whose folder is `cwd` or holds
   * it: what a hook's whose reads, with no copy of the other jobs (#2651).
   */
  near(session: string | undefined, cwd: string | undefined): Promise<JobRecord[]>;
  /** Stops its group; resolves with the job as it reads then. */
  cancel(job: string): Promise<JobRecord>;
  /** Its stdout, as the runner read it: '' for an ended job whose output is no longer kept (#2650). */
  output(job: string): Promise<string>;
  report(reading: WindowReport): Promise<void>;
  /** The newest reading of each account's 5-hour window, by account: used percent, reset and when it was read, by the clock. */
  /** Why the plan window of the account `agent` runs on in `home` keeps a drafting job waiting at your reserve (#322), or undefined. */
  atReserve(agent: Agent, home: string): string | undefined;
  planWindows(): Map<string, { used: number; resets: number | null; at: number }>;
  windowsOf(account: string): ReadonlyMap<string, { used: number; resets: number | null; at: number }> | undefined;
  /** The account `agent` is signed in to now, as its own sign-in records it under your home, or null (#1349). */
  account(agent: Agent): string | null;
  takesSubagents(agent: Agent): boolean;
  /** The most used of the live plan windows of the account `agent` signs into when started with `env`, in percent, or undefined with no reading (#1330's plan share). */
  windowUsed(agent: Agent, env: Record<string, string | undefined>): number | undefined;
  windowFreeAt(agent: Agent, env: Record<string, string | undefined>, share: number): number | null;
  utility(job: UtilityJob): Promise<UtilityResult>;
  /** Re-reads the clock, windows, answers and budgets, and starts what may start. */
  tick(): Promise<void>;
  close(): Promise<void>;
}
