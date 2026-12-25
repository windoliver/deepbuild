// The one state reading (#992): each session's state from the record's tables, which the core records as
// `session.state` and builds the list's rows from (rows.ts, #1463), and each session's detail deep status shows under
// its row: a session whose turn finished, that turn's tool calls, failures and commits (#668), and a session with a
// claim, its newest claim's line, the one its chat showed (#669). `deep numbers` reads the hub's readings.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { ADAPTERS, FOREIGN } from '@deepbuild/adapters';
import { factsFiles, readFacts } from '@deepbuild/adapters/unchecked';
import { clockTime, codeWords } from '@deepbuild/contracts';
import { billingMode } from '@deepbuild/readings';
import { MODE_CODES, NOTED, readingCode, type ReadingCode } from './reading-codes.js';
import { shadowedBy, topLevel } from './claude-settings.js';
import { call, notAnswered } from './client.js';
import { rowReadings } from './codex-loops.js';
import { numbersLines } from './numbers-port.js';
import { hubControl } from './paths.js';
import { activePlant } from './plant.js';
import { elapsed } from './promises.js';
import { say } from './row-sentences.js';
import { resumeCommand, wakesIdle } from './socket-adapters.js';
import { majorsApart, outsideContract, startOf } from './wire.js';
import { claimState } from './verdict-chat.js';
import { visible } from './visible.js';
import { watched, watchWords, type Watch } from './watch.js';
import { ROUNDS, verdictLine } from '@deepbuild/verdicts';

/** The words a session's state reads as (design: States people see); the table below gives their order. */
type State = 'needs you' | 'stuck' | 'flagged' | 'sent back' | 'BLOCKED' | 'INVALID' | 'INCONCLUSIVE' | 'stale' | 'says done' | 'working' | 'queued' | 'PASS' | 'finished' | 'quiet';
/** A session's row; a finished one carries what its last turn did: each tool call, then each commit by SHA. */
export interface StatusRow { id: string; repo: string; agent: string; state: State; why: string; note?: string; verdict?: string; calls?: string[]; commits?: string[]; readings?: string[]; turn?: { calls: number; failed: number } }
/** A session with no hook for this long reads quiet, unless an ask, a block or its newest claim says more. */
const QUIET_MS = 24 * 3_600_000;
/**
 * How long a session waiting on you may go with no hook before it reads quiet (#992): a prompt still showing keeps
 * needing you this long, while one you denied with Esc says so in no hook, only in the transcript, which the hub reads
 * each 30 s while it watches the session. A hub started since reads the same from the record.
 */
export const WAITING_QUIET_MS = 300_000;
/** A Claude Code session's five-hour window where the repo's own status line shadows the forwarder (#1296). */
export const UNREAD_WINDOW = '5 h · unknown:';
/** What a session's row says of the MCP servers and skills it loaded (#148): the older set after a sync, until its own evidence shows the current one. */
export { NEWER_SET, OLDER_SET } from './reading-codes.js';
/** A stop's cause in words, from the one list every view reads (#2029); a cause the list doesn't know reads as unknown's. */
const causeWords = (cause: string): string => codeWords('stop.cause', cause) ?? codeWords('stop.cause', 'unknown')!;
/** The most tool calls a finished turn lists; the rest are counted on one line. */
const CALLS_SHOWN = 20;

/**
 * Why a session is in its state: one of a closed set, so a surface that draws the state from the record (the app's
 * sidebar, from `session.state`) says the same as this listing.
 */
type Cause = 'ask' | 'gone' | 'waiting' | 'words' | 'stuck' | 'promised' | 'failed' | 'sent_back' | 'blocked' | 'invalid' | 'inconclusive' | 'stale' | 'says_done' | 'working' | 'queued' | 'pass' | 'interrupted' | 'finished' | 'quiet';
/** A record fact a reading read (#2018): the event's kind, its time and its place in the log. */
export interface Fact { kind: string; ts: number; log_pos: number }
/** A row of the table above the one that matched, with the fact it lacked. */
interface Lacked { rule: string; state: State; fact: string }
/** A session's state as the record reads it, with why. */
/** `plain` is `why` with no age in it and `since` the time it counts from, so a row built from it changes only with its state (#1463). */
/**
 * `rule` is the row of the state table that matched, `facts` each record fact that row read, `lacked` each higher row
 * with the fact it lacked, and `waits_on` whom the session waits for (#2018): one function picks the state and says why.
 */
/**
 * `until` is when the clock alone ends this state (#2646): only a row of the table whose test reads the clock gives
 * one, and no other session's state changes with no event of its own, so the minute pass reads a session again once
 * its `until` has passed and reads no other.
 */
export interface Reading { id: string; project_id: string | null; agent: string | null; worktree: string | null; /** The host a session on another machine runs on (#999). */ host?: string; state: State; cause: Cause; rule: string; why: string; plain: string; since: number | null; waits_on: string | null; facts: Fact[]; lacked: Lacked[]; note?: string; flag?: Flag; until?: number }

/** The one flag a row shows beside its word (#2019), never a state: the first of FLAGS that applies. */
type FlagCode = 'interrupted' | 'retrying' | 'repeating' | 'watch-only' | 'unpushed';
/**
 * A flag from record facts: `text`, the one line its slot shows, with no age in it (a reader says how long from
 * since), its fix and the facts it read; and what each flag names: an interrupted session's last call and when it can
 * pick up (`doing`, `until`), a retry's cause and count, a repeat's command and count.
 */
export interface Flag { code: FlagCode; text: string; since: number | null; fix?: string; doing?: string; until?: number; cause?: string; count?: number; command?: string; facts: Fact[] }
/** One tool call's end as its tool.after recorded it: what ran, how it ended, and its error's signature (#2019). */
export interface Call { kind: string; command: string | null; server: string | null; tool: string | null; args: string | null; outcome: string; exit_code: number | null; signature: string | null; at: Fact }

/** A session's newest claim as the record holds it: its verdict in force, or the stale one, and what it leaves open. */
interface Claim { made: Fact; outcome: string | null; judged?: Fact; stale?: Fact; sent?: Fact; round: number | null; owner: string | null; evidence: string | null; untasked?: string; unasked?: true; landed?: number }
/**
 * What the record holds of one session, each value with the event it was read from: everything `decide` reads, so a
 * state and its why come from the same facts (#2018).
 */
export interface SessionFacts {
  id: string; project_id: string | null; agent: string | null; worktree: string | null;
  /** Its status as its hooks and the core last said it, the event that set it, and its newest stop's cause. */
  status: string; statusBy?: Fact; stopCause: string | null; stopOwner?: string;
  /** When it was last seen, and the event that was. */
  last_seen: number | null; seenBy?: Fact;
  /** Its open asks: how many, the oldest's time, and each one's creation. */
  asks?: { n: number; since: number | null; facts: Fact[] };
  /** Its process gone, with no start since. */
  gone?: Fact;
  /** An answer of yours whose delivery into it stalled or timed out. */
  words?: { outcome: string; at?: Fact };
  /** The newest reading that says its holds don't apply, and the one that says its hooks can't run. */
  note?: string; cantRun?: Fact;
  promised?: { due: number; quote: string; at?: Fact };
  /** It waits on its monitor (#997); a turn of it you interrupted, with no prompt since (#39). */
  watching?: { text: string; at?: Fact };
  interrupted?: Fact;
  /** Its newest stop of its own, and when the limit that stopped it resets, where its stop names that (#2019). */
  stopped?: Fact; resets?: number;
  claim?: Claim;
  /** A task of its thread it hasn't started. */
  queued?: Fact;
  /** What its turn last ran, from its newest tool call since its prompt: read for a session stopped or gone (#2019). */
  doing?: { call: Call; at: Fact };
  closed?: Fact;
  /** Its model call's retries since the turn's newest reply, call, prompt or stop (#2019). */
  retries?: { cause: string; attempt: number; max: number | null; first: number; at: Fact[] };
  /** Its turn's tool calls, newest first, while it works (#2019). */
  calls?: Call[];
  /** Why its holds only watch, `deep off` first (#2019). */
  watch?: Watch;
  /** Its commits no remote branch holds (#2019). */
  unpushed?: { commits: number; branch: string | null; at: Fact };
  /** The host it runs on, that host's link going down with no return since, and its deep-hook a contract major apart from the hub, in words that name both (#999). */
  host?: string; linkDown?: Fact; skew?: string;
}

/** What a row of the table gives a session it matches. */
interface Hit { why: string; plain?: string; since: number | null; waits_on: string | null; facts: (Fact | undefined)[]; until?: number }
/** A row of the state table: its name, the word and reason it gives, what a session it doesn't match lacks, and its test. */
interface Rule { rule: string; state: State; cause: Cause; lacks: string; match(f: SessionFacts, now: number): Hit | undefined }

const ago = (ms: number | null, now: number): string => (ms === null ? 'a while' : elapsed(now - ms));
const recent = (f: SessionFacts, now: number): boolean => now - (f.last_seen ?? 0) <= QUIET_MS;
/** Until when a row that tests `recent` holds. */
const recentUntil = (f: SessionFacts): number => (f.last_seen ?? 0) + QUIET_MS;
/** Its agent's process gone while a turn was under way: one that stopped, failed or got stuck first had ended its turn. */
const goneMidTurn = (f: SessionFacts): boolean => f.gone !== undefined && !['finished', 'failed', 'stuck'].includes(f.status);
/** A row for a claim's verdict: the session's newest claim, judged `outcome` by a verdict still in force. */
const judged = (rule: string, state: State, cause: Cause, outcome: string, hit: (c: Claim) => Pick<Hit, 'why' | 'waits_on'>): Rule => ({
  rule, state, cause, lacks: `its newest claim has no ${outcome} in force`,
  match: (f) => (f.claim && !f.claim.stale && f.claim.outcome === outcome ? { ...hit(f.claim), since: f.claim.made.ts, facts: [f.claim.made, f.claim.judged] } : undefined),
});
/** A verdict that isn't PASS or FAIL names who can clear it and the evidence it leaves open, never the bare word. */
const waitsFor = (c: Claim): Pick<Hit, 'why' | 'waits_on'> => ({ why: c.owner === null ? (c.evidence === null ? say('waits_for_you_no_evidence') : say('waits_for_you', c.evidence)) : c.evidence === null ? say('waits_for_no_evidence', c.owner) : say('waits_for', c.owner, c.evidence), waits_on: c.owner ?? 'you' });

/**
 * The one ordered state table (#2018; design: States people see): a session's state on every surface is the first row
 * that matches what the record holds of it, in the words' order: needs you, stuck, flagged, sent back, BLOCKED,
 * INVALID, INCONCLUSIVE, stale, says done, working, queued, PASS, finished, quiet. A word has a row for each fact
 * that gives it. The last row matches every session, so each reads exactly one state.
 */
const TABLE: readonly Rule[] = [
  { rule: 'ask', state: 'needs you', cause: 'ask', lacks: 'no open ask',
    match: (f, now) => { const open = f.asks?.n ? (f.asks.n === 1 ? say('an_ask_open') : say('asks_open', f.asks.n)) : undefined; return open ? { why: `${open} for ${ago(f.asks!.since, now)}`, plain: open, since: f.asks!.since, waits_on: 'you', facts: f.asks!.facts } : undefined; } },
  // A prompt its agent shows, unless the agent's process is gone mid-turn: no one is left to answer it then (#992).
  // The planted wrong reading checks a permission prompt before a process gone.
  { rule: 'waiting', state: 'needs you', cause: 'waiting', lacks: 'no permission prompt showing',
    match: (f, now) => (f.status === 'waiting' && now - (f.last_seen ?? 0) <= WAITING_QUIET_MS && (!goneMidTurn(f) || activePlant() === 'waiting-first') ? { why: say('permission_prompt'), since: f.last_seen, waits_on: 'you', facts: [f.statusBy], until: (f.last_seen ?? 0) + WAITING_QUIET_MS } : undefined) },
  { rule: 'words', state: 'needs you', cause: 'words', lacks: 'no words of yours whose delivery stalled or timed out',
    match: (f) => (f.words && !goneMidTurn(f) ? { why: f.words.outcome === 'timed_out' ? say('words_timed_out') : say('words_stalled'), since: f.words.at?.ts ?? f.last_seen, waits_on: 'you', facts: [f.words.at] } : undefined) },
  // A session whose hooks can't run sends no hook to say so (#993): stuck, never folded away as quiet.
  { rule: 'hooks', state: 'stuck', cause: 'stuck', lacks: 'its hooks can run',
    match: (f) => (f.cantRun && !goneMidTurn(f) ? { why: say('hooks_cant_run'), since: f.last_seen, waits_on: 'you', facts: [f.cantRun] } : undefined) },
  { rule: 'stuck', state: 'stuck', cause: 'stuck', lacks: 'no stop blocked on you or a service',
    match: (f) => (f.status === 'stuck' ? { why: f.stopCause ? say('blocked_on_cause', causeWords(f.stopCause === 'timed_out' && f.stopOwner === 'you' ? 'offline' : f.stopCause)) : say('blocked_on'), since: f.last_seen, waits_on: 'you', facts: [f.statusBy] } : undefined) },
  { rule: 'gone', state: 'flagged', cause: 'gone', lacks: 'no process gone mid-turn',
    match: (f) => (goneMidTurn(f) ? { why: say('process_gone'), since: f.last_seen, waits_on: 'you', facts: [f.gone, f.statusBy] } : undefined) },
  { rule: 'promised', state: 'flagged', cause: 'promised', lacks: 'no promised check due',
    match: (f) => (f.promised ? { why: `a promised check is due since ${clockTime(f.promised.due)}, waiting for its next prompt or stop: "${f.promised.quote}"`, plain: say('promised_due', f.promised.quote), since: f.promised.due, waits_on: 'agent', facts: [f.promised.at] } : undefined) },
  { rule: 'failed', state: 'flagged', cause: 'failed', lacks: 'no turn ended failed',
    match: (f) => (f.status === 'failed' ? { why: f.stopCause ? say('turn_failed_cause', causeWords(f.stopCause)) : say('turn_failed'), since: f.last_seen, waits_on: 'you', facts: [f.statusBy] } : undefined) },
  // A watch-only session's stop wasn't held, so a FAIL sent nothing back: it reads sent back only once a send-back
  // reached it (#2019). The planted wrong program reads sent back from the verdict alone.
  ((r: Rule): Rule => ({ ...r, lacks: `${r.lacks}, sent back to it`, match: (f, now) => (f.watch && !f.claim?.sent && activePlant() !== 'sent-back-without-hold' ? undefined : r.match(f, now)) }))(
    judged('sent_back', 'sent back', 'sent_back', 'FAIL', (c) => ({ why: say('sent_back_round', Math.max(1, c.round ?? 1), ROUNDS), waits_on: 'agent' }))),
  judged('blocked', 'BLOCKED', 'blocked', 'BLOCKED', waitsFor),
  judged('invalid', 'INVALID', 'invalid', 'INVALID', waitsFor),
  judged('inconclusive', 'INCONCLUSIVE', 'inconclusive', 'INCONCLUSIVE', waitsFor),
  { rule: 'stale', state: 'stale', cause: 'stale', lacks: 'no verdict on a commit that has moved',
    match: (f) => (f.claim?.stale ? { why: say('moved_commit'), since: f.claim.made.ts, waits_on: 'agent', facts: [f.claim.made, f.claim.judged, f.claim.stale] } : undefined) },
  { rule: 'says_done_unasked', state: 'says done', cause: 'says_done', lacks: 'no claim for a request that opened no task',
    match: (f) => (f.claim?.outcome === null && f.claim.unasked ? { why: say('says_done_unasked'), since: f.claim.made.ts, waits_on: null, facts: [f.claim.made] } : undefined) },
  { rule: 'says_done', state: 'says done', cause: 'says_done', lacks: 'no claim still waiting for its verdict',
    match: (f) => (f.claim && f.claim.outcome === null ? { why: f.claim.untasked ? say('says_done_no_task', f.claim.untasked) : say('says_done'), since: f.claim.made.ts, waits_on: f.claim.untasked ? 'agent' : 'its checks', facts: [f.claim.made] } : undefined) },
  // A session waiting on its monitor (#997) is still at work.
  { rule: 'monitor', state: 'working', cause: 'working', lacks: 'no monitor it waits on',
    match: (f, now) => (f.status === 'finished' && f.watching && recent(f, now) ? { why: f.watching.text, since: f.last_seen, waits_on: 'agent', facts: [f.watching.at, f.statusBy], until: recentUntil(f) } : undefined) },
  { rule: 'working', state: 'working', cause: 'working', lacks: 'no turn in progress',
    match: (f, now) => (f.status === 'working' && recent(f, now) ? { why: `last seen ${ago(f.last_seen, now)} ago`, plain: say('at_work'), since: f.last_seen, waits_on: 'agent', facts: [f.statusBy, f.seenBy], until: recentUntil(f) } : undefined) },
  // A session no hook has moved yet, with no task waiting for it: it started, and reads at work as it always has.
  { rule: 'started', state: 'working', cause: 'working', lacks: 'no start in the last day',
    match: (f, now) => (f.status === 'running' && !f.queued && recent(f, now) ? { why: `last seen ${ago(f.last_seen, now)} ago`, plain: say('at_work'), since: f.last_seen, waits_on: 'agent', facts: [f.seenBy], until: recentUntil(f) } : undefined) },
  { rule: 'queued', state: 'queued', cause: 'queued', lacks: 'no task it hasn\'t started',
    match: (f, now) => (f.queued && f.status === 'running' && recent(f, now) ? { why: say('task_queued'), since: f.queued.ts, waits_on: 'agent', facts: [f.queued], until: recentUntil(f) } : undefined) },
  { rule: 'pass', state: 'PASS', cause: 'pass', lacks: 'its newest claim has no PASS in force',
    match: (f) => (f.claim && !f.claim.stale && f.claim.outcome === 'PASS' ? { why: f.claim.landed === undefined ? say('claim_passed') : say('claim_landed', f.claim.landed), since: f.claim.made.ts, waits_on: null, facts: [f.claim.made, f.claim.judged] } : undefined) },
  { rule: 'interrupted', state: 'finished', cause: 'interrupted', lacks: 'no turn you interrupted',
    match: (f, now) => (f.status === 'finished' && f.interrupted && recent(f, now) ? { why: `${say('turn_interrupted')} ${ago(f.last_seen, now)} ago`, plain: say('turn_interrupted'), since: f.last_seen, waits_on: 'you', facts: [f.interrupted, f.statusBy], until: recentUntil(f) } : undefined) },
  { rule: 'finished', state: 'finished', cause: 'finished', lacks: 'no turn stopped in the last day with nothing to judge',
    match: (f, now) => { const at = f.stopped?.ts ?? f.last_seen; return f.status === 'finished' && recent(f, now) ? { why: `${say('turn_stopped')} ${ago(at, now)} ago`, plain: say('turn_stopped'), since: at, waits_on: 'you', facts: [f.stopped ?? f.statusBy, f.seenBy], until: recentUntil(f) } : undefined; } },
  // Whatever is left: its hooks said unknown, a prompt it showed went unanswered, or no hook came in a day.
  // A session on a host whose link is down (#999): its hooks spool there, so nothing says what it does now.
  { rule: 'quiet', state: 'quiet', cause: 'quiet', lacks: '',
    match: (f, now) => (f.linkDown ? { why: `the link to ${f.host ?? 'its host'} is down since ${clockTime(f.linkDown.ts)}, so its hooks spool there`, plain: f.host ? say('link_down', f.host) : say('link_down_host'), since: f.linkDown.ts, waits_on: 'agent', facts: [f.linkDown, f.statusBy] }
      : { why: `last seen ${ago(f.last_seen, now)} ago`, plain: say('no_hook_since'), since: f.last_seen, waits_on: 'agent', facts: [f.seenBy, f.statusBy] }) },
];
/** The words in the table's order (#2018): every surface and `--why` name the rows above a state by these. */
export const WORDS: readonly State[] = [...new Set(TABLE.map((r) => r.state))];

/** How many alike failures in a row read repeating (#2019). */
export const REPEATS = 3;
/** The stop causes a usage limit gives (#85). */
const LIMITS = new Set(['rate_limited', 'plan_window_spent']);
/** The statuses of a session at work, whose turn hasn't stopped. */
const AT_WORK = new Set(['working', 'waiting', 'running']);
/** A retry's cause in a few words. */
const REFUSED: Record<string, string> = { overloaded: 'overloaded', rate_limited: 'rate-limited', server_error: 'a server error', connection: 'a lost connection' };
/** What a call ran: its shell command, or its MCP server and tool; quoted for a line. */
const what = (c: Pick<Call, 'kind' | 'command' | 'server' | 'tool'>): string => c.command ?? (c.server && c.tool ? `${c.server} ${c.tool}` : `a ${c.kind} call`);
const ran = (c: Pick<Call, 'kind' | 'command' | 'server' | 'tool'>): string => (c.command || (c.server && c.tool) ? `\`${what(c)}\`` : what(c));

/**
 * The run of alike failed calls that ends a turn's calls (newest first), #2019: the same shell command, or the same MCP
 * tool with arguments of the same hash, each failed with the same exit code and error signature. A call of another
 * kind, one that differs or one that passed ends the run. The planted wrong program keys the run on the command alone.
 */
export function repeatOf(calls: readonly Call[]): { what: string; key: string; count: number; since: number; facts: Fact[]; first: Call } | undefined {
  const keyOf = (c: Call): string | undefined => (c.outcome !== 'failed' ? undefined : c.kind === 'shell' && c.command ? `shell\0${c.command}` : c.server && c.tool && c.args ? `mcp\0${c.server}\0${c.tool}\0${c.args}` : undefined);
  const [last] = calls;
  const key = last && keyOf(last);
  if (!last || !key) return undefined;
  const alone = activePlant() === 'repeat-by-command';
  const same = (c: Call): boolean => (alone ? c.command === last.command && c.kind === last.kind : keyOf(c) === key && c.exit_code === last.exit_code && c.signature === last.signature);
  let n = 0;
  while (n < calls.length && same(calls[n]!)) n += 1;
  const run = calls.slice(0, n);
  return { what: what(last), key: `${key}\0${last.exit_code}\0${last.signature}`, count: n, since: run.at(-1)!.at.ts, facts: run.map((c) => c.at).reverse(), first: run.at(-1)! };
}

/**
 * The flags a row can carry beside its word (#2019), in the order the first that applies is shown: a session a usage
 * limit stopped or whose process exited mid-turn, one whose agent retries a model call, one whose turn repeats a
 * failing call, one whose holds only watch, and one that stopped with commits no remote branch holds. None is a
 * state: the word stays the table's, so a repeating session reads working, and none raises an ask or a notice.
 */
const FLAGS: readonly { code: FlagCode; match(f: SessionFacts, state: State): Omit<Flag, 'code' | 'facts'> & { facts: (Fact | undefined)[] } | undefined }[] = [
  { code: 'interrupted', match: (f) => {
    const doing = f.doing ? { doing: what(f.doing.call) } : {};
    const during = f.doing && ran(f.doing.call);
    const resumed = (): string => {
      const resume = f.agent ? resumeCommand(f.agent, f.id) : undefined;
      return resume ? say('process_exited_resume', `\`${resume}\``) : say('process_exited_fix');
    };
    // A usage limit is its newest stop's cause, whatever the stop's outcome, until it works again.
    if (f.stopped && LIMITS.has(f.stopCause ?? '') && !AT_WORK.has(f.status)) {
      return f.resets
        ? { text: during ? say('limit_resets_during', during, clockTime(f.resets)) : say('limit_resets', clockTime(f.resets)), since: f.stopped.ts, fix: f.closed ? resumed() : wakesIdle(f.agent ?? undefined) && (!f.watch || f.watch.cause === 'checks') ? say('limit_resets_fix', clockTime(f.resets)) : say('limit_resets_prompt', clockTime(f.resets)), ...doing, until: f.resets, facts: [f.stopped, f.doing?.at, f.closed] }
        : { text: during ? say('limit_stopped_during', during) : say('limit_stopped'), since: f.stopped.ts, fix: f.closed ? resumed() : say('limit_stopped_fix'), ...doing, facts: [f.stopped, f.doing?.at, f.closed] };
    }
    if (!goneMidTurn(f)) return undefined;
    return { text: during ? say('process_exited_during', during) : say('process_exited'), since: f.gone!.ts, fix: resumed(), ...doing, facts: [f.gone, f.doing?.at] };
  } },
  // The planted wrong program never reads a retry, so the row reads working through them.
  { code: 'retrying', match: (f) => {
    const cause = f.retries && (REFUSED[f.retries.cause] ?? 'with an error');
    return f.retries && cause && activePlant() !== 'retry-reads-working'
      ? { text: f.retries.max ? say('model_retry_of', cause, f.retries.attempt, f.retries.max) : say('model_retry', cause, f.retries.attempt), since: f.retries.first, cause, count: f.retries.attempt, facts: f.retries.at }
      : undefined;
  } },
  { code: 'repeating', match: (f, state) => {
    const run = state === 'working' ? repeatOf(f.calls ?? []) : undefined;
    return run && run.count >= REPEATS ? { text: run.first.exit_code !== null ? say('call_repeats_exit', ran(run.first), run.count, run.first.exit_code) : say('call_repeats', ran(run.first), run.count), since: run.since, fix: say('call_repeats_fix'), command: run.what, count: run.count, facts: run.facts } : undefined;
  } },
  { code: 'watch-only', match: (f, state) => {
    if (!f.watch || state === 'quiet') return undefined;
    const { why, fix } = watchWords(f.watch, f.agent);
    return { text: why, since: f.watch.at.ts, fix, facts: [f.watch.at] };
  } },
  { code: 'unpushed', match: (f) => (f.unpushed && f.unpushed.commits > 0 && !AT_WORK.has(f.status)
    ? { text: f.unpushed.commits === 1 ? (f.unpushed.branch ? say('unpushed_one_on', f.unpushed.branch) : say('unpushed_one')) : f.unpushed.branch ? say('unpushed_many_on', f.unpushed.commits, f.unpushed.branch) : say('unpushed_many', f.unpushed.commits), since: f.unpushed.at.ts, fix: say('unpushed_fix'), facts: [f.unpushed.at] }
    : undefined) },
];
/** A session's one flag, the first that applies, from the same facts as its state. */
function flagOf(f: SessionFacts, state: State): Flag | undefined {
  for (const rule of FLAGS) {
    const hit = rule.match(f, state);
    if (hit) return { ...hit, code: rule.code, facts: hit.facts.filter((x): x is Fact => x !== undefined) };
  }
  return undefined;
}

/**
 * The state of one session, from its facts alone: the first row of the table that matches, with each fact that row
 * read and, for each row above it, the fact it lacked (#2018). The same call gives the word and the why, so no
 * surface reads why a second way.
 */
export function decide(f: SessionFacts, now: number): Reading {
  const lacked: Lacked[] = [];
  for (const row of TABLE) {
    const hit = row.match(f, now);
    if (!hit) { lacked.push({ rule: row.rule, state: row.state, fact: row.lacks }); continue; }
    const facts = hit.facts.filter((x): x is Fact => x !== undefined).filter((x, i, all) => all.findIndex((y) => y.log_pos === x.log_pos) === i);
    const flag = flagOf(f, row.state);
    // A deep-hook outside the hub's contract says so on its sessions' rows, whatever their state (#999).
    const said = f.skew ? ` · ${f.skew}` : '';
    return { id: f.id, project_id: f.project_id, agent: f.agent, worktree: f.worktree, ...(f.host ? { host: f.host } : {}), state: row.state, cause: row.cause, rule: row.rule, why: `${hit.why}${said}`, plain: `${hit.plain ?? hit.why}${said}`, since: hit.since, waits_on: hit.waits_on, facts, lacked, ...(f.note ? { note: f.note } : {}), ...(flag ? { flag } : {}), ...(hit.until === undefined ? {} : { until: hit.until }) };
  }
  throw new Error(`no row of the state table matched session ${f.id}`);
}

/**
 * Each session's state, from the record's tables through `query` (the hub's record, or its database read-only): the
 * one reading `deep status` lists and the hub records as `session.state` for the app (#992), each the first matching
 * row of the one ordered table (#2018).
 */
export async function sessionStates(query: Query, now: number, only?: ReadonlySet<string>): Promise<Reading[]> {
  return (await sessionFacts(query, only)).map((f) => decide(f, now));
}

export async function clockMoved(query: Query, from: number, to: number): Promise<string[]> {
  if (!(to > from)) return [];
  const ended = (ms: number) => `(last_seen >= ${Math.floor(from - ms)} AND last_seen < ${Math.ceil(to - ms)})`;
  return ((await query(`SELECT id FROM sessions WHERE ${ended(QUIET_MS)} OR ${ended(WAITING_QUIET_MS)}`)) as { id: string }[]).map((r) => r.id);
}

/** A read of the record's tables: `values`, when the function takes them, are bound to the SQL's `?`s in order. */
export type Query = (sql: string, values?: readonly string[]) => Promise<unknown[]>;
const quoted = (v: string): string => `'${v.replace(/'/g, "''")}'`;
const OWN_TURN = /^session:([0-9A-Za-z]+)#\d+$/;
/**
 * A list of IDs as a read names it (#2646). A `query` that takes values after its SQL gets the list as one bound
 * value, so the statement's text is the same for every list and the record compiles it once; a function of SQL alone
 * gets it in the text.
 */
export function listed(query: Query, ids: Iterable<string>): { sql: string; values: string[] } {
  const json = JSON.stringify([...ids]);
  return query.length > 1 ? { sql: '(SELECT value FROM json_each(?))', values: [json] } : { sql: `(SELECT value FROM json_each(${quoted(json)}))`, values: [] };
}
const fact = (kind: string | null, ts: number | null, log_pos: number | null): Fact | undefined => (kind !== null && ts !== null && log_pos !== null ? { kind, ts, log_pos } : undefined);

/** What the record holds of each session, of those `only` names when it names some, each value with its event (#2018). */
export async function sessionFacts(read: Query, only?: ReadonlySet<string>): Promise<SessionFacts[]> {
  // Of the sessions `only` names, when it names some: each query reads their events alone, through the session index.
  const set = only && listed(read, only);
  const of = (column: string) => (set ? ` AND ${column} IN ${set.sql}` : '');
  // Each query takes the set's value once for each time its SQL names the set.
  const query: Query = set?.values.length ? (sql) => read(sql, sql.split(set.sql).slice(1).map(() => set.values[0]!)) : read;
  // Read through the session index then, not the kind index, which would walk every session's events of the kind.
  const events = (alias = '') => `events${alias ? ` ${alias}` : ''}${only ? ' INDEXED BY events_session' : ''}`;
  // A database the hub hasn't opened since a column joined the table has none yet: the stop's cause (#85), and the
  // events its status and last sighting came from (#2018).
  const columns = new Set(((await query("SELECT name FROM pragma_table_info('sessions') UNION ALL SELECT name FROM pragma_index_list('events')")) as { name: string }[]).map((c) => c.name));
  const facts = (alias = '') => (only && columns.has('events_session_facts') ? `events${alias ? ` ${alias}` : ''} INDEXED BY events_session_facts` : events(alias));
  const placed = columns.has('status_at');
  // A row no event of its own made is no session: as the row a transcript.archived makes, which names the session by
  // its handle, its letters and digits, and so not by its ID.
  const sessions = (await query(`SELECT s.id, s.project_id, s.agent, s.status, s.last_seen, s.worktree, ${columns.has('host') ? 's.host' : 'NULL AS host'}, ${columns.has('cause') ? 's.cause' : 'NULL AS cause'}, ${placed ? "st.kind AS status_kind, st.ts AS status_ts, json_extract(st.data, '$.owner') AS stop_owner, s.status_at, se.kind AS seen_kind, se.ts AS seen_ts, s.seen_at" : 'NULL AS status_kind, NULL AS status_ts, NULL AS stop_owner, NULL AS status_at, NULL AS seen_kind, NULL AS seen_ts, NULL AS seen_at'} FROM sessions s${placed ? ' LEFT JOIN events st ON st.log_pos = s.status_at LEFT JOIN events se ON se.log_pos = s.seen_at' : ''} WHERE s.last_seen IS NOT NULL AND NOT (s.agent IS NULL${placed ? ' AND s.status_at IS NULL' : ''} AND (s.id GLOB 'land*x[0-9]*x[0-9]*' OR s.id GLOB 'task*x[0-9]*x[0-9]*x[0-9]*'))${of('s.id')}`)) as { id: string; project_id: string | null; agent: string | null; status: string; last_seen: number | null; worktree: string | null; host: string | null; cause: string | null; status_kind: string | null; status_ts: number | null; status_at: number | null; seen_kind: string | null; seen_ts: number | null; seen_at: number | null; stop_owner: string | null }[];
  // Each host's link as its newest host.link says (#999): down, from the first that said so with no return since.
  const down = new Map<string, Fact>();
  const skew = new Map<string, string>();
  for (const l of (sessions.some((s) => s.host) ? await read(`SELECT json_extract(data, '$.host') AS host, json_extract(data, '$.up') AS up, json_extract(data, '$.hook_version') AS hook_version, json_extract(data, '$.hook_contract') AS hook_contract, json_extract(data, '$.hub_version') AS hub_version, json_extract(data, '$.hub_contract') AS hub_contract, ts, log_pos FROM events WHERE kind = 'host.link' ORDER BY log_pos`) : []) as { host: string; up: number; hook_version: string | null; hook_contract: string | null; hub_version: string | null; hub_contract: string | null; ts: number; log_pos: number }[]) {
    if (!l.up) { if (!down.has(l.host)) down.set(l.host, { kind: 'host.link', ts: l.ts, log_pos: l.log_pos }); continue; }
    down.delete(l.host);
    // What each side speaks is read at each return of the link: the newest says whether they still agree.
    if (majorsApart(l.hook_contract, l.hub_contract)) skew.set(l.host, outsideContract(l.host, l.hook_version, l.hook_contract!, l.hub_version, l.hub_contract!));
    else skew.delete(l.host);
  }
  const asks = new Map<string, { n: number; since: number | null; facts: Fact[] }>();
  for (const a of (await query(`SELECT a.session_id, a.created, e.ts, e.log_pos FROM asks a LEFT JOIN events e ON e.id = a.id WHERE a.status IN ('open', 'later') AND a.session_id IS NOT NULL${of('a.session_id')} ORDER BY a.created, a.id`)) as { session_id: string; created: number | null; ts: number | null; log_pos: number | null }[]) {
    const open = asks.get(a.session_id) ?? { n: 0, since: a.created, facts: [] };
    open.n += 1;
    const made = fact('ask.created', a.ts, a.log_pos);
    if (made) open.facts.push(made);
    asks.set(a.session_id, open);
  }
  // A process gone, unless the session started again since, as a resume does in a new process.
  const gone = new Map(((await query(`SELECT g.session_id, g.ts, g.log_pos FROM ${facts('g')} WHERE g.kind = 'session.gone' AND g.session_id IS NOT NULL${of('g.session_id')} AND NOT EXISTS (SELECT 1 FROM events s WHERE s.session_id = g.session_id AND s.kind = 'session.start' AND s.log_pos > g.log_pos) ORDER BY g.log_pos`)) as { session_id: string; ts: number; log_pos: number }[]).map((r) => [r.session_id, { kind: 'session.gone', ts: r.ts, log_pos: r.log_pos }]));
  const due = await duePromises(query, facts(), of('session_id'));
  // The newest reading that says why a session's holds don't apply (#39): watch-only past its facts, a stop not held,
  // or a call DeepBuild denied that ran anyway (#1033).
  // Read with the two below in one statement (#2646), each reading with which of the three it is: one walk of the
  // sessions' events, where three statements walked them three times.
  // Each reading is read by its code (#1456), and a reading recorded with none by the one table of earlier words.
  // Each code is worked out once per reading (MATERIALIZED), not once for each place below that reads it.
  const said = (await query(`WITH coded AS MATERIALIZED (SELECT r.session_id, json_extract(r.data, '$.reading') AS text, ${readingCode('r')} AS code, r.ts, r.log_pos FROM ${facts('r')} WHERE r.kind = 'session.reading' AND r.session_id IS NOT NULL${of('r.session_id')}) SELECT * FROM coded r WHERE
    (r.code IN (${NOTED.map((c) => `'${c}'`).join(', ')}) AND (r.code <> 'stop_not_held' OR NOT EXISTS (SELECT 1 FROM events later WHERE later.session_id = r.session_id AND later.log_pos > r.log_pos AND later.kind = 'user.ask' AND json_extract(later.data, '$.from') <> 'subagent')))
    OR (r.code = 'monitor_waiting' AND NOT EXISTS (SELECT 1 FROM events later WHERE later.session_id = r.session_id AND later.log_pos > r.log_pos AND (later.kind = 'session.end' OR (later.kind = 'agent.stop' AND json_extract(later.data, '$.child') IS NULL) OR (later.kind = 'session.reading' AND ${readingCode('later')} = 'monitor_ended'))))
    OR (r.code = 'interrupted' AND NOT EXISTS (SELECT 1 FROM events a WHERE a.session_id = r.session_id AND (a.kind = 'user.ask' OR (a.kind = 'session.activity' AND json_extract(a.data, '$.activity') = 'turn_start')) AND a.log_pos > r.log_pos))
    ORDER BY r.log_pos`)) as { session_id: string; text: string; code: ReadingCode; ts: number; log_pos: number }[];
  const noted = said.filter((r) => NOTED.includes(r.code));
  // Hooks that can run again (#993) take back each "hooks can't run" before them, and show nothing of their own.
  const notes = new Map<string, { text: string; code: ReadingCode; at: Fact }>();
  const shown = new Map<string, { text: string; code: ReadingCode; at: Fact }[]>();
  for (const r of noted) {
    const kept = shown.get(r.session_id) ?? [];
    // A home that no longer loads an overriding mod takes back its watch-only line the same way (#1033).
    shown.set(r.session_id, r.code === 'hooks_run_again' ? kept.filter((t) => t.code !== 'hooks_cant_run') : r.code === 'mods_gone' ? kept.filter((t) => t.code !== 'mods_watch') : [...kept, { text: r.text, code: r.code, at: { kind: 'session.reading', ts: r.ts, log_pos: r.log_pos } }]);
    const last = shown.get(r.session_id)!.at(-1);
    if (last) notes.set(r.session_id, last);
    else notes.delete(r.session_id);
  }
  // A session waiting on its monitor (#997): the newest of its monitor readings says so, with no stop of its own or end since.
  const watching = new Map(said.filter((r) => r.code === 'monitor_waiting').map((r) => [r.session_id, { text: r.text, at: { kind: 'session.reading', ts: r.ts, log_pos: r.log_pos } }]));
  // A turn you interrupted, with no prompt or turn start since (#39, #3430).
  const interrupted = new Map(said.filter((r) => r.code === 'interrupted').map((r) => [r.session_id, { kind: 'session.reading', ts: r.ts, log_pos: r.log_pos }]));
  // Each session's newest stop of its own: a hook after it, such as Claude Code's idle-prompt notification, is no later
  // stop, and nor is a subagent's.
  // With when the limit that stopped it resets, where the stop names that (#2019).
  const stopRows = (await query(`SELECT session_id, MAX(ts) AS ts, log_pos, json_extract(data, '$.plan_resets') AS resets FROM ${facts()} WHERE kind = 'agent.stop' AND json_extract(data, '$.child') IS NULL AND session_id IS NOT NULL${of('session_id')} GROUP BY session_id`)) as { session_id: string; ts: number; log_pos: number; resets: number | null }[];
  const stops = new Map(stopRows.map((r) => [r.session_id, { kind: 'agent.stop', ts: r.ts, log_pos: r.log_pos }]));
  const resets = new Map(stopRows.filter((r) => typeof r.resets === 'number').map((r) => [r.session_id, r.resets!]));
  const claims = await newestClaims(query, of);
  const flags = await flagFacts(query, sessions, gone, of, events, facts);
  // An answer of yours whose delivery stalled or timed out (#2018), as the newest outcome its delivery recorded. A
  // database older than the deliveries table has none.
  const words = new Map<string, { outcome: string; at?: Fact }>();
  // Each with its delivery's newest outcome, read in one statement through the index on the delivery (#3389): a statement
  // an answer, each stepping every outcome in the record, was half of a pass over a month's sessions.
  for (const d of (await query(`SELECT a.session_id, d.outcome, e.ts, MAX(e.log_pos) AS log_pos FROM deliveries d JOIN asks a ON a.id = d.delivery
    LEFT JOIN events e ON e.kind = 'delivery.outcome' AND json_extract(e.data, '$.delivery') = 'ask:' || d.delivery
    WHERE d.outcome IN ('stalled', 'timed_out') AND a.session_id IS NOT NULL${of('a.session_id')} GROUP BY d.rowid`).catch(() => [])) as { session_id: string; outcome: string; ts: number | null; log_pos: number | null }[]) {
    const at = fact('delivery.outcome', d.ts, d.log_pos);
    words.set(d.session_id, { outcome: d.outcome, ...(at ? { at } : {}) });
  }
  // A task of the session's thread that no turn has started: read only for a session no hook has moved yet.
  const waiting = sessions.filter((s) => s.status === 'running').map((s) => s.id);
  const queued = new Map<string, Fact>();
  if (waiting.length) {
    const threads = listed(read, waiting);
    for (const t of (await read(`SELECT json_extract(e.data, '$.thread') AS thread, e.ts, e.log_pos FROM events e JOIN tasks t ON t.task_ref = json_extract(e.data, '$.task_ref') WHERE e.kind = 'task.created' AND t.state = 'queued' AND t.thread IN ${threads.sql} ORDER BY e.log_pos DESC`, threads.values).catch(() => [])) as { thread: string; ts: number; log_pos: number }[]) queued.set(t.thread, { kind: 'task.created', ts: t.ts, log_pos: t.log_pos });
  }
  return sessions.map((s): SessionFacts => {
    const statusBy = fact(s.status_kind, s.status_ts, s.status_at);
    const seenBy = fact(s.seen_kind, s.seen_ts, s.seen_at);
    const note = notes.get(s.id);
    return {
      id: s.id, project_id: s.project_id, agent: s.agent, worktree: s.worktree, status: s.status, stopCause: s.cause, ...(s.stop_owner ? { stopOwner: s.stop_owner } : {}), last_seen: s.last_seen,
      ...(s.host ? { host: s.host, ...(down.has(s.host) && !['finished', 'failed', 'stuck'].includes(s.status) ? { linkDown: down.get(s.host)! } : {}), ...(skew.has(s.host) ? { skew: skew.get(s.host)! } : {}) } : {}),
      ...(statusBy ? { statusBy } : {}), ...(seenBy ? { seenBy } : {}), ...(asks.has(s.id) ? { asks: asks.get(s.id)! } : {}), ...(gone.has(s.id) ? { gone: gone.get(s.id)! } : {}),
      ...(words.has(s.id) ? { words: words.get(s.id)! } : {}), ...(note ? { note: note.text, ...(note.code === 'hooks_cant_run' ? { cantRun: note.at } : {}) } : {}),
      ...(due.has(s.id) ? { promised: due.get(s.id)! } : {}), ...(watching.has(s.id) ? { watching: watching.get(s.id)! } : {}), ...(interrupted.has(s.id) ? { interrupted: interrupted.get(s.id)! } : {}),
      ...(stops.has(s.id) ? { stopped: stops.get(s.id)! } : {}), ...(resets.has(s.id) ? { resets: resets.get(s.id)! } : {}), ...(claims.has(s.id) ? { claim: claims.get(s.id)! } : {}), ...(queued.has(s.id) ? { queued: queued.get(s.id)! } : {}),
      ...(flags.doing.has(s.id) ? { doing: flags.doing.get(s.id)! } : {}), ...(flags.closed.has(s.id) ? { closed: flags.closed.get(s.id)! } : {}), ...(flags.retries.has(s.id) ? { retries: flags.retries.get(s.id)! } : {}), ...(flags.calls.has(s.id) ? { calls: flags.calls.get(s.id)! } : {}),
      ...(flags.watch.off ?? flags.watch.sessions.get(s.id) ? { watch: flags.watch.off ?? flags.watch.sessions.get(s.id)! } : {}), ...(flags.unpushed.has(s.id) ? { unpushed: flags.unpushed.get(s.id)! } : {}),
    };
  });
}

/** A tool.after's data as one call, with the event it was read from. */
export function callFrom(r: { data: string | Record<string, unknown>; ts: number; log_pos: number }): Call {
  const d = (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as Record<string, unknown>;
  const s = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  return { kind: String(d.kind), command: s(d.command), server: s(d.server), tool: s(d.tool), args: s(d.args), outcome: String(d.outcome), exit_code: typeof d.exit_code === 'number' ? d.exit_code : null, signature: s(d.signature), at: { kind: 'tool.after', ts: r.ts, log_pos: r.log_pos } };
}

/**
 * What the record holds for the flags (#2019): what a stopped or gone session last ran; each session's model-call
 * retries no reply, call, prompt or stop has followed (by the agent's own time, so a record read late after a later
 * one changes nothing); a working session's calls since its prompt; why holds only watch; and unpushed commits.
 */
async function flagFacts(query: Query, sessions: readonly { id: string; status: string; cause: string | null }[], gone: ReadonlyMap<string, Fact>, of: (column: string) => string, events: (alias?: string) => string, facts: (alias?: string) => string) {
  // Since the session's newest prompt of its own.
  const sincePrompt = (alias: string) => `${alias}.log_pos > COALESCE((SELECT MAX(u.log_pos) FROM events u WHERE u.session_id = ${alias}.session_id AND u.kind = 'user.ask' AND json_extract(u.data, '$.from') IS NOT 'subagent'), 0)`;
  const doing = new Map<string, { call: Call; at: Fact }>();
  const closed = new Map<string, Fact>();
  for (const s of sessions.filter((x) => gone.has(x.id) || (LIMITS.has(x.cause ?? '') && !AT_WORK.has(x.status)))) {
    const [last] = (await query(`SELECT c.kind, c.ts, c.log_pos FROM ${events('c')} WHERE c.session_id = ${quoted(s.id)} AND c.kind IN ('session.start', 'session.end', 'session.gone') ORDER BY c.log_pos DESC LIMIT 1`)) as Fact[];
    if (last && last.kind !== 'session.start') closed.set(s.id, last);
    const [b] = (await query(`SELECT b.data, b.ts, b.log_pos FROM ${events('b')} WHERE b.session_id = ${quoted(s.id)} AND b.kind = 'tool.before' AND ${sincePrompt('b')} ORDER BY b.log_pos DESC LIMIT 1`)) as { data: string; ts: number; log_pos: number }[];
    if (b) doing.set(s.id, { call: callFrom(b), at: { kind: 'tool.before', ts: b.ts, log_pos: b.log_pos } });
  }
  const retries = new Map<string, { cause: string; attempt: number; max: number | null; first: number; at: Fact[] }>();
  for (const r of (await query(`SELECT r.session_id, json_extract(r.data, '$.attempt') AS attempt, json_extract(r.data, '$.max') AS max, json_extract(r.data, '$.cause') AS cause, json_extract(r.data, '$.at') AS at, r.ts, r.log_pos FROM ${facts('r')} WHERE r.kind = 'model.call' AND json_extract(r.data, '$.outcome') = 'retry' AND r.session_id IS NOT NULL${of('r.session_id')}
    AND (SELECT 1 FROM events b WHERE b.session_id = r.session_id AND ((b.kind = 'model.call' AND json_extract(b.data, '$.outcome') = 'reply' AND json_extract(b.data, '$.at') >= json_extract(r.data, '$.at')) OR (b.writer = 'hook' AND b.kind IN ('user.ask', 'tool.before', 'tool.after', 'agent.stop', 'session.start', 'session.end') AND b.ts > json_extract(r.data, '$.at'))) ORDER BY b.log_pos DESC LIMIT 1) IS NULL
    ORDER BY json_extract(r.data, '$.at'), r.log_pos`)) as { session_id: string; attempt: number | null; max: number | null; cause: string | null; at: number; ts: number; log_pos: number }[]) {
    const open = retries.get(r.session_id) ?? { cause: 'unknown', attempt: 0, max: null, first: r.at, at: [] };
    retries.set(r.session_id, { cause: r.cause ?? 'unknown', attempt: Math.max(open.attempt, r.attempt ?? open.at.length + 1), max: r.max ?? open.max, first: open.first, at: [...open.at, { kind: 'model.call', ts: r.ts, log_pos: r.log_pos }] });
  }
  // A working session's calls since its prompt, newest first: the run that repeats ends them.
  const calls = new Map<string, Call[]>();
  for (const s of sessions.filter((x) => x.status === 'working')) {
    const rows = (await query(`SELECT a.data, a.ts, a.log_pos FROM ${events('a')} WHERE a.session_id = ${quoted(s.id)} AND a.kind = 'tool.after' AND ${sincePrompt('a')} ORDER BY a.log_pos DESC LIMIT 64`)) as { data: string; ts: number; log_pos: number }[];
    if (rows.length) calls.set(s.id, rows.map(callFrom));
  }
  const watch = await watched(query, of('w.session_id'));
  const unpushed = new Map(((await query(`SELECT session_id, MAX(log_pos) AS log_pos, ts, json_extract(data, '$.commits') AS commits, json_extract(data, '$.branch') AS branch FROM ${facts()} WHERE kind = 'commits.unpushed' AND session_id IS NOT NULL${of('session_id')} GROUP BY session_id`)) as { session_id: string; log_pos: number; ts: number; commits: number; branch: string | null }[])
    .map((r) => [r.session_id, { commits: r.commits, branch: r.branch, at: { kind: 'commits.unpushed', ts: r.ts, log_pos: r.log_pos } }]));
  return { doing, closed, retries, calls, watch, unpushed };
}

/**
 * Each session's newest claim (#2018), as `newestClaim` picks it: the verdict in force for it, the newest one a
 * commit that moved left stale when none is, and for a verdict that isn't PASS or FAIL who can clear it and the
 * evidence it leaves open. A database older than the claims tables has none.
 */
async function newestClaims(query: Query, of: (column: string) => string): Promise<Map<string, Claim>> {
  const out = new Map<string, Claim>();
  const newest = new Map<string, { id: string; subject_ref: string | null; round: number | null; commit: string | null; made: Fact }>();
  for (const c of (await query(`SELECT c.id, c.session_id, c.subject_ref, c.round, json_extract(e.data, '$.commit') AS head, e.ts, e.log_pos FROM claims c JOIN events e ON e.id = c.id WHERE c.session_id IS NOT NULL${of('c.session_id')} ORDER BY c.created, c.id`).catch(() => [])) as { id: string; session_id: string; subject_ref: string | null; round: number | null; head: string | null; ts: number; log_pos: number }[]) {
    newest.set(c.session_id, { id: c.id, subject_ref: c.subject_ref, round: c.round, commit: c.head, made: { kind: 'claim.made', ts: c.ts, log_pos: c.log_pos } });
  }
  if (!newest.size) return out;
  const ids = [...newest.values()].map((c) => quoted(c.id)).join(', ');
  const verdicts = (await query(`SELECT v.claim_id, v.handle, v.outcome, v.stale, v.smallest, v.points_to, v.reasons, e.ts, e.log_pos FROM verdicts v JOIN events e ON e.id = v.id WHERE v.claim_id IN (${ids}) ORDER BY v.created, v.id`)) as { claim_id: string; handle: string | null; outcome: string; stale: number; smallest: string | null; points_to: string | null; reasons: string | null; ts: number; log_pos: number }[];
  const open = [...newest.values()].flatMap((c) => (c.commit && !verdicts.some((v) => v.claim_id === c.id) ? [quoted(c.commit)] : []));
  const landings = new Map(((open.length ? await query(`SELECT json_extract(data, '$.head') AS head, json_extract(data, '$.pr') AS pr, json_extract(data, '$.outcome') AS outcome, ts, log_pos FROM events WHERE kind = 'landing.made' AND writer = 'core' AND json_extract(data, '$.step') = 'landed' AND json_extract(data, '$.head') IN (${open.join(', ')}) ORDER BY log_pos`) : []) as { head: string; pr: number; outcome: string; ts: number; log_pos: number }[]).map((l) => [l.head, l]));
  for (const [session, c] of newest) {
    const own = verdicts.filter((v) => v.claim_id === c.id);
    const verdict = own.filter((v) => !v.stale).at(-1) ?? own.at(-1);
    const landing = verdict ? undefined : landings.get(c.commit ?? '');
    const claim: Claim = {
      made: c.made, outcome: verdict?.outcome ?? (landing ? (landing.outcome === 'PASS' ? 'PASS' : 'landed') : null), round: c.round, owner: null, evidence: null,
      ...(verdict ? { judged: { kind: 'verdict.made', ts: verdict.ts, log_pos: verdict.log_pos } } : landing ? { judged: { kind: 'landing.made', ts: landing.ts, log_pos: landing.log_pos }, landed: landing.pr } : {}),
    };
    if (claim.outcome === null && c.subject_ref?.startsWith('session:') && !((await query(`SELECT 1 FROM tasks WHERE task_ref = ${quoted(c.subject_ref)} LIMIT 1`).catch(() => [{}])) as unknown[]).length) {
      if (OWN_TURN.exec(c.subject_ref)?.[1] === session.replace(/[^0-9A-Za-z]/g, '')) claim.unasked = true;
      else claim.untasked = c.subject_ref;
    }
    // A FAIL sent back to it (#2019): a watch-only session's FAIL never was.
    if (verdict?.outcome === 'FAIL') {
      const [sent] = (await query(`SELECT ts, log_pos FROM events WHERE kind = 'claim.sent_back' AND subject = ${quoted(`claim:${c.id}`)} ORDER BY log_pos DESC LIMIT 1`)) as { ts: number; log_pos: number }[];
      if (sent) claim.sent = { kind: 'claim.sent_back', ts: sent.ts, log_pos: sent.log_pos };
    }
    if (verdict?.stale) {
      const [stale] = (await query(`SELECT ts, log_pos FROM events WHERE kind = 'verdict.stale' AND json_extract(data, '$.verdict') = ${quoted(verdict.handle ?? '')} ORDER BY log_pos DESC LIMIT 1`)) as { ts: number; log_pos: number }[];
      claim.stale = stale ? { kind: 'verdict.stale', ts: stale.ts, log_pos: stale.log_pos } : claim.judged!;
    } else if (verdict && ['BLOCKED', 'INVALID', 'INCONCLUSIVE'].includes(verdict.outcome)) {
      // Who can clear it: the owner of the task raised for it that closed with no answer, else of the claim's task.
      const [task] = (await query(`SELECT owner FROM asks WHERE session_id = ${quoted(session)} AND kind = 'unblock' AND status NOT IN ('open', 'later', 'answered') AND owner IS NOT NULL ORDER BY created DESC, id DESC LIMIT 1`)) as { owner: string }[];
      const [owner] = task ? [task] : c.subject_ref ? ((await query(`SELECT owner FROM tasks WHERE task_ref = ${quoted(c.subject_ref)} AND owner IS NOT NULL`).catch(() => [])) as { owner: string }[]) : [];
      // The evidence it leaves open: its task's open item, else what the verdict itself names.
      const [item] = c.subject_ref ? ((await query(`SELECT text FROM open_items WHERE task_ref = ${quoted(c.subject_ref)} AND closed IS NULL ORDER BY opened DESC LIMIT 1`).catch(() => [])) as { text: string }[]) : [];
      let reason: string | undefined;
      try { const [first] = JSON.parse(verdict.reasons ?? '[]') as unknown[]; reason = typeof first === 'string' ? first : undefined; } catch { reason = undefined; }
      claim.owner = owner?.owner ?? null;
      claim.evidence = item?.text ?? verdict.smallest ?? reason ?? verdict.points_to ?? null;
    }
    out.set(session, claim);
  }
  return out;
}

const testFacts = process.env.DEEP_HUB_TEST_FACTS;
const allFacts = (testFacts ? readdirSync(testFacts).filter((f) => f.endsWith('.facts.json')).map((f) => JSON.parse(readFileSync(join(testFacts, f), 'utf8')) as unknown) : factsFiles().map((f) => readFacts(f))) as { agent?: unknown; usage?: { costFrom?: unknown }; process?: { commandLines?: unknown } }[];
const costFromStatusLine = new Set(allFacts.filter((f) => typeof f.usage?.costFrom === 'string' && f.usage.costFrom.startsWith("the status line's")).map((f) => String(f.agent)));
const usageFromStatusLine = (agent: string): boolean => !FOREIGN.has(agent) && costFromStatusLine.has(ADAPTERS[agent] ?? agent);
const startChecked = new Set(allFacts.filter((f) => Array.isArray(f.process?.commandLines)).map((f) => String(f.agent)));
export const startsAgainInPlace = (agent: string): boolean => !startChecked.has(ADAPTERS[agent] ?? agent);
/** Each session's row, from the record's tables through `query` (the hub's record, or its database read-only). */
export async function statusRows(query: Query, now: number, only?: ReadonlySet<string>): Promise<StatusRow[]> {
  const facts = await sessionFacts(query, only);
  const sessions = facts.map((f) => decide(f, now));
  const set = only && listed(query, only);
  const of = (column: string) => (set ? ` AND ${column} IN ${set.sql}` : '');
  const events = (alias: string) => `events ${alias}${only ? ' INDEXED BY events_session' : ''}`;
  const values = set?.values ?? [];
  // By each session's latest start: a resume without the key no longer bills it.
  const keyed = new Set<string>();
  for (const e of (await query(`SELECT s.session_id, s.data FROM ${events('s')} WHERE s.kind = 'session.start' AND s.session_id IS NOT NULL${of('s.session_id')} ORDER BY s.log_pos`, values)) as { session_id: string; data: string | Obj }[]) {
    const data = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as Obj;
    if (billingMode({ id: '', kind: 'session.start', v: 3, ts: 0, session: e.session_id, data }) === 'api_key') keyed.add(e.session_id);
    else keyed.delete(e.session_id);
  }
  const once = <T>(read: (worktree: string) => T) => {
    const known = new Map<string, T>();
    return (worktree: string): T => {
      if (!known.has(worktree)) known.set(worktree, read(worktree));
      return known.get(worktree)!;
    };
  };
  const repo = once(repoOf);
  const shadow = once((worktree) => shadowedBy(topLevel(worktree))[0]);
  const rows = sessions.map((s): StatusRow => {
    return { id: s.id, repo: (s.worktree ? repo(s.worktree) : undefined) ?? s.project_id ?? 'no repo', agent: s.agent ?? 'agent', state: s.state, why: keyed.has(s.id) ? `${s.why}, billing an API key` : s.why, ...(s.note ? { note: s.note } : {}) };
  });
  // The newest claim's line, from the record's claims, verdicts and runs, as the chat shows it (#83, #669).
  // A database older than the claims tables has none to show.
  const claimed = new Map(((await query(`SELECT session_id, id FROM claims WHERE session_id IS NOT NULL${of('session_id')} ORDER BY created, id`, values).catch(() => [])) as { session_id: string; id: string }[]).map((c) => [c.session_id, c.id]));
  for (const row of rows) {
    const claim = claimed.get(row.id);
    const state = claim === undefined ? undefined : await claimState(query, claim, new Map()).catch(() => undefined);
    if (state) row.verdict = verdictLine(state.state);
  }
  // Each session whose turn stopped, whatever its claim reads since (#2018): finished, or by its newest claim.
  const stopped = new Set(facts.filter((f) => f.status === 'finished').map((f) => f.id));
  const finished = rows.filter((r) => stopped.has(r.id) && !['needs you', 'stuck', 'flagged', 'working', 'queued', 'quiet'].includes(r.state));
  if (finished.length) await lastTurns(query, finished, new Map(sessions.map((s) => [s.id, s.worktree])));
  // A Claude Code session in a repo whose own status line overrides the forwarder has no plan-window reading of its
  // own: its windows read unknown, naming the file, never 0% or the account's reading from another repo (#1296).
  const worktrees = new Map(sessions.map((s) => [s.id, s.worktree]));
  for (const row of rows) {
    const worktree = worktrees.get(row.id);
    if (!usageFromStatusLine(row.agent) || !worktree) continue;
    const own = shadow(worktree);
    if (own) row.readings = [`${UNREAD_WINDOW} ${own.file} sets ${own.key}, which runs instead of DeepBuild's status line forwarder, so this session's plan windows aren't read`];
  }
  const readings = await rowReadings(query, rows.map((r) => r.id), now, elapsed);
  for (const row of rows) if (readings.has(row.id)) row.readings = readings.get(row.id)!;
  // The newest older-or-current set reading of each session: an older one stays on its row (#148). So does the newest
  // reading of the mode its turn started in (#3429), until a turn of its starts in a mode that asks.
  const standing = (await query(`WITH coded AS MATERIALIZED (SELECT r.session_id, json_extract(r.data, '$.reading') AS text, ${readingCode('r')} AS code, r.log_pos FROM ${events('r')} WHERE r.kind = 'session.reading'${of('r.session_id')}) SELECT * FROM coded WHERE code IN ('older_set', 'newer_set', ${MODE_CODES.map((c) => `'${c}'`).join(', ')}) ORDER BY log_pos`, values)) as { session_id: string; text: string; code: ReadingCode }[];
  const newest = new Map(standing.filter((r) => !MODE_CODES.includes(r.code)).map((r) => [r.session_id, r]));
  const modes = new Map(standing.filter((r) => MODE_CODES.includes(r.code)).map((r) => [r.session_id, r]));
  for (const row of rows) {
    const set = newest.get(row.id);
    if (set?.code === 'older_set') row.readings = [...(row.readings ?? []), set.text];
    const mode = modes.get(row.id);
    if (mode && mode.code !== 'mode_asks') row.readings = [...(row.readings ?? []), mode.text];
  }
  return rows;
}

/**
 * The promised checks due in sessions no route could wake (#120): each session's latest promise event, when it is the
 * due one waiting for the session's next prompt or stop, with the quote its set carried.
 */
async function duePromises(query: (sql: string) => Promise<unknown[]>, from = 'events', of = ''): Promise<Map<string, { due: number; quote: string; at: Fact }>> {
  const events = (await query(`SELECT session_id, kind, data, ts, log_pos FROM ${from} WHERE (kind = 'promise.set' OR kind = 'promise.due' OR kind = 'promise.woken' OR kind = 'promise.blocked' OR kind = 'session.end') AND session_id IS NOT NULL${of} ORDER BY log_pos`)) as { session_id: string; kind: string; data: string | Obj; ts: number; log_pos: number }[];
  const quotes = new Map<string, string>();
  const out = new Map<string, { due: number; quote: string; at: Fact }>();
  for (const e of events) {
    // A session that ended waits for no prompt: its due check is no longer anyone's row.
    if (e.kind === 'session.end') { out.delete(e.session_id); continue; }
    const d = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as Obj;
    if (e.kind === 'promise.set') { quotes.set(String(d.promise), String(d.quote)); out.delete(e.session_id); }
    else if (e.kind === 'promise.due' && d.route === 'next_hook') out.set(e.session_id, { due: Number(d.due), quote: quotes.get(String(d.promise)) ?? '', at: { kind: 'promise.due', ts: e.ts, log_pos: e.log_pos } });
    else out.delete(e.session_id);
  }
  return out;
}

/**
 * Each finished session's last turn, from the record's events: its tool calls in order, each ok or failed with its exit
 * code and error signature, and the commits the hub recorded under it.
 */
async function lastTurns(query: (sql: string) => Promise<unknown[]>, rows: StatusRow[], worktrees: Map<string, string | null>): Promise<void> {
  const ids = rows.map((r) => `'${r.id.replace(/'/g, "''")}'`).join(', ');
  const events = (await query(`SELECT session_id, kind, data FROM events WHERE session_id IN (${ids}) AND kind IN ('user.ask', 'tool.before', 'tool.after', 'commit.made') ORDER BY log_pos`)) as { session_id: string; kind: string; data: string | Obj }[];
  for (const row of rows) {
    const calls = new Map<string, { before?: Obj; after?: Obj }>();
    const commits: string[] = [];
    let n = 0;
    for (const e of events) {
      if (e.session_id !== row.id) continue;
      if (e.kind === 'user.ask') {
        calls.clear();
        commits.length = 0;
        continue;
      }
      const data = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as Obj;
      if (e.kind === 'commit.made') {
        if (typeof data.sha === 'string' && !commits.includes(data.sha)) commits.push(data.sha);
        continue;
      }
      const key = typeof data.call === 'string' ? data.call : `#${n++}`;
      const call = calls.get(key) ?? {};
      if (e.kind === 'tool.before') call.before = data;
      else call.after = data;
      calls.set(key, call);
    }
    const shown = [...calls.values()].map(({ before, after }) => callLine(before ?? after!, after, worktrees.get(row.id) ?? ''));
    row.calls = shown.length > CALLS_SHOWN ? [...shown.slice(0, CALLS_SHOWN), `and ${shown.length - CALLS_SHOWN} more tool calls`] : shown;
    row.commits = commits;
    // What deep status says of the turn on one line (#1463): how many calls, how many failed.
    row.turn = { calls: calls.size, failed: [...calls.values()].filter((c) => c.after?.outcome === 'failed').length };
  }
}
type Obj = Record<string, unknown>;
/** One tool call: its kind, its command or the files it touched, and how it ended. */
function callLine(call: Obj, after: Obj | undefined, worktree: string): string {
  const paths = Array.isArray(call.paths) ? call.paths.filter((p): p is string => typeof p === 'string') : [];
  // Runs of spaces fold to one; any other white space is a character `render` marks (#1510), never a space.
  const what = typeof call.command === 'string' ? call.command.replace(/ +/g, ' ').replace(/^ | $/g, '')
    : paths.length ? paths.map((p) => (worktree && isAbsolute(p) && p.startsWith(`${worktree}/`) ? relative(worktree, p) : p)).join(', ')
    : typeof call.tool === 'string' ? call.tool : '';
  // By code point, so an emoji or a tag character is never cut in half.
  const points = [...what];
  const shortened = points.length > 72 ? `${points.slice(0, 71).join('')}…` : what;
  const ended = !after ? 'no result' : after.outcome !== 'failed' ? 'ok'
    : ['failed', ...(typeof after.exit_code === 'number' ? [`exit ${after.exit_code}`] : []), ...(typeof after.signature === 'string' ? [after.signature] : [])].join(', ');
  return `${String(call.kind ?? 'call')} ${shortened}  ${ended}`;
}

/**
 * The repo a session works in, by its working folder: the folder holding its `.git`, and for a linked worktree the
 * repo the worktree belongs to, so every worktree of one repo groups under it.
 */
export function repoOf(worktree: string | null): string | undefined {
  if (!worktree || !isAbsolute(worktree)) return undefined;
  for (let dir = worktree; ; dir = dirname(dir)) {
    const git = join(dir, '.git');
    try {
      if (statSync(git).isDirectory()) return basename(dir);
      const linked = /^gitdir:\s*(.+?)\/\.git\/worktrees\//m.exec(readFileSync(git, 'utf8'));
      return basename(linked ? linked[1]! : dir);
    } catch {
      if (dirname(dir) === dir) return undefined;
    }
  }
}

/** `deep numbers`: your readings through the hub, or what changes them; a hub that can't be read shows no numbers at all. */
export async function numbersCommand(args: readonly string[]): Promise<number> {
  const [sub, arg, extra] = args;
  const asks: [string, Record<string, unknown>] | undefined = !sub || sub === '--json' ? ['numbers.read', {}]
    : sub === 'refresh' && (!arg || (arg === '--json' && !extra)) ? ['numbers.refresh', {}]
    : sub === 'baseline' && arg ? ['numbers.baseline', { manifest: resolve(arg) }]
    : sub === 'sample' && arg && !Number.isNaN(Date.parse(arg)) ? ['numbers.sample', { before: Date.parse(arg), ...(extra ? { manifest: resolve(extra) } : {}) }]
    : undefined;
  if (!asks) {
    process.stderr.write('Usage: deep numbers [--json] | refresh [--json] | baseline <manifest> | sample <before date> [manifest]\n');
    return 2;
  }
  try {
    const { path: socket, token } = hubControl();
    // Named so the hub can refuse an agent's process tree what feeds your numbers.
    const reply = await call(socket, token, asks[0], asks[1], { pid: process.pid, start: (await startOf(process.pid)) ?? '' });
    if (!('result' in reply)) {
      process.stderr.write(`deep numbers: ${reply.error.remediation}\n`);
      return 3;
    }
    if (asks[0] === 'numbers.read' && sub !== '--json') {
      const lines = numbersLines(reply.result.rows as Parameters<typeof numbersLines>[0]);
      process.stdout.write(lines.length ? `${lines.join('\n')}\n` : 'No readings yet.\n');
    } else if (asks[0] === 'numbers.refresh' && arg !== '--json') {
      // A refresh you run says what it read, in words (#1812); --json prints its result.
      const { repos, unread } = reply.result as { repos: string[]; unread: string[] };
      const read = repos.filter((r) => !unread.includes(r));
      process.stdout.write(`${visible(!repos.length ? 'No repo your sessions worked in, so nothing was read from the forge.'
        : `Read ${read.length} of ${repos.length} repos from the forge${read.length ? `: ${read.join(', ')}` : ''}${unread.length ? `; ${unread.join(', ')} didn't answer, so their readings keep their age` : ''}.`)}\n`);
    } else process.stdout.write(`${JSON.stringify(reply.result, null, 2)}\n`);
    return 0;
  } catch (error) {
    return notAnswered(error);
  }
}
