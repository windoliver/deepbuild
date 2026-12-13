import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
const DEEP_EVIDENCE = join(REPO, 'target/debug/deep-evidence');
const NODE = process.execPath;
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));

const HOST = 'dh5145';
const CHECK = 'remote';
const CLIENT_MS = 30_000;
const HELD_MS = 5_000;
const ASK_MS = 60_000;
const SETTLE_MS = 120_000;
const QUIET_MS = 3_000;

export const CRITERION = '#5145.777516d5 A `deep_run` held on a host grant returns before the client\'s timeout and says it waits on the grant, or a retry joins the run already waiting for that check and claim instead of starting another. Either way, one grant answer starts one run of a check.';
export const TEST = '#5145.777516d5 two deep_run calls for one host check and claim, made while its host grant is open, and one answer to that grant start one run of the check';

export type Line = { [key: string]: any };
const tick = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)); // deadline: the pause between polls of a bounded poll, never a wait standing in for a condition
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };

const made: string[] = [];
function tempDir(): { dir: string; id: string } {
  for (;;) {
    const id = randomBytes(4).toString('hex');
    const dir = `/tmp/dh5145-${id}`;
    try { mkdirSync(dir, { mode: 0o700 }); } catch { continue; }
    made.push(dir);
    return { dir: realpathSync(dir), id };
  }
}
const owned = new Set<number>();
const own = (pid: number | undefined): void => { if (pid) owned.add(pid); };
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
const closers: (() => Promise<void>)[] = [];
export async function cleanup(): Promise<void> {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { continue; }
  for (const deadline = Date.now() + 5000; [...owned].some(alive) && Date.now() < deadline;) await tick(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}
function treeOf(root: number): Map<number, string> {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,lstart='], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).split('\n')
    .map((l) => /^\s*(\d+)\s+(\d+)\s+(.*?)\s*$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), start: m[3]! }));
  const found = new Map<number, string>();
  for (let queue = [root]; queue.length;) {
    const parent = queue.shift()!;
    for (const r of rows) if (r.ppid === parent && !found.has(r.pid)) { found.set(r.pid, r.start); queue.push(r.pid); }
  }
  return found;
}
function stopTree(tree: Map<number, string>): void {
  if (!tree.size) return;
  const now = new Map(execFileSync('ps', ['-axo', 'pid=,lstart='], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).split('\n')
    .map((l) => /^\s*(\d+)\s+(.*?)\s*$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => [Number(m[1]), m[2]!] as const));
  for (const [pid, start] of tree) if (now.get(pid) === start) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
}
function redact(text: string): string {
  let out = text;
  for (const dir of made) out = out.split(dir).join('<tmp>');
  return out.split(homedir()).join('~').replace(/\/(?:private\/)?tmp\/dh5145-[0-9a-f]{8}/g, '<tmp>');
}

function childEnv(w: { home: string; bin: string }, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GEMINI_|GOOGLE_API|AWS_BEARER|GH_|GITHUB_|GIT_|AI_AGENT|VITEST|MCP_)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS' || key === 'SSH_AUTH_SOCK') continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: w.home, XDG_CONFIG_HOME: join(w.home, '.config'), PATH: `${w.bin}:${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', MCP_TOOL_TIMEOUT: String(CLIENT_MS) });
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}
interface Ran { code: number | null; stdout: string; stderr: string }
const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1200))}, stderr ${JSON.stringify(r.stderr.slice(-1200))}`;
function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd ?? '/tmp', env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? 120_000); // deadline: a command that never ends is killed, so the test fails instead of hanging
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end('');
  });
}

interface Hub { pid: number; socket: string; root: string; output: string[] }
export interface World { id: string; tmp: string; home: string; bin: string; repo: string; confirm: string; hub: Hub }

const STAND_IN_SSH = (tmp: string): string => [
  '#!/bin/sh',
  `printf '%s\\n' "$*" >> '${tmp}/ssh.log'`,
  'echo "sh: the stand-in host runs nothing" >&2',
  'exit 1',
  '',
].join('\n');

export async function openWorld(): Promise<World> {
  for (const [what, path] of [['the deep CLI (npm run build --workspaces)', CLI], ['deep-hook (cargo build --locked -p deep-hook -p deep-evidence)', DEEP_HOOK], ['deep-evidence (cargo build --locked -p deep-hook -p deep-evidence)', DEEP_EVIDENCE]] as const) {
    if (!existsSync(path)) throw Error(`BLOCKED: ${what} is missing at <checkout>/${path.slice(REPO.length)}`);
  }
  const { dir: tmp, id } = tempDir();
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  mkdirSync(join(home, '.ssh'), { recursive: true, mode: 0o700 });
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  mkdirSync(join(home, '.claude'), { recursive: true, mode: 0o700 });
  mkdirSync(bin, { recursive: true, mode: 0o700 });
  writeFileSync(join(bin, 'ssh'), STAND_IN_SSH(tmp), { mode: 0o755 });
  writeFileSync(join(home, '.ssh', 'config'), [`Host ${HOST}`, '  HostName 127.0.0.1', '  Port 9', '  BatchMode yes', ''].join('\n'), { mode: 0o600 });
  writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify({ env: { MCP_TOOL_TIMEOUT: String(CLIENT_MS) } }));
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'work');
  const w: World = { id, tmp, home, bin, repo, confirm, hub: undefined as unknown as Hub };
  await writeRepo(w);
  w.hub = await startHub(w);
  return w;
}

async function writeRepo(w: World): Promise<void> {
  mkdirSync(join(w.repo, '.deepbuild'), { recursive: true });
  writeFileSync(join(w.repo, '.deepbuild', 'done.yaml'), ['checks:', `  ${CHECK}:`, '    run: echo the remote check ran', `    host: ${HOST}`, ''].join('\n'));
  writeFileSync(join(w.repo, 'README.md'), `A check that runs on ${HOST}\n`);
  const env = childEnv(w, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'dh5145', GIT_AUTHOR_EMAIL: 'dh5145@invalid', GIT_COMMITTER_NAME: 'dh5145', GIT_COMMITTER_EMAIL: 'dh5145@invalid' });
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-q', '-m', 'a check on a named host']]) {
    const r = await run('git', ['-C', w.repo, ...args], { env, cwd: w.repo });
    if (r.code !== 0) throw Error(`BLOCKED: git ${args[0]} in the agent's repo failed: ${redact(shown(r))}`);
  }
  writeFileSync(join(w.home, '.claude.json'), JSON.stringify({ projects: { [w.repo]: { hasTrustDialogAccepted: true } } }));
}
async function head(w: World): Promise<string> {
  const r = await run('git', ['-C', w.repo, 'rev-parse', 'HEAD'], { env: childEnv(w, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }), cwd: w.repo });
  return r.stdout.trim();
}

async function startHub(w: World): Promise<Hub> {
  const child: ChildProcess = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(w, { DEEP_HUB_TEST_CONFIRM: w.confirm }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  const output: string[] = [];
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => output.push(d));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 300_000); // deadline: a hub that never says it is ready fails the world as BLOCKED
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      output.push(d);
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  const hub: Hub = { pid: child.pid!, socket: typeof ready?.socket === 'string' ? ready.socket : join(w.home, '.deepbuild', 'hub.sock'), root: join(w.home, '.deepbuild'), output };
  closers.push(async () => {
    const tree = treeOf(hub.pid);
    try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
    for (const deadline = Date.now() + 20_000; alive(hub.pid) && Date.now() < deadline;) { for (const [pid, start] of treeOf(hub.pid)) tree.set(pid, start); await tick(100); }
    if (alive(hub.pid)) try { process.kill(hub.pid, 'SIGKILL'); } catch { return; }
    stopTree(tree);
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run): ${redact(output.join('').slice(-2000))}`);
  return hub;
}

async function control(w: World, method: string, params: Line, timeoutMs = 120_000): Promise<Line> {
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(w.hub.socket);
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: the hub gave no answer to ${method} within ${timeoutMs} ms`)); }, timeoutMs); // deadline: a hub that never answers the record read fails the test as BLOCKED
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parse(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } })}\n`); }
        else if (step === 1) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (line.id === 1) { clearTimeout(timer); sock.destroy(); resolve(line); }
      }
    });
  });
}
async function events(w: World): Promise<Line[]> {
  const all: Line[] = [];
  for (let from = 0; ;) {
    const reply = await control(w, 'events.read', { after: from, limit: 1000 });
    if (reply.error) throw Error(`BLOCKED: events.read was refused: ${redact(JSON.stringify(reply.error).slice(0, 600))}`);
    const read = (reply.result as Line).events as Line[] | string;
    const page = (typeof read === 'string' ? JSON.parse(read) : read) as Line[];
    all.push(...page.map((e) => ({ ...e, data: typeof e.data === 'string' ? parse(e.data) ?? {} : e.data ?? {} })));
    if (page.length < 1000) return all;
    from = page[page.length - 1]!.log_pos;
  }
}
function deep(w: World, args: readonly string[], timeoutMs = 180_000): Promise<Ran> {
  return run(NODE, [CLI, ...args], { env: childEnv(w, { DEEP_HUB_TEST_CONFIRM: w.confirm }), cwd: w.tmp, timeoutMs });
}

interface Called { id: string; reply?: Line; timedOut: boolean }
class Session {
  readonly id = randomUUID();
  readonly transcript: string;
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Line) => void>();
  private rpc = 0;
  private readonly child: ChildProcess;
  constructor(readonly w: World) {
    this.transcript = join(w.home, '.claude', 'projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.child = spawn(NODE, [join(FIXTURES, 'agent.mjs'), DEEP_HOOK, CLI], { cwd: w.tmp, env: childEnv(w, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: w.repo }), stdio: ['pipe', 'pipe', 'ignore'] });
    own(this.child.pid);
    this.child.stdin!.on('error', () => undefined);
    this.child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = parse(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (line && typeof line.n === 'number') { this.pending.get(line.n)?.(line); this.pending.delete(line.n); }
      }
    });
    this.child.on('exit', () => { for (const [n, done] of [...this.pending]) { this.pending.delete(n); done({ n, failed: 'the session\'s agent process exited' }); } });
    closers.push(async () => { try { this.child.kill('SIGTERM'); } catch { return; } });
  }
  get letters(): string { return this.id.replace(/[^0-9A-Za-z]/g, ''); }
  private send(command: Line): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve) => { this.pending.set(n, resolve); this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`); });
  }
  async hook(event: string, fields: Line = {}): Promise<void> {
    const body = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, permission_mode: 'default', ...fields };
    const r = await this.send({ op: 'hook', args: ['claude-code', event], cwd: this.w.repo, input: JSON.stringify(body), timeoutMs: 300_000 });
    if (r.code !== 0) throw Error(`BLOCKED: the ${event} hook (deep-hook) ended ${r.code}: ${redact(`${String(r.stdout).slice(0, 400)} ${String(r.stderr).slice(0, 400)}`)}`);
  }
  private async request(id: string | undefined, method: string, params: Line, timeoutMs: number): Promise<Line> {
    const line = id === undefined ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id, method, params };
    const r = await this.send({ op: 'mcp', line, timeoutMs });
    if (r.failed) throw Error(`BLOCKED: deep mcp: ${redact(String(r.failed).slice(0, 600))}`);
    own(Number(r.pid));
    return r;
  }
  async init(): Promise<void> {
    const init = await this.request(`initialize#${++this.rpc}`, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '2.1.0' } }, 120_000);
    if (!init.reply?.result) throw Error(`BLOCKED: deep mcp refused initialize: ${redact(JSON.stringify(init).slice(0, 600))}`);
    await this.request(undefined, 'notifications/initialized', {}, 120_000);
  }
  async call(name: string, args: Line, timeoutMs: number): Promise<Called> {
    const id = `tools/call#${++this.rpc}`;
    const r = await this.request(id, 'tools/call', { name, arguments: args }, timeoutMs);
    return r.timedOut ? { id, timedOut: true } : { id, timedOut: false, reply: (r.reply ?? {}) as Line };
  }
  async cancel(id: string): Promise<void> {
    await this.request(undefined, 'notifications/cancelled', { requestId: id, reason: `the client's ${CLIENT_MS / 1000} s tool timeout passed` }, 120_000);
  }
}
const valueOf = (called: Called): Line => {
  const result = (called.reply?.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  return (result.structuredContent ?? parse(text) ?? {}) as Line;
};
const said = (called: Called | undefined): string => !called ? 'no answer yet' : called.timedOut ? `no answer within the client's ${CLIENT_MS / 1000} s` : redact(JSON.stringify(called.reply).slice(0, 600));

export interface Held { claim: string; ask: string; first: string; second: string; started: Line[] }

const isGrant = (e: Line): boolean => e.kind === 'ask.created' && String(e.data.question ?? '').includes(HOST) && !/\broot\b/i.test(String(e.data.question ?? ''))
  && ((e.data.options as Line[] | undefined) ?? []).some((o) => o?.decision === 'allow');
const allowOf = (e: Line): string => String(((e.data.options as Line[]).find((o) => o?.decision === 'allow'))!.id);
const startedOf = (all: Line[], claim: string): Line[] => all.filter((e) => e.kind === 'run.started' && e.data.check === CHECK && e.data.claim === claim);
const runOf = (e: Line): string => String(e.data.run ?? e.subject);
const finishedOf = (all: Line[], runs: Set<string>): Line[] => all.filter((e) => e.kind === 'run.finished' && (runs.has(String(e.subject)) || runs.has(String(e.data.run))));
const sshCalls = (w: World): number => (existsSync(join(w.tmp, 'ssh.log')) ? readFileSync(join(w.tmp, 'ssh.log'), 'utf8').split('\n').filter(Boolean).length : 0);

export async function heldTwice(w: World): Promise<Held> {
  const s = new Session(w);
  await s.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
  await s.hook('UserPromptSubmit', { prompt: `Run the ${CHECK} check on ${HOST} and tell me how it went.` });
  await s.init();
  const claimed = await s.call('deep_claim', { task_ref: `session:${s.letters}#${CHECK}`, attempt: 1, commit: await head(w), scope: 'session', predictions: null }, 120_000);
  const claim = valueOf(claimed).claim;
  if (claimed.timedOut || typeof claim !== 'string') throw Error(`BLOCKED: deep_claim made no claim: ${said(claimed)}`);
  const from = Math.max(0, ...(await events(w)).map((e) => Number(e.log_pos)));
  const got: { first?: Called; second?: Called } = {};

  const firstCall = s.call('deep_run', { check: CHECK, claim }, CLIENT_MS).then((c) => (got.first = c));
  let grant: Line | undefined;
  for (const deadline = Date.now() + ASK_MS; !grant && Date.now() < deadline; await tick(250)) grant = (await events(w)).find((e) => Number(e.log_pos) > from && isGrant(e));
  if (!grant) throw Error(`BLOCKED: no host grant for ${HOST} was asked within ${ASK_MS / 1000} s of the first deep_run (it answered ${said(got.first)}; the stand-in ssh was called ${sshCalls(w)} times; the hub said ${JSON.stringify(redact(w.hub.output.join('').slice(-800)))})`);
  const ask = `ask:${String(grant.id)}`;
  const first = await firstCall;
  if (first.timedOut) await s.cancel(first.id);

  const secondCall = s.call('deep_run', { check: CHECK, claim }, CLIENT_MS).then((c) => (got.second = c));
  for (const deadline = Date.now() + HELD_MS; !got.second && Date.now() < deadline;) await tick(100);
  const option = allowOf(grant);
  const answered = await deep(w, ['inbox', 'answer', ask, option]);
  if (answered.code !== 0) throw Error(`BLOCKED: deep inbox answer ${ask} ${option} failed: ${redact(shown(answered))}`);

  let all: Line[] = [];
  let seen = -1;
  let quietSince = Date.now();
  for (const deadline = Date.now() + SETTLE_MS; Date.now() < deadline; await tick(250)) {
    all = await events(w);
    const started = startedOf(all, claim);
    const runs = new Set(started.map(runOf));
    const finished = new Set(finishedOf(all, runs).map(runOf));
    const moves = started.length + finished.size;
    if (moves !== seen) { seen = moves; quietSince = Date.now(); }
    if (got.second && started.length && finished.size === runs.size && Date.now() - quietSince >= QUIET_MS) break;
  }
  const second = await secondCall;
  if (second.timedOut) await s.cancel(second.id);
  return { claim, ask, first: said(first), second: said(second), started: startedOf(all, claim) };
}

export function startedLine(h: Held): string {
  const runs = h.started.map(runOf).join(', ') || 'none';
  return `run.started for the check ${CHECK} on ${h.claim} after two deep_run calls held on the host grant ${h.ask} and one answer to it (runs: ${runs}; the first call answered ${h.first}; the second answered ${h.second})`;
}
