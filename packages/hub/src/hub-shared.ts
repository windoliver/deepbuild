import { AsyncLocalStorage } from 'node:async_hooks';
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';

import { availableParallelism, loadavg } from 'node:os';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

import { ADAPTERS, factsFiles, FOREIGN, readFacts } from '@deepbuild/adapters';

import { AskRefused } from '@deepbuild/asks';

import { canonicalize, isRecord as isObj, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { idleReading } from '@deepbuild/gate';

import { type Connection, type EventInput, type Receipt, type RecordStore } from '@deepbuild/record';

import type { UtilityModel } from '@deepbuild/runner';
import { readJson } from './claude-settings.js';
import { statKey } from './agent-files.js';
import { claudeOnPath, loginPlan } from './mods.js';

import { ownHome } from './keychain.js';

import { adapterOf } from './hookmap.js';
import { agentWords } from './socket-adapters.js';
import { type Piece } from './context-fit.js';

import { prCommands } from './pr-commands.js';

import { type Plant } from './plant.js';

import { AUTHORITY as EFFECTS, Refused, refusal, type HookMeta } from './wire.js';
import type { Live } from './session-types.js';

/** A rule you type in a session (#344): `rule: <text>.` */
export const TYPED_RULE = /(?:^|\s)rule:[ \t]*([^\n]*?)\.(?=\s|$)/gi;

export const RULES_HEAD = 'Your rules, which DeepBuild gives every agent (from your rule files, the rules you typed and your decisions)';
export const SLICE_HEAD = 'These are notes from earlier work, to test before relying on one, and `deep_search` finds the rest.';

export const HOUR = 3_600_000;

/** The least time between two appends of one running job's row (#1925), however fast its tool counts. */
export const JOB_ROW_MS = 1000;

/** How often open sessions' rollouts are looked for in their agent's archived folder: no hook says one moved (#342). */
export const ARCHIVED_THREADS_MS = 5000;

/** How often the hub reads what workspaces' verdicts pinned (#67). */
export const DRIFT_MS = 5 * 60_000;

export const DAY = 24 * HOUR;

/** A value quoted into SQL. */
export const sql = (text: string): string => text.replace(/'/g, "''");

/** A session ID as a handle holds it: letters and digits only. */
export const letters = (session: string): string => session.replace(/[^0-9A-Za-z]/g, '');
export const KEEP_BOTH = 'keep-both';
export const askKey = (source: string, key: string): string => sha256Hex(canonicalize({ kind: source, key }));

/** How long before its default a later ask comes back (#1462): an hour, drafted. */
export const LATER_BEFORE_MS = 60 * 60 * 1000;

/** A rules block as pieces, one per line under its head: a rule you typed must reach the model inline (#1296). */
export const rulePieces = (head: string, rules: readonly (readonly [string, string])[]): Piece[] =>
  [{ text: `${head}:`, keep: true }, ...rules.map(([handle, text]) => ({ text: `- ${text}`, ids: [handle], ...(handle.startsWith('rule:typed') ? { keep: true } : {}) }))];

/** The GitHub CLI's token, only while HOME is your own account's home: the archive reads CI logs with it (#20). */
export const ghToken = (signal?: AbortSignal): Promise<string | undefined> => {
  if (!ownHome()) return Promise.resolve(undefined);
  return new Promise((done) => execFile('gh', ['auth', 'token'], { timeout: 5000, ...(signal ? { signal } : {}) }, (error, out) => done(error || !out.trim() ? undefined : out.trim())));
};

export const SECRETS_TTL = 10_000;

export const REACHED = 10_000;

/** The reading a session gets for a turn with tool calls none of whose hooks reached the hub. */
export const HOOKS_MISSING = 'hooks not reaching DeepBuild';

/** How long after the hub reads a turn's end it judges whether any of the turn's hooks reached it. */
export const TURN_GRACE = 100;

/** How long cursor changes gather before transcripts.json is written: a busy session writes it once, not per hook. */
export const CURSOR_SAVE = 200;

/** How long a working session's hooks may go quiet before its transcript's tail is read and, unchanged, it reads unknown. */
export const QUIET_MS = 30_000;

/** How often the hub reads GitHub's record of the repos sessions work in (#46): a pull request that stops merging has 60 s to wake its session. */
export const GITHUB_PASS_MS = 15_000;

/** How often the hub checks that the programs its hook entries run are there to run (#993). */
export const HOOK_CHECK_MS = 10 * 60_000;

/** A call that ended this recently still counts as running when our settings entries change. */
export const CALL_GRACE = 2_000;

const WORD = String.raw`(?:[^\s"']|"[^"]*"|'[^']*')+`;
/** A shell command that makes commits of its own: git commit, merge, pull, cherry-pick, am, revert or rebase (#29). */
export const COMMITS = new RegExp(String.raw`(?:^|[\s;&|("'/\x60])git(?:\s+-[Cc]\s+${WORD}|\s+(?!-[Cc]\s)--?[\w-]+(?:=${WORD})?)*\s+(?:commit|merge|pull|cherry-pick|am|revert|rebase)(?![\w-])`);

/** How long a handed answer has to show in a turn before its delivery reads stalled and goes by the next route. */
export const WAKE_GRACE = 10_000;

/** Completion prompts in a row a session gets for stops that did work and ended on an empty message, before the claim stalls (#82). */
export const COMPLETION_PROMPTS = 3;

/** A gap between two of the 1 s beats, on the wall clock, longer than this is time the Mac slept with the hub up (#908). */
export const SLEPT = 10_000;

/** How soon after a hook's reply the transcript is read for the answers it carried (#906). */
export const SHOWN_SOON = 2_000;

export { said } from './answers.js';

/** The most transcript entries of one turn the core keeps for its stop's records. */
export const TURN_ENTRIES = 5_000;

/** How long a Claude Code prompt whose transcript entry isn't written yet waits for the session's next hook (#567). */
export const PROMPT_PLACE_MS = 3000;

/** The cores the check slots are half of: this machine's, or DEEP_HUB_TEST_CORES's, which only tests set (#965). */
export const CORES = Number(process.env.DEEP_HUB_TEST_CORES) > 0 ? Math.floor(Number(process.env.DEEP_HUB_TEST_CORES)) : availableParallelism();
/** The `mem` pool's size in MB, DEEP_HUB_TEST_MEM_MB's, which only tests set (#3220); this machine's memory less what it keeps without it. */
export const TEST_MEM_MB = Number(process.env.DEEP_HUB_TEST_MEM_MB) > 0 ? Math.floor(Number(process.env.DEEP_HUB_TEST_MEM_MB)) : undefined;

/**
 * The machine's 1-minute load and its idle cores over a timing check's run (#352, #4609): DEEP_HUB_TEST_LOAD and DEEP_HUB_TEST_IDLE name
 * files holding them instead, read afresh each time; only tests set them.
 */
export const machineLoad = (): { load: number; cores: number } => {
  const file = process.env.DEEP_HUB_TEST_LOAD;
  let read = NaN;
  try { if (file) read = Number(readFileSync(file, 'utf8').trim()); } catch { /* unreadable: the machine's own reading */ }
  return { load: file && Number.isFinite(read) ? read : loadavg()[0]!, cores: CORES };
};

export const machineIdle = (): (() => number | null) => {
  const file = process.env.DEEP_HUB_TEST_IDLE;
  if (!file) return idleReading();
  return () => {
    let read = NaN;
    try { read = Number(readFileSync(file, 'utf8').trim()); } catch { read = NaN; }
    return Number.isFinite(read) ? read : null;
  };
};

/** How many ended sessions the core still answers for, newest first. */
export const ENDED_KEPT = 64;


/** An agent whose idle session no answer can wake (caps.wakeIdle): what it is to read reaches it in a held stop or a call's reply. */
export const noWake = (agent: string | undefined): boolean => adapterOf(agent)?.caps.wakeIdle === false;
export const originJoined = (agent: string): boolean => { const origin = (((adapterOf(agent)?.facts as Obj | undefined)?.mapping as Obj | undefined)?.UserPromptSubmit as Obj | undefined)?.origin; return !FOREIGN.has(agent) && isObj(origin) && isObj(origin.join); };
export const stopTurnRead = (agent: string, fields: Readonly<Record<string, unknown>> | undefined): unknown => { const turn = ((adapterOf(agent)?.facts as Obj | undefined)?.stop as Obj | undefined)?.turn; return isObj(turn) && !(typeof turn.elsewhere === 'string' && fields?.[turn.elsewhere]) ? turn.transcript : undefined; };

/** An agent whose own tool calls the adapter doesn't see (caps.nativeTools): its turn shows no work but its claim (#55). */
export const unseenTools = (agent: string | undefined): boolean => adapterOf(agent)?.caps.nativeTools === false;

/** An agent whose own package places an answer in its session, steering a running turn or starting one (caps.steer, caps.startTurn). */
export const placesItself = (agent: string | undefined): boolean => { const caps = adapterOf(agent)?.caps; return caps !== undefined && caps.steer && caps.startTurn; };

/** An agent one of whose processes runs many threads, as its facts' `daemon` says: a process there names no one session. */
export const manyThreads = (agent: string | undefined): boolean => (adapterOf(agent)?.facts as Obj | undefined)?.daemon !== undefined;
export const adapterName = (agent: string): string => (FOREIGN.has(agent) ? agent : ADAPTERS[agent] ?? agent);
export const daemonWords = (agent: string): string | undefined => (!FOREIGN.has(agent) && manyThreads(agent) ? agentWords(agent) : undefined);

/** The commands that take effect only once the OS confirms you (#19), as `you.confirm` names them. */
/** The sign-in command each agent's facts name, by the agent's name as a task would say it (#84). */
export function signInCommands(): Record<string, string> {
  return readFacts<{ commands: Record<string, string> }>('sign-in.json').commands;
}

export const AUTHORITY = new Set(['deep off', 'deep on', 'deep hub stop', 'deep hub use', 'deep setup --undo']);

export type Obj = Record<string, unknown>;

/** The PIDs a test says another process now holds (DEEP_HUB_TEST_PID_REUSE, a JSON list read at each check); only tests set it. */
export const reusedPids = (): number[] => {
  const file = process.env.DEEP_HUB_TEST_PID_REUSE;
  if (!file) return [];
  try { const list = JSON.parse(readFileSync(file, 'utf8')) as unknown; return Array.isArray(list) ? list.filter((n): n is number => Number.isSafeInteger(n)) : []; } catch { return []; }
};

export { isObj };

/** A verdict as the hub records and returns it: the gate's, or its opposite in #1334's planted misjudging build. */
export const misjudged = <V extends { outcome: string; requirements: { outcome: string }[] }>(v: V, plant: Plant | undefined): V => {
  if (plant !== 'judges-claims-wrongly') return v;
  return v.outcome === 'PASS' ? { ...v, outcome: 'FAIL' } : { ...v, outcome: 'PASS', requirements: v.requirements.map((requirement) => ({ ...requirement, outcome: 'PASS' })) };
};

export const isUnder = (path: string, dir: string) => {
  const rel = relative(dir, path);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
};

/** The asks core's refusal as the socket's error@3, with the code that fits what it names. */
export const asRefused = (error: unknown): unknown => {
  if (!(error instanceof AskRefused)) return error;
  const code = error.outcome ? 'not_found' : error.option ? 'enum' : error.field === 'writer' ? 'role' : 'type';
  return new Refused(refusal(code, `/params/${error.option ? 'option' : error.field ?? 'ask'}`, error.message, error.option ?? error.ask ?? ''));
};

/** The watches of monitors a session armed that still run, as its row names them (#997). */
export const watching = (live: Live): string[] => [...live.background.values()].filter((b) => b.watch).map((b) => b.what);

/** The reading a session's row shows while its monitors' watches run (#997). */
export const waitingOn = (watches: string[]): string => `Waiting on its monitor ${backgrounded(watches)}: each event wakes it, and its stop is judged once the watch ends.`;

/**
 * Where the hub writes a file of a run into its checkout, by the file's path there: its folder, resolved through any
 * link the snapshot holds, must still lie in the checkout (#1018), or nothing is written and the run never starts.
 */
export function inCheckout(cwd: string, path: string, what: string): string {
  const file = join(cwd, path);
  let folder = dirname(file);
  while (!existsSync(folder)) folder = dirname(folder);
  if (!`${realpathSync(folder)}${sep}`.startsWith(`${realpathSync(cwd)}${sep}`) || !`${file}${sep}`.startsWith(`${cwd}${sep}`)) throw Error(`${what} ${path} lies outside its checkout`);
  return file;
}
/** An approved file of a run, written into its checkout from its bytes (#322): never through a link the snapshot holds, at its folder or at its temporary name. */
export function writeApproved(cwd: string, path: string, bytes: Uint8Array, mode: number): void {
  const file = inCheckout(cwd, path, 'the approved file');
  mkdirSync(dirname(file), { recursive: true });
  rmSync(`${file}.tmp`, { force: true });
  writeFileSync(`${file}.tmp`, bytes, { mode, flag: 'wx' });
  renameSync(`${file}.tmp`, file);
}

/** Background work as a session's row names it: each command in backticks, cut at 80 characters (#907). */
export const backgrounded = (what: string[]): string => what.map((w) => `\`${w.length > 80 ? `${w.slice(0, 80)}…` : w}\``).join(', ');
export const waitsFor = (checks: string[], background: string[]): string => {
  const [waits, starts] = checks.length === 1 ? ['waits', 'starts'] : ['wait', 'start'];
  return `${checks.join(', ')} ${waits} for ${backgrounded(background)} in the background, and ${starts} once it ends or 30 minutes from this stop.`;
};

/** The tool kinds that only read: a turn of them alone, begun by your question, is an answer. */
export const READS = new Set(['read', 'search', 'fetch']);

/** What Claude Code queues for another session's message, a subagent's report, a task's notice or a channel's event (#3405): never typed. */
export const AUTOMATIC_QUEUED = /<task-notification>|^\s*<(?:cross-session-message|agent-message|channel)\b/;

/**
 * What `<dir>/rules.json` says calls do: the effect classes each `effect:` guard entry stands for, by the entry's
 * name, and the class its `classes` give a tool, as deep-hook reads them.
 */
let rulesSeen: { key: string; value: ReturnType<typeof readEffects> } | undefined;

export function effectEntries(dir: string): ReturnType<typeof readEffects> {
  const file = join(dir, 'rules.json');
  const key = `${file}\0${statKey(file)}`;
  if (rulesSeen?.key !== key) rulesSeen = { key, value: readEffects(dir) };
  return rulesSeen.value;
}

function readEffects(dir: string): { effects: Map<string, string[]>; tools: Map<string, string> } {
  const effects = new Map<string, string[]>();
  const rules = readJson(join(dir, 'rules.json'));
  const entries = isObj(rules) && isObj(rules.entries) ? rules.entries : rules;
  for (const [name, entry] of Object.entries(isObj(entries) ? entries : {})) {
    const effect = isObj(entry) && typeof entry.match === 'string' ? /^effect:([\w-]+)$/.exec(entry.match)?.[1] : undefined;
    if (effect) effects.set(name, [effect]);
  }
  return { effects, tools: new Map(Object.entries(isObj(rules) && isObj(rules.classes) ? rules.classes : {}).map(([tool, c]) => [tool, String(c)])) };
}

/**
 * A call's tool.before as a person reads it, and whether it sends: a shell call that opens a pull request, one the
 * `effect:` guard entries deep-hook matched read as a push, merge, dispatch, send or delete, or an MCP tool whose
 * facts give it such an effect.
 */
export function callOf(d: Obj, { effects, tools }: ReturnType<typeof effectEntries>): { label: string; send: boolean; pr: boolean } {
  const kind = String(d.kind);
  const command = typeof d.command === 'string' ? d.command : undefined;
  const matched = (Array.isArray(d.matched) ? d.matched : []).flatMap((n) => effects.get(String(n)) ?? []);
  const pr = kind === 'shell' && command !== undefined && prCommands(command).some((pr) => pr.verb === 'create');
  // An MCP tool sends when its facts give it such an effect, or when it counts as send or destructive, by its facts or your rules.json.
  const counts = kind === 'mcp' ? tools.get(`mcp__${String(d.server)}__${String(d.tool)}`) ?? d.counts : undefined;
  const send = pr || matched.some((c) => EFFECTS.has(c)) || (kind === 'mcp' && ((typeof d.effect === 'string' && EFFECTS.has(d.effect)) || counts === 'send' || counts === 'destructive'));
  const paths = Array.isArray(d.paths) ? d.paths.map(String).join(', ') : '';
  const label = kind === 'shell' ? `Bash \`${command ?? ''}\`` : kind === 'mcp' ? `${String(d.server)} ${String(d.tool)}` : `${kind} ${paths}`;
  return { label, send, pr };
}

/** How long a home's mods, once read, stand without a change to what they're listed from. */
export const MODS_MS = 300_000;

/** The key an identical send matches by: a shell call's command, an MCP call's tool and the digest of its input (#1033). */
export const sendKey = (tool: string, command: string | undefined, input: unknown): string => (command !== undefined ? `shell:${command}` : `mcp:${tool}#${sha256Hex(canonicalize((input ?? null) as JsonValue))}`);

/** How long the gate waits on the forge for a cut-off send's result (#85): well inside the gate's 10 s hold. */
export const PULL_LOOKUP_MS = 4000;

/**
 * In a query over a session's events `e`: not a child session's stop (a subagent's agent.stop@5, which names the
 * child). A child's stop is no turn end of the session, so it never bounds a turn, ends a hold or carries a parked line.
 */
export const OWN_TURN = "NOT (e.kind = 'agent.stop' AND json_extract(e.data, '$.child') IS NOT NULL)";

export const holdsTurns = (data: Obj): boolean => data.owner === 'you' || ['sign_in_required', 'token_refresh_failed', 'plan_window_spent', 'refusal'].includes(String(data.cause));

const testFacts = process.env.DEEP_HUB_TEST_FACTS;
const loadedFacts = (testFacts ? readdirSync(testFacts).filter((f) => f.endsWith('.facts.json')).map((f) => JSON.parse(readFileSync(join(testFacts, f), 'utf8')) as unknown) : factsFiles().map((f) => readFacts(f))) as { agent?: unknown; providers?: unknown; mapping?: Record<string, { kind?: unknown } | null> }[];
const factsByAdapter = new Map(loadedFacts.flatMap((f) => (typeof f.agent === 'string' ? [[f.agent, f] as const] : [])));
const factsAtLoad = (agent: string | undefined) => (agent === undefined || FOREIGN.has(agent) ? undefined : factsByAdapter.get(ADAPTERS[agent] ?? agent));
export const relaysOthers = (agent: string | undefined): boolean => factsAtLoad(agent)?.providers !== undefined;
const promptsInRoot = (agent: string): boolean => Object.values(factsAtLoad(agent)?.mapping ?? {}).some((m) => m?.kind === 'subagent.start');
export const CHILD_PROMPT_AGENTS = [...new Set([...Object.keys(ADAPTERS), ...factsByAdapter.keys()])].filter(promptsInRoot);
/** A prompt a subagent got, which its hook names with the root's session ID and an agent_id: its agent's facts map a subagent's start. */
export const childPrompt = (meta: HookMeta): boolean => Boolean(meta.fields?.agent_id) && promptsInRoot(meta.agent);

/**
 * The record, killed with SIGKILL right after the append a test names (DEEP_HUB_TEST_CRASH): job.recorded, once a
 * job is recorded and before anything of it starts; job.started, once a job's process is tracked and before its
 * prompt is written. Only tests set it.
 */
/** The record, with its append replaced. */
/** The words an automatic continue of a stopped session goes into it with (#85). */
export function continueText(because: string, task: string | null): string {
  return because === 'task_closed' ? `DeepBuild: the task that blocked this session, ${task ?? ''}, closed. Continue where you left off.`
    : because === 'context_overflow' ? 'DeepBuild: this turn overflowed the context. Compact, then continue where you left off; this is its one automatic re-send.'
      : 'DeepBuild: this turn stopped on a dropped connection or an overloaded service. Continue where you left off; this is its one automatic continue.';
}

function withAppend(record: RecordStore, append: RecordStore['append']): RecordStore {
  return new Proxy(record, {
    get: (target, key) => {
      if (key === 'append') return append;
      const value = Reflect.get(target, key, target) as unknown;
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  });
}

/** The record's methods that read it, each counted as one query. */
const RECORD_READS = ['raw', 'read', 'table', 'session', 'resolve', 'startSlice', 'loadLearned'];

/** The queries one call runs (#1576): each read of the record made inside `counting`, its work's own and no other's. */
const queries = new AsyncLocalStorage<{ n: number }>();
export async function counting(call: () => Promise<Record<string, unknown>>): Promise<Record<string, unknown>> {
  const count = { n: 0 };
  const result = await queries.run(count, call);
  return { ...result, queries: count.n };
}
/** The record, each read counted against the call it runs for, if one counts (#1576). */
export function counted(record: RecordStore): RecordStore {
  const reads = new Set([...RECORD_READS, 'rows']);
  return new Proxy(record, {
    get: (target, key) => {
      const value = Reflect.get(target, key, target) as unknown;
      if (typeof value !== 'function') return value;
      const bound = (value as (...a: unknown[]) => unknown).bind(target);
      if (typeof key !== 'string' || !reads.has(key)) return bound;
      return (...args: unknown[]) => {
        const count = queries.getStore();
        if (count) count.n++;
        return bound(...args);
      };
    },
  });
}

/**
 * The record, each read it serves first logged to `file` as a JSON line: when it began, the method, and its SQL with
 * its bound values, or its arguments (DEEP_HUB_TEST_READS, #823). Only tests set it.
 */
export function readsLogged(record: RecordStore, file: string): RecordStore {
  writeFileSync(file, '');
  const reads = new Set(RECORD_READS);
  return new Proxy(record, {
    get: (target, key) => {
      const value = Reflect.get(target, key, target) as unknown;
      if (typeof value !== 'function') return value;
      const bound = (value as (...a: unknown[]) => unknown).bind(target);
      if (typeof key !== 'string' || !reads.has(key)) return bound;
      return (...args: unknown[]) => {
        // A raw read's bound values follow its SQL, so a read of an ask names its ID whether the ID is in the text or bound.
        const query = key === 'raw' ? (Array.isArray(args[1]) && args[1].length ? `${String(args[0])} -- ${JSON.stringify(args[1])}` : args[0]) : JSON.stringify(args);
        appendFileSync(file, `${JSON.stringify({ at: Date.now(), via: key, query })}\n`);
        return bound(...args);
      };
    },
  });
}

/**
 * The write an append runs inside (#1577): its receipt, until an event carrying it out takes it, the last position it
 * reached, and what it does as it ends (spending its signature's once-only ID).
 */
export interface Write { receipt?: Receipt; effects: readonly string[]; carried: boolean; done: boolean; last: number; after: (() => void)[] }
export const writing = new AsyncLocalStorage<Write>();

/** The record whose appends inside a write carry its receipt, on the first event that carries the write out. */
export function receipting(record: RecordStore): RecordStore {
  return withAppend(record, async (connection, input, given) => {
    const w = writing.getStore();
    const live = w && !w.done ? w : undefined;
    const receipt = given ?? (live?.receipt && !live.carried && live.effects.includes(input.kind) ? live.receipt : undefined);
    const appended = await record.append(connection, input, receipt);
    if (live) {
      if (receipt && !given && !appended.existing) live.carried = true;
      live.last = Math.max(live.last, appended.log_pos);
    }
    return appended;
  });
}

/** The record, calling `appended` after each append it took, and waiting for what it returns. */
export function streamed(record: RecordStore, appended: (input: EventInput, connection: Connection) => Promise<unknown> | undefined): RecordStore {
  return withAppend(record, async (connection, input) => {
    const event = await record.append(connection, input);
    await appended(input, connection);
    return event;
  });
}

export function crashing(record: RecordStore, point: string): RecordStore {
  const jobs = new Set<string>();
  const append: RecordStore['append'] = async (connection, input) => {
    // `before:<kind>`: the hub dies before it appends an event of that kind, after what the call that appends it does next.
    if (point === `before:${input.kind}`) {
      await new Promise((done) => setTimeout(done, 50));
      process.kill(process.pid, 'SIGKILL');
    }
    // `slow:<kind>`: an event of that kind takes 300 ms to append.
    if (point === `slow:${input.kind}`) await new Promise((done) => setTimeout(done, 300));
    const event = await record.append(connection, input);
    const run = isObj(input.data) ? String(input.data.job ?? input.data.run) : '';
    if (input.kind === 'job.recorded') jobs.add(run);
    if ((point === 'job.recorded' && input.kind === 'job.recorded') || (point === 'job.started' && input.kind === 'process.tracked' && jobs.has(run))) process.kill(process.pid, 'SIGKILL');
    return event;
  };
  return withAppend(record, append);
}
/**
 * A wait on `key`, woken by whoever wakes `waits` for it, by the hub stopping or after `ms`. It counts from the
 * call, so a wake that comes while the caller still reads what it waits on isn't missed; `cancel` ends it.
 */
export function wakeable(waits: Map<string, Set<() => void>>, key: string, ms: number): { woken: Promise<void>; cancel: () => void } {
  const set = waits.get(key) ?? new Set();
  waits.set(key, set);
  let wake = (): void => undefined;
  const woken = new Promise<void>((done) => {
    wake = () => {
      clearTimeout(timer);
      set.delete(wake);
      if (!set.size && waits.get(key) === set) waits.delete(key);
      done();
    };
  });
  const timer = setTimeout(wake, Math.max(0, ms));
  set.add(wake);
  return { woken, cancel: wake };
}
/**
 * The login plan of a Claude Code home (#1033), read again only after MODS_MS or once a file a sign-in rewrites
 * changes: each read starts claude, about 175 ms of CPU, on every Claude Code session's start.
 */
export function planOf(plansSeen: Map<string, { key: string; at: number; plan: Promise<unknown> }>, now: () => number, home: string): Promise<unknown> {
  const claude = claudeOnPath(process.env);
  if (!claude) return Promise.resolve(undefined);
  const files = [join(home, '.credentials.json'), join(home, '..', '.claude.json'), join(home, '.claude.json')];
  const key = JSON.stringify([claude, ...files.map(statKey)]);
  const seen = plansSeen.get(home);
  if (seen && seen.key === key && now() - seen.at < MODS_MS) return seen.plan;
  const plan = loginPlan(claude, { ...process.env, ...(home ? { CLAUDE_CONFIG_DIR: home } : {}) });
  plansSeen.set(home, { key, at: now(), plan });
  return plan;
}
const UTILITY_KINDS = new Set(['http_chat', 'http_messages', 'local_http']);
const positiveWhole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n <= 0xffff_ffff;
function utilityModelOf(u: unknown): UtilityModel | undefined {
  if (!isObj(u) || typeof u.kind !== 'string' || !UTILITY_KINDS.has(u.kind) || typeof u.url !== 'string' || typeof u.model !== 'string' || !u.model || u.model.length > 8192) return undefined;
  return {
    kind: u.kind as UtilityModel['kind'], url: u.url, model: u.model,
    ...(typeof u.secret_handle === 'string' && u.secret_handle ? { secret_handle: u.secret_handle } : {}),
    max_tokens: positiveWhole(u.max_tokens) ? u.max_tokens : 512, timeout_ms: positiveWhole(u.timeout_ms) ? u.timeout_ms : 10_000,
  };
}
/** What setup wrote to <root>/config.json for the runner: the login shell's PATH and the plan's reserve. */
export function hubConfig(dir: string): { loginPath: string; reservePct: number; rules: { margin: number; windowMs: number }; acceptance: { slots: number; gateKey: string | null }; reading: { after: number; everyMs: number }; yours: string[]; utilityModel?: UtilityModel } {
  let c: Obj = {};
  try { c = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')) as Obj; } catch { /* none yet: no binary resolves, so every job is refused saying so */ }
  const runner = isObj(c.runner) ? c.runner : {};
  const plan = isObj(c.plan) ? c.plan : {};
  // Standing rules are judged at this margin over this window (#23): the design's 1.5 and 30 days unless you set them.
  const rules = isObj(c.rules) ? c.rules : {};
  const utilityModel = utilityModelOf(c.utility_model);
  return {
    loginPath: typeof runner.login_path === 'string' ? runner.login_path : '',
    reservePct: typeof plan.reserve_pct === 'number' ? plan.reserve_pct : 10,
    rules: { margin: typeof rules.margin === 'number' ? rules.margin : 1.5, windowMs: (typeof rules.window_days === 'number' ? rules.window_days : 30) * DAY },
    // The issues that run at once, and the gate identity's key (#1325): with none, a swap goes to you.
    acceptance: { slots: isObj(c.acceptance) && typeof c.acceptance.slots === 'number' ? c.acceptance.slots : 1, gateKey: isObj(c.gate) && typeof c.gate.key === 'string' ? c.gate.key : null },
    reading: { after: isObj(c.reading) && typeof c.reading.after_sessions === 'number' ? c.reading.after_sessions : 10, everyMs: (isObj(c.reading) && typeof c.reading.every_hours === 'number' ? c.reading.every_hours : 6) * HOUR },
    yours: isObj(c.github) && Array.isArray(c.github.yours) ? c.github.yours.map(String) : [],
    ...(utilityModel ? { utilityModel } : {}),
  };
}

/**
 * The pictures a taste call's evidence lists (#3234), by SHA-256 in its order: the manifest `{pictures: [{sha256, size}]}`
 * the ask is pinned to, in the evidence store. Undefined when the pin is no such manifest.
 */
export function picturesListed(store: string, evidence: string): string[] | undefined {
  try {
    const listed = (JSON.parse(readFileSync(join(store, evidence.slice(0, 2), evidence.slice(2)), 'utf8')) as { pictures?: unknown }).pictures;
    if (!Array.isArray(listed)) return undefined;
    const shas = listed.map((p) => (p && typeof p === 'object' ? (p as { sha256?: unknown }).sha256 : undefined));
    return shas.every((sha) => typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha)) ? (shas as string[]) : undefined;
  } catch {
    return undefined;
  }
}

export function lazyServices<T extends Record<string, () => unknown>>(read: T): { [K in keyof T]: ReturnType<T[K]> } {
  return Object.defineProperties({}, Object.fromEntries(Object.entries(read).map(([key, get]) => [key, { get }]))) as { [K in keyof T]: ReturnType<T[K]> };
}

export async function beatGap(owner: object, beat: { wall: number; mono: number; at: number; beating: boolean }, now: { wall: number; mono: number; at: number }, away: (from: number, to: number) => Promise<unknown>, record: (data: { from: number; to: number; slept_ms: number }) => Promise<unknown>): Promise<void> {
  const asleep = beat.beating ? now.wall - beat.wall : now.wall - beat.wall - (now.mono - beat.mono);
  if (asleep > SLEPT) await away(beat.beating ? beat.at : now.at - asleep, now.at);
  await noteSleep(owner, now.at - beat.at - (now.mono - beat.mono), beat.beating ? beat.at : undefined, now.at, record);
}

const sleeps = new WeakMap<object, { from: number; to: number; ms: number }[]>();

async function noteSleep(owner: object, gap: number, beatAt: number | undefined, at: number, record: (data: { from: number; to: number; slept_ms: number }) => Promise<unknown>): Promise<void> {
  const ms = Math.round(gap);
  if (ms <= SLEPT) return;
  const list = sleeps.get(owner) ?? [];
  list.push({ from: beatAt ?? at - ms, to: at, ms });
  sleeps.set(owner, list.slice(-1024));
  await record({ from: beatAt ?? at - ms, to: at, slept_ms: ms });
}

export const sleptBetween = (owner: object, from: number, to: number): number =>
  (sleeps.get(owner) ?? []).filter((z) => z.to > from && z.from < to).reduce((ms, z) => ms + Math.min(z.ms, z.to - Math.max(z.from, from)), 0);
