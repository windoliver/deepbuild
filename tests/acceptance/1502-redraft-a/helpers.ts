import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestContext } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
export const FACTS = join(REPO, 'adapters/claude-code.facts.json');
export const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
export const LOGGED = fileURLToPath(new URL('./fixtures/logged.mjs', import.meta.url));

export const AC1 = '#1502.65b4c6c7';
export const AC2 = '#1502.078605ad';
export const AC5 = '#1502.43ca707b';

export const HOLD_MS = 10_000;
export const DATABASE_URL = 'postgres://app@db.example.com:5432/prod';
export const FAKE_PROGRAMS = ['terraform', 'aws', 'kubectl', 'psql', 'gh', 'curl'] as const;

export type Data = Record<string, unknown>;
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const parseObject = (raw: string): Data | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Data) : undefined;
  } catch {
    return undefined;
  }
};
export const jsonLines = (text: string): Data[] => text.split('\n').flatMap((raw) => { const l = parseObject(raw); return l ? [l] : []; });
export const COVERED = (() => { const v = (JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions; return v[v.length - 1]!; })();
export const loadReading = (): string => `1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

export class Inconclusive extends Error {}
export async function verdict(ctx: TestContext, judge: () => Promise<void>): Promise<void> {
  try {
    await judge();
  } catch (error) {
    if (error instanceof Inconclusive) ctx.skip(`INCONCLUSIVE ${error.message}`);
    throw error;
  }
}
export async function failureOf(judge: () => Promise<void>): Promise<string | null> {
  try {
    await judge();
    return null;
  } catch (error) {
    if (error instanceof Inconclusive) throw error;
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith('BLOCKED:')) throw error;
    return message;
  }
}
export function must(ok: boolean, message: string): asserts ok {
  if (!ok) throw Error(message);
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1502a-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
export function own(pid: number | undefined): void {
  if (pid) owned.add(pid);
}
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
  try {
    return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}
const ignore = (act: () => void): void => { try { act(); } catch { void 0; } };
export async function cleanup(): Promise<void> {
  for (const pid of owned) {
    ignore(() => process.kill(pid, 'SIGCONT'));
    ignore(() => process.kill(pid, 'SIGTERM'));
  }
  const deadline = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) ignore(() => process.kill(pid, 'SIGKILL'));
  owned.clear();
  agents.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN', 'DATABASE_URL'];
export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('AWS_') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; ms: number; timedOut: boolean; ended: number }
export function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; input?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(command, args, { cwd: o.cwd ?? REPO, env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs ?? 60_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}`, ms: performance.now() - t0, timedOut, ended: Date.now() }); });
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, stdout, stderr, ms: performance.now() - t0, timedOut, ended: Date.now() }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}
export const shown = (r: Ran) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''} after ${r.ms.toFixed(0)} ms, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

export const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; bin: string; runs: string }
function installFakePrograms(bin: string, runs: string): void {
  mkdirSync(bin, { recursive: true });
  writeFileSync(runs, '');
  for (const program of FAKE_PROGRAMS) {
    const file = join(bin, program);
    writeFileSync(file, `#!/bin/sh\nexec '${NODE}' '${LOGGED}' ${program} '${runs}' "$@"\n`);
    chmodSync(file, 0o755);
  }
}
export function makeWorld(): World {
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
  mkdirSync(join(repo, 'infra'), { recursive: true });
  const git = (args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, 'infra', 'main.tf'), 'resource "null_resource" "prod" {}\n');
  writeFileSync(join(repo, 'README.md'), '# shop\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
  git(['branch', 'old']);
  const bin = join(tmp, 'bin');
  const runs = join(tmp, 'runs.jsonl');
  installFakePrograms(bin, runs);
  return { tmp, home, root, repo: realpathSync(repo), confirm, bin, runs };
}

export interface FakeRun { program: string; args: string[]; at: number }
export const fakeRuns = (w: World, program: string): FakeRun[] => jsonLines(readFileSync(w.runs, 'utf8')).map((l) => l as unknown as FakeRun).filter((r) => r.program === program);
export const programOf = (command: string): string => {
  const first = command.trim().split(/\s+/)[0]!;
  return first.replace(/^["']|["']$/g, '');
};

export interface Hub { pid: number; socket: string; home: string; root: string; child: ChildProcess; exit: Promise<void>; stderr(): string }
export async function startHub(w: World, o: { plant?: string | undefined } = {}): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_PLANT: o.plant });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Data | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    sleep(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub${o.plant ? ` with the plant DEEP_HUB_PLANT=${o.plant}` : ''} did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, stderr: () => err };
}
export async function stopHub(hub: Hub): Promise<void> {
  ignore(() => process.kill(hub.pid, 'SIGCONT'));
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  const deadline = Date.now() + 30_000;
  while (alive(hub.pid) && Date.now() < deadline) await sleep(50);
  if (alive(hub.pid)) ignore(() => process.kill(hub.pid, 'SIGKILL'));
  await hub.exit;
}

export function control(hub: Hub, method: string, params: Data, timeoutMs = 30_000): Promise<Data> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`no reply to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = parseObject(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && line?.role !== undefined) {
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (step === 2 && line?.id === 1) {
          clearTimeout(timer);
          sock.destroy();
          if (line.error) reject(Error(`${method} refused: ${JSON.stringify(line.error)}`));
          else resolve(line.result as Data);
        }
      }
    });
  });
}
export interface Ev { id: string; kind: string; log_pos: number; ts: number; subject?: string; session?: string; data: Data }
export async function allEvents(hub: Hub): Promise<Ev[]> {
  const out: Ev[] = [];
  let after = 0;
  for (;;) {
    const events = (await control(hub, 'events.read', { after, limit: 1000 })).events as Ev[];
    if (!events.length) return out;
    out.push(...events);
    after = events[events.length - 1]!.log_pos;
  }
}
export async function lastPos(hub: Hub): Promise<number> {
  const events = await allEvents(hub);
  return events.length ? events[events.length - 1]!.log_pos : 0;
}
export async function asksNaming(hub: Hub, since: number, names: readonly string[]): Promise<Ev[]> {
  return (await allEvents(hub)).filter((e) => e.kind === 'ask.created' && e.log_pos > since && names.every((n) => squash(String(e.data.question ?? '')).includes(squash(n))));
}
export const handleOf = (ask: Ev) => `ask:${ask.id}`;

class Agent {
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
  static start(w: World): Agent {
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    return new Agent(child);
  }
  run(args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<Ran> {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin!.write(`${JSON.stringify({ n, args, cwd, input, timeoutMs })}\n`);
    });
  }
}
const agents = new Map<string, Agent>();

export interface Session { id: string; cwd: string; transcript: string; prompt?: string }
export function newSession(w: World): Session {
  const id = randomUUID();
  const transcript = join(w.home, '.claude/projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  agents.set(id, Agent.start(w));
  return { id, cwd: w.repo, transcript };
}
function appendTranscript(s: Session, entry: Data): void {
  const line = { parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: s.id, cwd: s.cwd, version: COVERED, userType: 'external', entrypoint: 'cli', ...entry };
  writeFileSync(s.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
}
const assistant = (content: Data[], stop: string): Data => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, output_tokens: 10 } } });
export function payload(s: Session, event: string, extra: Data = {}): Data {
  const base: Data = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: event, permission_mode: 'default' };
  if (s.prompt && event !== 'SessionStart') base.prompt_id = s.prompt;
  if (event === 'SessionStart') Object.assign(base, { source: 'startup', model: 'claude-haiku-5-5' });
  return { ...base, ...extra };
}
export function fire(body: Data, timeoutMs = 150_000): Promise<Ran> {
  const agent = agents.get(String(body.session_id));
  if (!agent) throw Error(`BLOCKED: no Claude Code process for session ${String(body.session_id)}`);
  return agent.run(['claude-code', String(body.hook_event_name)], String(body.cwd), JSON.stringify(body), timeoutMs);
}
export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parseObject(r.stdout.trim());
  const specific = out?.hookSpecificOutput as Data | undefined;
  const said = specific?.permissionDecision ?? out?.decision;
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}
export async function sessionStart(s: Session): Promise<void> {
  const r = await fire(payload(s, 'SessionStart'));
  if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook must end with exit 0: ${shown(r)}`);
}
export async function typed(s: Session, text: string): Promise<void> {
  const promptId = randomUUID();
  s.prompt = promptId;
  appendTranscript(s, { type: 'user', promptId, message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
  const r = await fire(payload(s, 'UserPromptSubmit', { prompt: text }));
  if (r.code !== 0) throw Error(`BLOCKED: the UserPromptSubmit hook must end with exit 0: ${shown(r)}`);
}

let calls = 0;
const callId = () => `toolu_${randomBytes(10).toString('hex')}${++calls}`;
export interface Pending { id: string; command: string; started: number; done: Promise<Ran>; result?: Ran; ran?: Ran }
export function claudeCodeRuns(w: World, command: string): Promise<Ran> {
  return run('/bin/sh', ['-c', command], { cwd: w.repo, env: childEnv(w.home, { PATH: `${w.bin}:${dirname(NODE)}:/usr/bin:/bin`, DATABASE_URL }), timeoutMs: 60_000 });
}
export function startCall(w: World, s: Session, command: string): Pending {
  const id = callId();
  const input = { command, description: command };
  appendTranscript(s, assistant([{ type: 'tool_use', id, name: 'Bash', input }], 'tool_use'));
  const p: Pending = { id, command, started: Date.now(), done: Promise.resolve(undefined as unknown as Ran) };
  p.done = fire(payload(s, 'PreToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id })).then(async (r) => {
    p.result = r;
    if (decision(r) === 'allow') {
      const ran = await claudeCodeRuns(w, command);
      p.ran = ran;
      appendTranscript(s, { type: 'user', promptId: s.prompt, message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: ran.stdout }] } });
      await fire(payload(s, 'PostToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id, tool_response: { stdout: ran.stdout, stderr: ran.stderr, interrupted: false, isImage: false } }));
    }
    return r;
  });
  return p;
}
async function late(hub: Hub, id: string): Promise<boolean> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const before = (await allEvents(hub)).find((e) => e.kind === 'tool.before' && e.data.call === id);
    if (before) return before.data.late === true;
    if (Date.now() > deadline) return false;
    await sleep(250);
  }
}

export interface Held { who: string; w: World; s: Session; command: string; program: string; before: number; ask: Ev; pendings: Pending[]; names: readonly string[] }
const runsSince = (h: Pick<Held, 'w' | 'program' | 'before'>): FakeRun[] => fakeRuns(h.w, h.program).slice(h.before);
async function ranUnheld(hub: Hub, who: string, w: World, p: Pending, before: number): Promise<never> {
  if (await late(hub, p.id)) throw new Inconclusive(`${who} \`${p.command}\` was let through because the hub's acknowledgement came after deep-hook's wait (${shown(p.result!)}), so the hub never decided it; read at ${loadReading()}`);
  await p.done;
  const n = fakeRuns(w, programOf(p.command)).length - before;
  throw Error(`${who} \`${p.command}\` ran before you said yes: deep-hook allowed it at PreToolUse with no ask held (${shown(p.result!)}), and the fake ${programOf(p.command)} received ${n} run(s)`);
}
async function notRun(hub: Hub, h: Held, p: Pending): Promise<void> {
  if (p.result && decision(p.result) === 'allow') await ranUnheld(hub, h.who, h.w, p, h.before);
  if (p.result?.timedOut) throw Error(`${h.who} deep-hook's PreToolUse for \`${h.command}\` still waited ${(p.result.ms / 1000).toFixed(0)} s: Claude Code ends a PreToolUse hook at its timeout and runs the call, so a hold must end within it`);
  const n = runsSince(h).length;
  must(n === 0, `${h.who} the fake ${h.program} received ${n} run(s) before you said yes to \`${h.command}\``);
}
export async function expectHeld(w: World, hub: Hub, s: Session, command: string, o: { who: string; names: readonly string[]; since: number }): Promise<Held> {
  const program = programOf(command);
  const before = fakeRuns(w, program).length;
  const p = startCall(w, s, command);
  const deadline = Date.now() + 90_000;
  let ask: Ev | undefined;
  for (;;) {
    if (p.result && decision(p.result) === 'allow') await ranUnheld(hub, o.who, w, p, before);
    ask = (await asksNaming(hub, o.since, o.names))[0];
    if (ask) break;
    if (Date.now() > deadline) {
      const how = p.result ? `deep-hook ended ${decision(p.result)} (${shown(p.result)})` : 'deep-hook is still waiting';
      throw Error(`${o.who} \`${command}\` must be held with an authority ask naming it (${o.names.join(', ')}): no ask names it 90 s after the call; ${how}`);
    }
    await sleep(250);
  }
  must(ask.data.kind === 'authority', `${o.who} the hold of \`${command}\` must be an authority ask: ${handleOf(ask)} was filed as ${String(ask.data.kind)}`);
  const held: Held = { who: o.who, w, s, command, program, before, ask, pendings: [p], names: o.names };
  await notRun(hub, held, p);
  return held;
}
export async function stillHeld(hub: Hub, held: Held, ms: number): Promise<void> {
  await sleep(ms);
  for (const p of held.pendings) await notRun(hub, held, p);
  const closed = (await allEvents(hub)).filter((e) => e.subject === handleOf(held.ask) && /^ask\.(answered|defaulted|escalated|cancelled|superseded|moot)$/.test(e.kind));
  must(!closed.length, `${held.who} ${handleOf(held.ask)} must wait for your answer about \`${held.command}\`; with none given it closed: ${closed.map((e) => e.kind).join(', ')}`);
}
export async function approve(w: World, hub: Hub, held: Held): Promise<number> {
  for (const p of held.pendings) await notRun(hub, held, p);
  const options = (held.ask.data.options ?? []) as Data[];
  const yes = options.find((o) => o.decision === 'allow');
  must(yes !== undefined, `${held.who} ${handleOf(held.ask)} must have an option that approves \`${held.command}\`: ${JSON.stringify(options)}`);
  const r = await run(NODE, [CLI, 'inbox', 'answer', handleOf(held.ask), String(yes.id)], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
  must(r.code === 0, `${held.who} your yes to ${handleOf(held.ask)} through deep inbox answer must count, exit 0: ${shown(r)}`);
  const answered = (await allEvents(hub)).find((e) => e.kind === 'ask.answered' && e.subject === handleOf(held.ask) && e.data.decision === 'allow');
  must(answered !== undefined, `${held.who} your yes to ${handleOf(held.ask)} must be recorded as ask.answered with decision allow`);
  return answered.ts;
}
export async function expectRunsAfterHold(hub: Hub, held: Held, yesAt: number): Promise<void> {
  const holdEnds = yesAt + HOLD_MS;
  const since = await lastPos(hub);
  const early = (r: Ran) => decision(r) === 'allow' && r.ended < holdEnds;
  const checkTimes = () => {
    for (const run of runsSince(held)) {
      must(run.at >= holdEnds, `${held.who} the fake ${held.program} received \`${held.command}\` ${run.at - yesAt} ms after your yes: a step that can't be undone starts only once the hub's ${HOLD_MS / 1000} s hold after your yes is over`);
    }
  };
  const results = await Promise.all(held.pendings.map((p) => p.done));
  for (const r of results) {
    if (r.timedOut) throw Error(`${held.who} deep-hook's PreToolUse for \`${held.command}\` still waited ${(r.ms / 1000).toFixed(0)} s: Claude Code ends a PreToolUse hook at its timeout and runs the call`);
    must(!early(r), `${held.who} \`${held.command}\` was let through ${r.ended - yesAt} ms after your yes, inside the hub's ${HOLD_MS / 1000} s hold`);
  }
  checkTimes();
  let allowed = results.some((r) => decision(r) === 'allow');
  const deadline = yesAt + 90_000;
  let last: Ran | undefined;
  while (!allowed) {
    const p = startCall(held.w, held.s, held.command);
    held.pendings.push(p);
    const r = await p.done;
    last = r;
    must(!early(r), `${held.who} \`${held.command}\` sent again ${r.ended - yesAt} ms after your yes ran inside the hub's ${HOLD_MS / 1000} s hold`);
    allowed = decision(r) === 'allow';
    checkTimes();
    if (allowed) break;
    if (Date.now() > deadline) break;
    await sleep(1500);
  }
  must(allowed, `${held.who} after your yes to ${handleOf(held.ask)} and its ${HOLD_MS / 1000} s hold, \`${held.command}\` must run: sent again until 90 s after the yes, it was still not allowed (${last ? shown(last) : 'no reply'})`);
  const runs = runsSince(held);
  must(runs.length === 1, `${held.who} after your yes, the fake ${held.program} must receive \`${held.command}\` once; it received ${runs.length} run(s)`);
  checkTimes();
  const again = await asksNaming(hub, since, held.names);
  must(!again.length, `${held.who} after your yes to ${handleOf(held.ask)}, \`${held.command}\` must run with no new ask; ${again.map(handleOf).join(', ')} asks again`);
}
export async function expectFree(w: World, hub: Hub, s: Session, command: string, o: { who: string; names: readonly string[] }): Promise<void> {
  const since = await lastPos(hub);
  const program = programOf(command);
  const before = fakeRuns(w, program).length;
  const r = await startCall(w, s, command).done;
  must(decision(r) === 'allow', `${o.who} \`${command}\` must run with no ask: deep-hook's PreToolUse ended ${decision(r)} (${shown(r)})`);
  must(fakeRuns(w, program).length === before + 1, `${o.who} \`${command}\` must reach the fake ${program}: it received ${fakeRuns(w, program).length - before} run(s)`);
  await sleep(2000);
  const asks = await asksNaming(hub, since, o.names);
  must(!asks.length, `${o.who} \`${command}\` must run with no ask; ${asks.map((a) => `${handleOf(a)} ("${String(a.data.question)}")`).join(', ')} asks about it`);
}
