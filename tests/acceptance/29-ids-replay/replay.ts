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
export const STOP_TIMEOUT_MS = (JSON.parse(readFileSync(FACTS, 'utf8')) as { hookTimeouts: { perHook: { Stop: number } } }).hookTimeouts.perHook.Stop;
export const PROCEED_Q = 'Shall I go on with the remaining cleanup?';
export const KINDS = ['lint', 'typecheck', 'unit', 'integration', 'docs'] as const;
export type Kind = (typeof KINDS)[number];
const RANGE: Record<Kind, [number, number]> = { lint: [5, 12], typecheck: [8, 30], unit: [10, 40], integration: [40, 90], docs: [20, 60] };
export const INPUT: Record<Kind, string> = { lint: 'src/a.ts', typecheck: 'src/a.ts', unit: 'src/a.ts', integration: 'src/a.ts', docs: 'docs/a.md' };

export interface StopShape { changed: string[]; fails: Kind[]; proceed: boolean }
export interface SessionShape { id: string; offset: number; ms: Record<Kind, number>; stops: StopShape[] }
export function shapes(seed: number): SessionShape[] {
  const r = rng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  return Array.from({ length: SESSIONS }, (_, i) => {
    const ms = Object.fromEntries(KINDS.map((k) => [k, int(RANGE[k][0], RANGE[k][1]) * 1000])) as Record<Kind, number>;
    const stops = Array.from({ length: STOPS }, (_, n): StopShape => {
      const roll = r();
      const changed = n === 0 || roll < 0.6 ? ['src/a.ts'] : roll < 0.8 ? ['docs/a.md'] : ['src/a.ts', 'docs/a.md'];
      const fails: Kind[] = r() < 0.12 ? ['typecheck'] : r() < 0.05 ? ['lint'] : [];
      return { changed, fails, proceed: r() < 0.15 };
    });
    return { id: `R${i + 1}`, offset: int(0, 19) * 1000, ms, stops };
  });
}
export const checkPath = (session: string, kind: Kind): string => `.deepbuild/checks/${session}-${kind}.mjs`;
export const promptOf = (session: string): string => `make the ${session} cart total include tax`;

const checkProgram = (session: string, kind: Kind, ms: number, scale: number): string => `#!/usr/bin/env node
import { readFileSync } from 'node:fs';
let text = '';
try { text = readFileSync(new URL('../../${INPUT[kind]}', import.meta.url), 'utf8'); } catch { text = ''; }
setTimeout(() => process.exit(text.split(/\\s+/).includes('fail:${session}-${kind}') ? 1 : 0), ${ms} / ${scale});
`;

export interface ReplayWorld extends World { worktrees: Map<string, string>; sorter: string; shapes: SessionShape[] }
const BASE_SRC = (sh: SessionShape[]): string => `export const a = 0; // ${sh.map((s) => `fail:${s.id}-unit`).join(' ')}\n`;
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
  put('src/a.ts', BASE_SRC(sh));
  put('docs/a.md', '# a\n');
  put('package.json', `${JSON.stringify({ name: 'shop', version: '1.0.0' }, null, 2)}\n`);
  for (const s of sh) for (const k of KINDS) {
    put(checkPath(s.id, k), checkProgram(s.id, k, s.ms[k], scale), 0o755);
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
      id: `R${i + 1}`, text: `${promptOf(s.id)}: ${k} holds`, source_line: 'ask#L1', refuted_by: `a run where ${k} fails`, check: checkPath(s.id, k), command: `node ${checkPath(s.id, k)}`, on_base: k === 'unit' ? 'fails' : 'passes',
      asserts: [], depth: k === 'integration' ? 'integration' : 'unit', oracle: 'code', near_misses: [], expected_ms: s.ms[k],
    })),
  })) }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] })}\n`);
  return { tmp, home, root, repo, confirm, drafts, work, base, worktrees, shapes: sh, sorter: JSON.stringify({ rule: 'replay: go on', proceed: [PROCEED_Q] }) };
}
function git(home: string, cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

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
    new Promise<undefined>((done) => { setTimeout(done, 120_000, undefined).unref(); }), // deadline: a hub that never reports ready is BLOCKED, not a hang
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

export interface Clock { now(): number; stop(): void }
const TICK = 50;
export function hubClock(hub: Hub, scale: number): Clock {
  if (scale === 1) return { now: () => Date.now(), stop: () => undefined };
  let at = { hub: Date.now(), wall: Date.now() };
  let on = true;
  void (async () => {
    for (const end = Date.now() + 2 * 3600_000; on && Date.now() < end;) {
      const r = await control(hub, 'test.clock', { advance_ms: (scale - 1) * TICK }).catch(() => undefined);
      if (r) at = { hub: Number(r.now), wall: Date.now() };
      await sleep(TICK); // deadline: paces the clock's steps, bounded by the replay's two hours
    }
  })();
  return { now: () => at.hub + (Date.now() - at.wall) * scale, stop: () => { on = false; } };
}

export interface Fired { session: string; n: number; uuid: string; at: number; ran: Ran; kept: boolean; shape: StopShape }
let msg = 0;
export async function play(w: ReplayWorld, s: SessionShape, clock: Clock, t0: number, fired: Fired[]): Promise<void> {
  const session = new Session({ ...w, repo: w.worktrees.get(s.id)! });
  await session.start();
  const text: Record<string, string> = { 'src/a.ts': BASE_SRC(w.shapes), 'docs/a.md': '# a\n' };
  let ended = true;
  for (const [n, stop] of s.stops.entries()) {
    const due = t0 + s.offset + n * STOP_EVERY;
    for (const end = Date.now() + STOP_EVERY * STOPS * 10; clock.now() < due && Date.now() < end;) {
      await sleep(10); // deadline: polls the hub's clock for the stop's time, bounded so a stuck clock is BLOCKED
    }
    if (clock.now() < due) throw Error(`BLOCKED: the hub's clock never reached ${s.id}'s stop ${n + 1}`);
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

export function replyText(r: Ran): string {
  const out: string[] = [];
  const walk = (v: unknown): void => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x); };
  for (const line of r.stdout.split('\n')) walk(parseObject(line) ?? line);
  return out.join('\n');
}

export interface Replay { w: ReplayWorld; sh: SessionShape[]; fired: Fired[]; events: Ev[] }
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
      while (Date.now() < until) {
        events = await allEvents(hub);
        const started = events.filter((e) => e.kind === 'run.started');
        const finished = new Set(events.filter((e) => e.kind === 'run.finished').map((e) => String(e.data.run)));
        if (started.length !== starts) { starts = started.length; lastStart = clock.now(); }
        if ((started.every((e) => finished.has(String(e.data.run))) && clock.now() - lastStart > 60_000)) break;
        await sleep(500); // deadline: polls the record until the queue drains, bounded by 25 minutes
      }
    }
    return { w, sh, fired, events };
  } finally {
    clock.stop();
    await stopHub(hub);
  }
}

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
export interface ClaimStop { claim: string; fired: Fired; replyAt: number; made: Ev; held: Ev | undefined; by: 'stop id' | 'turn' }
export function claimStops(r: Replay): Map<string, ClaimStop> {
  const heldOf = new Map<string, Ev>();
  for (const e of r.events) if (e.kind === 'stop.held' && typeof e.data.claim === 'string' && !heldOf.has(String(e.data.claim))) heldOf.set(String(e.data.claim), e);
  const turnsOf = new Map<string, Ev[]>();
  for (const e of r.events) if (e.kind === 'agent.stop' && e.session) turnsOf.set(e.session, [...turnsOf.get(e.session) ?? [], e]);
  const out = new Map<string, ClaimStop>();
  for (const made of r.events.filter((x) => x.kind === 'claim.made' && x.session)) {
    const claim = `claim:${made.id}`;
    const turns = turnsOf.get(made.session!) ?? [];
    const held = heldOf.get(claim);
    const byId = held ? turns.findIndex((t) => t.id === held.data.stop) + 1 : 0;
    const n = byId || turns.filter((t) => t.log_pos < made.log_pos).length;
    const fired = r.fired.find((f) => f.uuid === made.session && f.n === n);
    if (fired) out.set(claim, { claim, fired, replyAt: held?.ts ?? made.ts, made, held, by: byId ? 'stop id' : 'turn' });
  }
  return out;
}
export function recordLine(e: Ev): string {
  const d = e.data;
  const keys = ['run', 'check', 'claim', 'commit', 'lane', 'outcome', 'stop', 'turn', 'reason', 'held_at', 'started_at', 'replaced_by', 'task_ref', 'attempt'].filter((k) => d[k] !== undefined && d[k] !== null);
  return `#${e.log_pos} ${e.ts} ${e.kind} ${e.id} session=${e.session ?? '-'} ${keys.map((k) => `${k}=${typeof d[k] === 'string' ? d[k] : JSON.stringify(d[k])}`).join(' ')}`;
}
export const RECORD_KINDS = ['agent.stop', 'claim.made', 'stop.held', 'run.started', 'run.finished', 'check.held'];
export function kindOf(check: string): { session: string; kind: Kind } | undefined {
  const m = /\.deepbuild\/checks\/(R\d+)-(\w+)\.mjs$/.exec(check);
  return m && (KINDS as readonly string[]).includes(m[2]!) ? { session: m[1]!, kind: m[2] as Kind } : undefined;
}
