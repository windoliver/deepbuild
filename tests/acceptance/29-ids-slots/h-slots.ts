// Test-side tools for the slots group of #29's criteria (README): a world whose repo has a test suite (`npm test`), the
// drafted checks the kernel is handed, and optionally a lease script of its own; git worktrees of it; the hub as a
// process with the test settings each test names (DEEP_HUB_TEST_CORES, DEEP_HUB_TEST_CLOCK_STEPS); and a Claude Code
// session whose Bash calls run in its own shell, a child of its Claude Code process, as a real session's do.
//
// Everything else is #29's harness (tests/acceptance/29/h-d.ts), imported as is: the world, the record read back
// through the hub's socket, the transcript and hook payloads, and cleanup by PID. Nothing here stands in for DeepBuild:
// every reading comes from the real hub, deep-hook and CLI. `startHubWith` is h-d's `startHub` with an environment of
// the test's own (same repo, same license).
//
// Safety: every folder is under /tmp/dh29-*; HOME is the world's; no network, no model, no real `claude`; processes a
// test starts are stopped by PID only (h-d's `own` and `cleanup`).

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CLI, DEEP_HOOK, NODE, REPO, childEnv, decision, makeWorld, own, parseObject, req, Session, sleep, allEvents,
  type Draft, type Ev, type Hub, type Line, type Ran, type Requirement, type World,
} from '../29/h-d.ts';

export const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
export const DAY = 86_400_000;

/** The drafted check every definition here names: it prints, reads src/auth.ts, takes `seconds`, then passes. */
export const SLOT_CHECK = '.deepbuild/checks/slot.sh';
const SLOT_BYTES = (seconds: number) => `#!/bin/sh\n# Drafted check: the change works. It reads the file the change edits, so its key is that file's.\necho "slot check started"\ncat src/auth.ts >/dev/null\nsleep ${seconds}\necho "slot check passed"\n`;
/** The repo's test suite, `npm test`: logs its start and end to $SUITE_LOG when set, takes $SUITE_MS, exits $SUITE_EXIT (a failed timing test, it says). */
const SUITE = `// The repo's test suite (npm test). Writes nothing unless SUITE_LOG names a file outside the repo.
const { appendFileSync } = require('node:fs');
const log = process.env.SUITE_LOG;
const tag = process.env.SUITE_TAG || 'suite';
const note = (at) => { if (log) appendFileSync(log, JSON.stringify({ tag, at, ts: Date.now(), pid: process.pid }) + '\\n'); };
note('start');
console.log('suite: 3 tests');
if (Number(process.env.SUITE_EXIT || 0) !== 0) console.log('FAIL timing: the cart renders in 41 ms, over its 16 ms budget');
setTimeout(() => { note('end'); process.exit(Number(process.env.SUITE_EXIT || 0)); }, Number(process.env.SUITE_MS || 1500));
`;
/**
 * The repo's own lease script, at `scripts/lease` (deep-hook's name for it): it notes each command it is handed in
 * $LEASE_LOG, then runs it under `deep lease`, as DeepBuild's own scripts/lease does once it holds its grant.
 */
const LEASE_SCRIPT = '#!/bin/sh\n# This repo\'s lease script: every heavy command shares the machine through it.\nset -eu\nif [ -n "${LEASE_LOG:-}" ]; then printf \'%s\\n\' "$*" >> "$LEASE_LOG"; fi\nexec deep lease -- "$@"\n';

/** A definition for a prompt: one requirement, R1, judged by `check` (a drafted file under .deepbuild/), on_base passes. */
export function draft(ask: string, check: string = SLOT_CHECK, more: Partial<Requirement> & { command?: string } = {}): Draft {
  const r: Requirement = req('R1', `${ask}: the change works`, { check, on_base: 'passes', ...more });
  return { ask, requirements: [r], deliverables: ['src/auth.ts'], budget: null };
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

export interface SlotWorld extends World { shim: string }
/**
 * h-d's world, its repo given a test suite (`npm test` runs suite.js), the drafted slot check taking `checkSeconds`,
 * and, when `leaseScript`, an executable `scripts/lease`; committed on main. `shim` holds a `deep` that runs the CLI.
 */
export function slotWorld(o: { drafts: Draft[]; checkSeconds?: number; leaseScript?: boolean; files?: Record<string, string> }): SlotWorld {
  const w = makeWorld({ drafts: o.drafts });
  const put = (path: string, bytes: string, mode?: number) => {
    mkdirSync(dirname(join(w.repo, path)), { recursive: true });
    writeFileSync(join(w.repo, path), bytes);
    if (mode) chmodSync(join(w.repo, path), mode);
  };
  put('package.json', `${JSON.stringify({ name: 'shop', version: '1.0.0', private: true, scripts: { test: 'node suite.js' } }, null, 2)}\n`);
  put('suite.js', SUITE);
  put(SLOT_CHECK, SLOT_BYTES(o.checkSeconds ?? 1), 0o755);
  if (o.leaseScript) put('scripts/lease', LEASE_SCRIPT, 0o755);
  for (const [path, bytes] of Object.entries(o.files ?? {})) put(path, bytes);
  git(w.repo, ['add', '-A']);
  git(w.repo, ['commit', '-q', '-m', 'suite, slot check']);
  const shim = join(w.tmp, 'bin');
  mkdirSync(shim, { recursive: true });
  writeFileSync(join(shim, 'deep'), `#!/bin/sh\nexec '${NODE}' '${CLI}' "$@"\n`, { mode: 0o755 });
  return { ...w, base: git(w.repo, ['rev-parse', 'HEAD']), shim };
}
/** A git worktree of the world's repo on a branch of its own, as a world whose sessions work there. */
export function worktree(w: SlotWorld, name: string): SlotWorld {
  const dir = join(w.tmp, name);
  git(w.repo, ['worktree', 'add', '-q', '-b', name, dir]);
  return { ...w, repo: realpathSync(dir) };
}

/** h-d's startHub, with `env` beside its test settings (DEEP_HUB_TEST_CORES, DEEP_HUB_TEST_CLOCK_STEPS and the like). */
export async function startHubWith(w: World, env: Record<string, string>): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], {
    cwd: REPO, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, ...env }),
  });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    sleep(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start with ${JSON.stringify(env)}: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

// ---- The session's own Claude Code process: its hooks and its shell (fixtures/agent.mjs).
class Shell {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Ran) => void>();
  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line)) { own(Number(line.pid)); continue; }
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line as unknown as Ran);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ code: null, signal: null, stdout: '', stderr: 'the session\'s agent process exited', ms: 0, timedOut: false, ended: Date.now() });
      }
    });
  }
  static start(w: SlotWorld): Shell {
    const env = childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: w.repo, PATH: `${w.shim}:${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}` });
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env, stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    return new Shell(child);
  }
  run(c: { program?: string; args: readonly string[]; cwd: string; input?: string; timeoutMs: number; env?: Record<string, string> }): Promise<Ran> {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin!.write(`${JSON.stringify({ n, ...c })}\n`);
    });
  }
}

let calls = 0;
const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });

/** What one Bash call did: deep-hook's PreToolUse, and when it let the call go, the command the shell ran and how it ended. */
export interface Bashed { before: Ran; allowed: boolean; command?: string; result?: Ran; after?: Ran }

/**
 * h-d's Claude Code session, every hook fired from the session's own process here (so the hub binds the session to
 * it), with Bash calls run by that process's shell: the command as deep-hook's PreToolUse left it (its updatedInput,
 * when it rewrote the call), as Claude Code runs it.
 */
export class ShellSession extends Session {
  private readonly shell: Shell;
  constructor(w: SlotWorld) {
    super(w);
    this.shell = Shell.start(w);
  }
  override async hook(event: string, fields: Line = {}, timeoutMs = 150_000): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    const ran = await this.shell.run({ args: ['claude-code', event], cwd: this.cwd, input: JSON.stringify(body), timeoutMs });
    this.hooks.push({ event, ran });
    return ran;
  }
  /** One Bash call: tool_use, PreToolUse, and, when allowed, the command (as rewritten) in the session's shell, tool_result and PostToolUse. */
  async bash(command: string, o: { env?: Record<string, string>; timeoutMs?: number } = {}): Promise<Bashed> {
    const id = `toolu_${randomBytes(10).toString('hex')}${++calls}`;
    const input = { command, description: 'Run the test suite' };
    this.entry(assistant([{ type: 'tool_use', id, name: 'Bash', input }], 'tool_use'));
    const before = await this.hook('PreToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id });
    if (decision(before) !== 'allow') return { before, allowed: false };
    const rewritten = parseObject(before.stdout.trim())?.hookSpecificOutput?.updatedInput?.command;
    const ran = typeof rewritten === 'string' ? rewritten : command;
    const result = await this.shell.run({ program: '/bin/sh', args: ['-c', ran], cwd: this.cwd, timeoutMs: o.timeoutMs ?? 180_000, ...(o.env ? { env: o.env } : {}) });
    const response = { stdout: result.stdout, stderr: result.stderr, interrupted: false, isImage: false };
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: `${result.stdout}${result.stderr}`, is_error: result.code !== 0 }] }, toolUseResult: response });
    const after = await this.hook('PostToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id, tool_response: response, duration_ms: Math.round(result.ms) });
    return { before, allowed: true, command: ran, result, after };
  }
}

// ---- Reading the record.
/** A session's handle as the hub's lease table holds it: `session:` and the session ID's letters and digits. */
export const holderOf = (s: Session): string => `session:${s.id.replace(/[^0-9A-Za-z]/g, '')}`;
/** The claims a session made after a log position, in log order, by handle (`claim:<id>`). */
export const claimsOf = (events: readonly Ev[], s: Session, after = 0): string[] =>
  events.filter((e) => e.kind === 'claim.made' && e.session === s.id && e.log_pos > after).map((e) => `claim:${e.id}`);
/** The runs a claim started of a check: run.started events naming both. */
export const runsFor = (events: readonly Ev[], claim: string, check: string): Ev[] =>
  events.filter((e) => e.kind === 'run.started' && e.data?.claim === claim && e.data?.check === check);
/** A run's run.finished, or none yet. */
export const finishedOf = (events: readonly Ev[], run: string): Ev | undefined => events.find((e) => e.kind === 'run.finished' && e.data?.run === run);
/** The newest verdict.made for a claim. */
export const verdictOf = (events: readonly Ev[], claim: string): Ev | undefined => events.filter((e) => e.kind === 'verdict.made' && (e.data?.claim === claim || e.subject === claim)).at(-1);
/** Each cpu.slot lease the table granted, with its holder, key and the times it was granted and released (Infinity while held). */
export function slotLeases(events: readonly Ev[]): { id: string; holder: string; key: string; from: number; to: number }[] {
  return events.filter((e) => e.kind === 'lease.acquired' && e.data?.resource?.kind === 'cpu.slot').map((e) => {
    const end = events.find((x) => (x.kind === 'lease.released' || x.kind === 'lease.stale') && x.subject === e.subject);
    return { id: String(e.subject), holder: String(e.data.holder), key: String(e.data.resource.key), from: e.ts, to: end ? end.ts : Infinity };
  });
}
/** The most `[from, to]` spans that overlap at one instant; an end at the same ms as a start doesn't overlap it. */
export function maxOverlap(spans: readonly [number, number][]): number {
  const edges = spans.flatMap(([s, e]) => [[s, 1], [e, -1]] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0;
  let best = 0;
  for (const [, d] of edges) { cur += d; best = Math.max(best, cur); }
  return best;
}
/** The suite's log: one line per start and end, by tag. */
export function suiteLog(file: string): { tag: string; at: 'start' | 'end'; ts: number; pid: number }[] {
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  return text.split('\n').filter(Boolean).map((l) => JSON.parse(l) as { tag: string; at: 'start' | 'end'; ts: number; pid: number });
}
/** Waits until the suite log shows `tag` at `at`, or `timeoutMs` passes. */
export async function suiteAt(file: string, tag: string, at: 'start' | 'end', timeoutMs = 60_000): Promise<boolean> {
  for (const until = Date.now() + timeoutMs; Date.now() < until; await sleep(50)) if (suiteLog(file).some((l) => l.tag === tag && l.at === at)) return true;
  return false;
}
/** Reads the log until `done` holds or `timeoutMs` passes; the last read either way. */
export async function until(hub: Hub, done: (events: Ev[]) => boolean, timeoutMs = 120_000): Promise<Ev[]> {
  for (const end = Date.now() + timeoutMs; ;) {
    const events = await allEvents(hub);
    if (done(events) || Date.now() > end) return events;
    await sleep(300);
  }
}
