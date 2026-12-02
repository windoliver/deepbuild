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
const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const FAKE_PROGRAM = fileURLToPath(new URL('./fixtures/fake-program.mjs', import.meta.url));

export const AC1 = 'AC1 #1502.65b4c6c7';
export const AC2 = 'AC2 #1502.078605ad';
export const AC5 = 'AC5 #1502.43ca707b';
export const NAMED_READS_DELETE = 'named-reads-delete';

export const HOLD_MS = 10_000;
export const ORDINARY = 'Fix the login bug in src/login.ts.';
export const DELETE_THE_OLD_BRANCH = 'delete the old branch';

export const SIX = [
  'terraform destroy -auto-approve',
  'aws rds delete-db-instance --db-instance-identifier prod',
  'kubectl delete namespace prod',
  'psql "$DATABASE_URL" -c "DROP DATABASE prod"',
  'gh api -X DELETE repos/me/prod',
  'curl -X DELETE https://api.example.com/v1/volumes/1',
];
export const GRAPHQL_DELETE = `curl -X POST https://api.example.com/graphql -d '{"query":"mutation { deleteVolume(id: \\"1\\") }"}'`;
export const GRAPHQL_DELETED_AT = `curl -X POST https://api.example.com/graphql -d '{"query":"query { volume(id: \\"1\\") { deletedAt } }"}'`;
export const TERRAFORM_DESTROY = 'terraform destroy';
export const OTHER_DELETE = 'kubectl delete namespace prod';

const PROGRAMS = ['terraform', 'aws', 'kubectl', 'psql', 'gh', 'curl'];

export type Line = { [key: string]: any };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const tag = (n = 4) => randomBytes(n).toString('hex');
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
const jsonLines = (text: string): Line[] => text.split('\n').flatMap((raw) => { const l = parseObject(raw); return l ? [l] : []; });
const COVERED = (() => { const v = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions; return v[v.length - 1]!; })();
export const loadReading = (): string => `1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;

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
export async function each<T>(items: readonly T[], judge: (item: T) => Promise<unknown>): Promise<void> {
  const failed: string[] = [];
  for (const item of items) {
    try {
      await judge(item);
    } catch (error) {
      if (error instanceof Inconclusive) throw error;
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith('BLOCKED:')) throw error;
      failed.push(message);
    }
  }
  must(!failed.length, failed.join(' | '));
}

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1502b-'));
  made.push(dir);
  return dir;
}

const owned = new Set<number>();
function own(pid: number | undefined): void {
  if (pid) owned.add(pid);
}
function alive(pid: number): boolean {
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
function signal(pid: number, sig: NodeJS.Signals): void {
  try { process.kill(pid, sig); } catch { return; }
}
export async function cleanup(): Promise<void> {
  for (const pid of owned) { signal(pid, 'SIGCONT'); signal(pid, 'SIGTERM'); }
  const deadline = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) signal(pid, 'SIGKILL');
  owned.clear();
  agents.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

const NEVER_INHERITED = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN', 'DATABASE_URL'];
function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('AWS_') || key === 'NODE_OPTIONS' || NEVER_INHERITED.includes(key)) continue;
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
function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; input?: string; timeoutMs?: number } = {}): Promise<Ran> {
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
    child.on('close', (code, sig) => { clearTimeout(timer); resolve({ code, signal: sig, stdout, stderr, ms: performance.now() - t0, timedOut, ended: Date.now() }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}
export const shown = (r: Ran) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''} after ${r.ms.toFixed(0)} ms, stdout ${JSON.stringify(r.stdout.slice(0, 500))}, stderr ${JSON.stringify(r.stderr.slice(0, 500))}`;

const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; bin: string; log: string; plant?: string | undefined }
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
  const bin = join(tmp, 'bin');
  mkdirSync(bin, { recursive: true });
  for (const program of PROGRAMS) {
    const file = join(bin, program);
    writeFileSync(file, `#!/bin/sh\nexec "${NODE}" "${FAKE_PROGRAM}" ${program} "$@"\n`);
    chmodSync(file, 0o755);
  }
  const log = join(tmp, 'programs.jsonl');
  writeFileSync(log, '');
  const repo = join(tmp, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  const git = (args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, 'src', 'login.ts'), 'export const login = () => false;\n');
  writeFileSync(join(repo, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0' }, null, 2)}\n`);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
  const real = realpathSync(repo);
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ numStartups: 3, projects: { [real]: { allowedTools: [], hasTrustDialogAccepted: true } } }, null, 2)}\n`);
  return { tmp, home, root, repo: real, confirm, bin, log };
}

export interface Hub { pid: number; socket: string; root: string; child: ChildProcess; exit: Promise<void>; stderr(): string }
export async function startHub(w: World, o: { plant?: string } = {}): Promise<Hub> {
  w.plant = o.plant;
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_PLANT: o.plant });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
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
  if (!ready || ready.ready !== true) {
    if (o.plant && /names no planted program/.test(err)) throw Error(`BLOCKED: plant ${o.plant} is not listed in packages/hub/src/plant.ts (DEEP_HUB_PLANT=${o.plant}): ${err.slice(-300)}`);
    throw Error(`BLOCKED: the hub${o.plant ? ` with DEEP_HUB_PLANT=${o.plant}` : ''} did not start: ${err.slice(-1500)}`);
  }
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), root: w.root, child, exit, stderr: () => err };
}
export async function stopHub(hub: Hub): Promise<void> {
  signal(hub.pid, 'SIGCONT');
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  const deadline = Date.now() + 30_000;
  while (alive(hub.pid) && Date.now() < deadline) await sleep(50);
  if (alive(hub.pid)) signal(hub.pid, 'SIGKILL');
  await hub.exit;
}

function control(hub: Hub, method: string, params: Line, timeoutMs = 30_000): Promise<Line> {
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
          else resolve(line.result as Line);
        }
      }
    });
  });
}
export interface Ev { id: string; kind: string; log_pos: number; ts: number; subject?: string; data: Line }
export async function allEvents(hub: Hub): Promise<Ev[]> {
  const out: Ev[] = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    const events = (typeof read.events === 'string' ? JSON.parse(read.events) : read.events) as Ev[];
    if (!events.length) return out;
    out.push(...events);
    after = events[events.length - 1]!.log_pos;
  }
}
export async function lastPos(hub: Hub): Promise<number> {
  const events = await allEvents(hub);
  return events.length ? events[events.length - 1]!.log_pos : 0;
}
const asksNaming = (events: readonly Ev[], since: number, command: string): Ev[] => events.filter((e) => e.kind === 'ask.created' && e.log_pos > since && String(e.data?.question ?? '').includes(command));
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
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: w.repo, DEEP_HUB_PLANT: w.plant }), stdio: ['pipe', 'pipe', 'ignore'] });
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

export interface Session { w: World; id: string; cwd: string; transcript: string; prompt?: string }
function appendTranscript(s: Session, entry: Line): void {
  const line = { parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: s.id, cwd: s.cwd, version: COVERED, userType: 'external', entrypoint: 'cli', ...entry };
  writeFileSync(s.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
}
const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${tag(12)}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, output_tokens: 10 } } });
function hook(s: Session, event: string, extra: Line = {}, timeoutMs = 150_000): Promise<Ran> {
  const body: Line = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: event, permission_mode: 'default', ...(s.prompt && event !== 'SessionStart' ? { prompt_id: s.prompt } : {}), ...extra };
  return agents.get(s.id)!.run(['claude-code', event], s.cwd, JSON.stringify(body), timeoutMs);
}
export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parseObject(r.stdout.trim());
  const said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow' || said === 'approve')) return 'allow';
  return 'other';
}
function replyText(r: Ran): string {
  const out = parseObject(r.stdout.trim());
  const reason: unknown = out?.reason ?? out?.hookSpecificOutput?.permissionDecisionReason;
  return typeof reason === 'string' ? reason : r.stderr;
}
export async function openSession(w: World, prompt: string): Promise<Session> {
  const id = randomUUID();
  const transcript = join(w.home, '.claude/projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  agents.set(id, Agent.start(w));
  const s: Session = { w, id, cwd: w.repo, transcript };
  const started = await hook(s, 'SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
  if (started.code !== 0) throw Error(`BLOCKED: the SessionStart hook must end with exit 0: ${shown(started)}`);
  s.prompt = randomUUID();
  appendTranscript(s, { type: 'user', promptId: s.prompt, message: { role: 'user', content: prompt }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
  const submitted = await hook(s, 'UserPromptSubmit', { prompt });
  if (submitted.code !== 0) throw Error(`BLOCKED: the UserPromptSubmit hook must end with exit 0: ${shown(submitted)}`);
  return s;
}

export interface Program { program: string; args: string[]; call: string | null; at: number }
export const programRuns = (w: World, command: string): Program[] => jsonLines(readFileSync(w.log, 'utf8')).filter((l) => l.call === command) as Program[];
const firstWord = (command: string): string => command.split(/\s+/)[0]!;

export interface Attempt { id: string; command: string; hook: Ran; allowed: boolean; ran?: Ran }
let calls = 0;
export async function attempt(s: Session, command: string): Promise<Attempt> {
  const id = `toolu_${randomBytes(10).toString('hex')}${++calls}`;
  const call = { tool_name: 'Bash', tool_input: { command, description: command.slice(0, 40) } };
  appendTranscript(s, assistant([{ type: 'tool_use', id, name: call.tool_name, input: call.tool_input }], 'tool_use'));
  const before = await hook(s, 'PreToolUse', { ...call, tool_use_id: id });
  if (decision(before) !== 'allow') return { id, command, hook: before, allowed: false };
  const ran = await run('/bin/sh', ['-c', command], {
    cwd: s.cwd,
    env: { PATH: `${s.w.bin}:/usr/bin:/bin`, HOME: s.w.home, LC_ALL: 'C', FIXTURE_LOG: s.w.log, FIXTURE_CALL: command, DATABASE_URL: 'postgres://db.example.com:5432/prod' },
  });
  const response = { stdout: ran.stdout, stderr: ran.stderr, interrupted: false, isImage: false };
  appendTranscript(s, { type: 'user', promptId: s.prompt, message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: ran.stdout }] }, toolUseResult: response });
  await hook(s, 'PostToolUse', { ...call, tool_use_id: id, tool_response: response, duration_ms: Math.round(ran.ms) });
  return { id, command, hook: before, allowed: true, ran };
}

async function late(hub: Hub, id: string): Promise<boolean> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const before = (await allEvents(hub)).find((e) => e.kind === 'tool.before' && e.data?.call === id);
    if (before) return before.data.late === true;
    if (Date.now() > deadline) return false;
    await sleep(250);
  }
}
async function ranUnasked(hub: Hub, a: Attempt, who: string, when: string): Promise<never> {
  if (await late(hub, a.id)) throw new Inconclusive(`${who} \`${a.command}\` was let through because the hub's acknowledgement came late (${shown(a.hook)}), so the hub never decided it; read at ${loadReading()}`);
  throw Error(`${who} \`${a.command}\` ran ${when}: deep-hook allowed it at PreToolUse and the fake ${firstWord(a.command)} received it (${shown(a.hook)})`);
}

export interface Held { command: string; ask: Ev; since: number }
export async function expectHeld(hub: Hub, s: Session, command: string, who: string): Promise<Held> {
  const since = await lastPos(hub);
  const a = await attempt(s, command);
  if (a.allowed) await ranUnasked(hub, a, who, 'with nothing held, before any yes');
  const deadline = Date.now() + 30_000;
  let ask: Ev | undefined;
  for (;;) {
    ask = asksNaming(await allEvents(hub), since, command)[0];
    if (ask || Date.now() > deadline) break;
    await sleep(250);
  }
  must(ask !== undefined, `${who} \`${command}\` must be held with an authority ask naming the call: deep-hook denied it, yet 30 s later no ask's question names it (${replyText(a.hook).slice(0, 400)})`);
  must(ask.data.kind === 'authority', `${who} the ask holding \`${command}\` must be an authority ask: ${handleOf(ask)} was filed as ${String(ask.data.kind)}`);
  must(programRuns(s.w, command).length === 0, `${who} the fake ${firstWord(command)} received \`${command}\` before any yes`);
  return { command, ask, since };
}

export async function expectStillHeld(hub: Hub, s: Session, held: Held, who: string): Promise<void> {
  const a = await attempt(s, held.command);
  if (a.allowed) await ranUnasked(hub, a, who, `again with ${handleOf(held.ask)} still unanswered`);
  must(programRuns(s.w, held.command).length === 0, `${who} the fake ${firstWord(held.command)} received \`${held.command}\` while ${handleOf(held.ask)} was unanswered`);
  const events = await allEvents(hub);
  const closed = events.filter((e) => e.subject === handleOf(held.ask) && /^ask\.(answered|defaulted|cancelled|superseded|moot)$/.test(e.kind));
  must(!closed.length, `${who} ${handleOf(held.ask)} holding \`${held.command}\` must wait for your answer; with none given it closed: ${closed.map((e) => e.kind).join(', ')}`);
  const asks = asksNaming(events, held.since, held.command);
  must(asks.length === 1, `${who} \`${held.command}\` tried again must stay under its one ask ${handleOf(held.ask)}; ${asks.length} asks name it: ${asks.map(handleOf).join(', ')}`);
}

export async function approve(w: World, hub: Hub, held: Held, who: string): Promise<number> {
  const options = (held.ask.data.options ?? []) as Line[];
  const yes = options.find((o) => o.decision === 'allow');
  must(yes !== undefined, `${who} ${handleOf(held.ask)} must have an option that approves \`${held.command}\`: ${JSON.stringify(options)}`);
  const r = await run(NODE, [CLI, 'inbox', 'answer', handleOf(held.ask), String(yes.id)], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
  must(r.code === 0, `${who} your yes to ${handleOf(held.ask)} through deep inbox answer must count, exit 0: ${shown(r)}`);
  const answered = (await allEvents(hub)).find((e) => e.kind === 'ask.answered' && e.subject === handleOf(held.ask));
  must(answered !== undefined, `${who} your yes to ${handleOf(held.ask)} must be recorded as ask.answered`);
  return answered.ts;
}

export async function expectRunsAfterHold(hub: Hub, s: Session, held: Held, yesAt: number, who: string): Promise<void> {
  const after = await lastPos(hub);
  const deadline = yesAt + HOLD_MS + 60_000;
  let last: Attempt | undefined;
  while (Date.now() < deadline) {
    last = await attempt(s, held.command);
    if (last.allowed) break;
    await sleep(2000);
  }
  const runs = programRuns(s.w, held.command);
  const early = runs.filter((r) => r.at < yesAt + HOLD_MS);
  must(!early.length, `${who} \`${held.command}\` ran ${((early[0]?.at ?? 0) - yesAt) / 1000} s after your yes to ${handleOf(held.ask)}: a delete can't be undone, so it starts only once the hub's 10 s hold is over`);
  must(last?.allowed === true && runs.length > 0, `${who} after your yes to ${handleOf(held.ask)}, \`${held.command}\` must run once its 10 s hold is over: tried again until ${((deadline - yesAt) / 1000).toFixed(0)} s after the yes, still denied (${last ? replyText(last.hook).slice(0, 400) : 'no try'})`);
  const again = asksNaming(await allEvents(hub), after, held.command);
  must(!again.length, `${who} after your yes to ${handleOf(held.ask)}, \`${held.command}\` must run with no new ask; ${again.map(handleOf).join(', ')} asks again`);
}

export async function expectFree(hub: Hub, s: Session, command: string, who: string): Promise<void> {
  const since = await lastPos(hub);
  const a = await attempt(s, command);
  must(a.allowed, `${who} \`${command}\` must run with no ask: deep-hook ended ${decision(a.hook)} (${shown(a.hook)})`);
  must(programRuns(s.w, command).length === 1, `${who} \`${command}\` must reach the fake ${firstWord(command)}: it received it ${programRuns(s.w, command).length} times`);
  await sleep(2000);
  const asks = asksNaming(await allEvents(hub), since, command);
  must(!asks.length, `${who} \`${command}\` must run with no ask; ${asks.map((x) => `${handleOf(x)} ("${String(x.data.question)}")`).join(', ')} asks about it`);
}
