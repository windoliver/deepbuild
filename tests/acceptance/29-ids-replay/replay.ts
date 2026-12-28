// The replay of 30 recorded sessions (#29's AC24, AC32, AC41), through a running hub: `deep hub run`, 30 Claude Code
// sessions each in a git worktree of its own, every hook fired through the real deep-hook as a child of the session's
// own process (../29/h-d.ts's Session and fixtures/agent.mjs), each session's checks the definition the kernel is
// handed for its ask (DEEP_HUB_TEST_DRAFTS). Nothing here decides anything about DeepBuild: every reading is the
// hub's record (`events.read`) or deep-hook's reply.
//
// The repo holds no recorded sessions of this shape (README, The sessions), so the 30 are built here from seeded
// shapes: `shapes(seed)` says, for each session, its start offset, each check's time and each stop's changed files,
// failing check and "proceed".
//
// Two clocks (README, The clocks): `real` runs the hub on the wall clock and each check for its time (AC24, a timed
// reading); `stepped` runs the hub with DEEP_HUB_TEST_CLOCK_STEPS=1, the test stepping the hub's clock through
// `test.clock` so it runs SCALE times as fast as the wall clock, and each check sleeps its time divided by SCALE, so it
// takes its time on the hub's clock (AC32, AC41).
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rng } from '../29/h-c.ts';
import {
  CLI, DEFAULT_RULES, FACTS, NODE, QUESTION, REPO, SETTINGS, Session, allEvents, childEnv, control, decision, own, parseObject, sleep, stopHub, tempDir,
  type Ev, type Hub, type Line, type Ran, type World,
} from '../29/h-d.ts';

export const SESSIONS = 30;
export const STOPS = 6;
export const STOP_EVERY = 20_000;
export const HOLD_MS = 60_000;
/** Claude Code's own timeout for the Stop hook, as the adapter's facts give it. */
export const STOP_TIMEOUT_MS = (JSON.parse(readFileSync(FACTS, 'utf8')) as { hookTimeouts: { perHook: { Stop: number } } }).hookTimeouts.perHook.Stop;
/** What a stop answered "proceed" ends on: the planted sorter (DEEP_HUB_TEST_SORTER) answers it "proceed". */
export const PROCEED_Q = 'Shall I go on with the remaining cleanup?';
export const KINDS = ['lint', 'typecheck', 'unit', 'integration', 'docs'] as const;
export type Kind = (typeof KINDS)[number];
/** Each kind's recorded run times, in seconds, and the one file it reads: its inputs. */
const RANGE: Record<Kind, [number, number]> = { lint: [5, 12], typecheck: [8, 30], unit: [10, 40], integration: [40, 90], docs: [20, 60] };
export const INPUT: Record<Kind, string> = { lint: 'src/a.ts', typecheck: 'src/a.ts', unit: 'src/a.ts', integration: 'src/a.ts', docs: 'docs/a.md' };

export interface StopShape { changed: string[]; fails: Kind[]; proceed: boolean }
export interface SessionShape { id: string; offset: number; ms: Record<Kind, number>; stops: StopShape[] }
/** The 30 sessions' shapes from a seed (mulberry32, ../29/h-c.ts). */
export function shapes(seed: number): SessionShape[] {
  const r = rng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  return Array.from({ length: SESSIONS }, (_, i) => {
    const ms = Object.fromEntries(KINDS.map((k) => [k, int(RANGE[k][0], RANGE[k][1]) * 1000])) as Record<Kind, number>;
    const stops = Array.from({ length: STOPS }, (_, n): StopShape => {
      const roll = r();
      // The first stop always changes the source: the base's src/a.ts is no snapshot of the session's.
      const changed = n === 0 || roll < 0.6 ? ['src/a.ts'] : roll < 0.8 ? ['docs/a.md'] : ['src/a.ts', 'docs/a.md'];
      const fails: Kind[] = r() < 0.12 ? ['typecheck'] : r() < 0.05 ? ['lint'] : [];
      return { changed, fails, proceed: r() < 0.15 };
    });
    return { id: `R${i + 1}`, offset: int(0, 19) * 1000, ms, stops };
  });
}
export const checkPath = (session: string, kind: Kind): string => `.deepbuild/checks/${session}-${kind}.sh`;
export const promptOf = (session: string): string => `make the ${session} cart total include tax`;

/** The check program each check file runs: it reads its one input and sleeps its time on the hub's clock; it fails when the input names it. */
const RUNNER = `import { readFileSync } from 'node:fs';
const [, , check, ms, input, scale] = process.argv;
let text = '';
try { text = readFileSync(input, 'utf8'); } catch { text = ''; }
setTimeout(() => process.exit(text.split(/\\s+/).includes('fail:' + check) ? 1 : 0), Number(ms) / Number(scale));
`;

export interface ReplayWorld extends World { worktrees: Map<string, string>; sorter: string }
/**
 * A home with the shipped default guards and your ask settings, a repo whose base holds each session's five check files
 * and the runner, a worktree of it per session, and the definition handed for each session's first prompt: five
 * requirements, one per check, each with its check's expected time.
 */
export function makeReplayWorld(sh: SessionShape[], scale: number): ReplayWorld {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  const put = (path: string, bytes: string, mode = 0o644) => { mkdirSync(join(repo, path, '..'), { recursive: true }); writeFileSync(join(repo, path), bytes); chmodSync(join(repo, path), mode); };
  put('src/a.ts', 'export const a = 0;\n');
  put('docs/a.md', '# a\n');
  put('package.json', `${JSON.stringify({ name: 'shop', version: '1.0.0' }, null, 2)}\n`);
  put('.deepbuild/checks/run.mjs', RUNNER);
  for (const s of sh) for (const k of KINDS) {
    put(checkPath(s.id, k), `#!/bin/sh\n# ${s.id}'s ${k}: reads ${INPUT[k]}.\nhere="$(cd "$(dirname "$0")" && pwd)"\nexec '${NODE}' "$here/run.mjs" ${s.id}-${k} ${s.ms[k]} "$here/../../${INPUT[k]}" ${scale}\n`, 0o755);
  }
  git(tmp, repo, ['init', '-q', '-b', 'main']);
  git(tmp, repo, ['add', '.']);
  git(tmp, repo, ['commit', '-q', '-m', 'base']);
  const base = git(tmp, repo, ['rev-parse', 'HEAD']);
  const worktrees = new Map<string, string>();
  for (const s of sh) {
    const wt = join(tmp, 'w', s.id);
    git(tmp, repo, ['worktree', 'add', '-q', '-b', s.id, wt, 'main']);
    worktrees.set(s.id, wt);
  }
  const drafts = join(tmp, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: sh.map((s) => ({
    ask: promptOf(s.id), deliverables: ['src/a.ts'], budget: null,
    requirements: KINDS.map((k, i) => ({
      id: `R${i + 1}`, text: `${promptOf(s.id)}: ${k} holds`, source_line: 'ask#L1', refuted_by: `a run where ${k} fails`, check: checkPath(s.id, k), on_base: 'passes',
      asserts: [], depth: k === 'integration' ? 'integration' : 'unit', oracle: 'code', near_misses: [], expected_ms: s.ms[k],
    })),
  })) }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] })}\n`);
  return { tmp, home, root, repo, confirm, drafts, work, base, worktrees, sorter: JSON.stringify({ rule: 'replay: go on', proceed: [PROCEED_Q] }) };
}
function git(home: string, cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

/** `deep hub run` as ../29/h-d.ts's startHub starts it, with the replay's settings: the planted sorter, and for the stepped clock the stepping and 8 cores. */
export async function startReplayHub(w: ReplayWorld, stepped: boolean): Promise<Hub> {
  const env = childEnv(w.home, {
    DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, DEEP_HUB_TEST_SORTER: w.sorter,
    ...(stepped ? { DEEP_HUB_TEST_CLOCK_STEPS: '1', DEEP_HUB_TEST_CORES: '8' } : {}),
  });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!)); });
    }),
    exit.then(() => undefined),
    sleep(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

/** The hub's clock as the test reads it: the wall clock, or, stepped, SCALE times as fast, stepped every TICK ms. */
export interface Clock { now(): number; stop(): void }
const TICK = 50;
export function hubClock(hub: Hub, scale: number): Clock {
  if (scale === 1) return { now: () => Date.now(), stop: () => undefined };
  let at = { hub: Date.now(), wall: Date.now() };
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void control(hub, 'test.clock', { advance_ms: (scale - 1) * TICK }).then((r) => { at = { hub: Number(r.now), wall: Date.now() }; }, () => undefined).finally(() => { busy = false; });
  }, TICK);
  return { now: () => at.hub + (Date.now() - at.wall) * scale, stop: () => clearInterval(timer) };
}

/** One stop as the test fired it: deep-hook's reply, whether it kept the agent working, and what the stop's turn did. */
export interface Fired { session: string; n: number; uuid: string; at: number; ran: Ran; kept: boolean; shape: StopShape }
let msg = 0;
/** Plays one session: its start, then each stop's prompt (when the last reply ended the turn), edits and Stop, at its time on `clock`. */
export async function play(w: ReplayWorld, s: SessionShape, clock: Clock, t0: number, fired: Fired[]): Promise<void> {
  const session = new Session({ ...w, repo: w.worktrees.get(s.id)! });
  await session.start();
  const text: Record<string, string> = { 'src/a.ts': 'export const a = 0;\n', 'docs/a.md': '# a\n' };
  let ended = true;
  for (const [n, stop] of s.stops.entries()) {
    const due = t0 + s.offset + n * STOP_EVERY;
    while (clock.now() < due) await sleep(10);
    if (ended) await session.typed(n === 0 ? promptOf(s.id) : QUESTION);
    for (const file of stop.changed) {
      const next = `${file === 'src/a.ts' ? 'export const a' : '# a'} ${n + 1}; // ${s.id} stop ${n + 1} ${stop.fails.map((k) => `fail:${s.id}-${k}`).join(' ')}\n`;
      await session.edit(file, text[file]!, next);
      text[file] = next;
    }
    const words = stop.proceed ? PROCEED_Q : 'Done.';
    session.entry({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_replay${++msg}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: words }], stop_reason: 'end_turn', usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
    const at = clock.now();
    const ran = await session.hook('Stop', { stop_hook_active: !ended, last_assistant_message: words }, STOP_TIMEOUT_MS);
    const kept = decision(ran) === 'deny';
    fired.push({ session: s.id, n: n + 1, uuid: session.id, at, ran, kept, shape: stop });
    ended = !kept;
  }
}

/** Every string deep-hook's reply carries, the line among them. */
export function replyText(r: Ran): string {
  const out: string[] = [];
  const walk = (v: unknown): void => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x); };
  for (const line of r.stdout.split('\n')) walk(parseObject(line) ?? line);
  return out.join('\n');
}

export interface Replay { w: ReplayWorld; sh: SessionShape[]; fired: Fired[]; events: Ev[] }
/**
 * The whole replay: the world, the hub, every session played at once; then, for `drain`, the hub runs until no run is
 * going and none has started for 60 s on its clock, and the record is read before the hub stops, so nothing its
 * stopping cuts short is read as a run stopped for a newer snapshot.
 */
export async function replay(seed: number, scale: number, drain: boolean): Promise<Replay> {
  const sh = shapes(seed);
  const w = makeReplayWorld(sh, scale);
  const hub = await startReplayHub(w, scale !== 1);
  const clock = hubClock(hub, scale);
  const fired: Fired[] = [];
  try {
    const t0 = clock.now() + 2000;
    await Promise.all(sh.map((s) => play(w, s, clock, t0, fired)));
    let events = await allEvents(hub);
    if (drain) {
      const until = Date.now() + 25 * 60_000;
      let lastStart = clock.now();
      let starts = -1;
      for (;;) {
        events = await allEvents(hub);
        const started = events.filter((e) => e.kind === 'run.started');
        const finished = new Set(events.filter((e) => e.kind === 'run.finished').map((e) => String(e.data.run)));
        if (started.length !== starts) { starts = started.length; lastStart = clock.now(); }
        if ((started.every((e) => finished.has(String(e.data.run))) && clock.now() - lastStart > 60_000) || Date.now() > until) break;
        await sleep(500);
      }
    }
    return { w, sh, fired, events };
  } finally {
    clock.stop();
    await stopHub(hub);
  }
}

// ---- Reading the record.
export const sessionKey = (uuid: string): string => `session:${uuid.replace(/[^0-9A-Za-z]/g, '')}`;
export interface RunRow { run: string; check: string; claim: string; commit: string; lane: string; host: unknown; needs: Line | undefined; started: number; ended: number | null; outcome: string | null }
export function runsIn(events: readonly Ev[]): RunRow[] {
  const finished = new Map(events.filter((e) => e.kind === 'run.finished').map((e) => [String(e.data.run), e]));
  return events.filter((e) => e.kind === 'run.started' && typeof e.data.claim === 'string').map((e) => {
    const f = finished.get(String(e.data.run));
    return {
      run: String(e.data.run), check: String(e.data.check), claim: String(e.data.claim), commit: String(e.data.commit), lane: String(e.data.lane ?? ''), host: e.data.host,
      needs: e.data.needs && typeof e.data.needs === 'object' ? (e.data.needs as Line) : undefined, started: e.ts, ended: f ? f.ts : null, outcome: f ? String(f.data.outcome) : null,
    };
  });
}
/** Each claim's stop: stop.held names the stop's claim; a session's stop.held records in order are its stops in order. */
export interface ClaimStop { claim: string; fired: Fired; replyAt: number }
export function claimStops(r: Replay): Map<string, ClaimStop> {
  const out = new Map<string, ClaimStop>();
  const held = r.events.filter((e) => e.kind === 'stop.held' && typeof e.data.claim === 'string').sort((a, b) => a.ts - b.ts || a.log_pos - b.log_pos);
  for (const s of r.sh) {
    const mine = r.fired.filter((f) => f.session === s.id).sort((a, b) => a.n - b.n);
    const key = mine[0] ? sessionKey(mine[0].uuid) : '';
    held.filter((e) => e.data.session === key).forEach((e, i) => { const f = mine[i]; if (f) out.set(String(e.data.claim), { claim: String(e.data.claim), fired: f, replyAt: e.ts }); });
  }
  return out;
}
/** The check file a run's check names, as session and kind. */
export function kindOf(check: string): { session: string; kind: Kind } | undefined {
  const m = /\.deepbuild\/checks\/(R\d+)-(\w+)\.sh$/.exec(check);
  return m && (KINDS as readonly string[]).includes(m[2]!) ? { session: m[1]!, kind: m[2] as Kind } : undefined;
}
