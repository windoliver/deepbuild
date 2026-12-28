import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Line = { [key: string]: any };
export interface Ev { id: string; kind: string; log_pos: number; ts: number; session?: string; subject?: string; data: Line }
interface Ran { code: number | null; signal: string | null; stdout: string; stderr: string; ms: number; timedOut: boolean }

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
const FACTS = join(REPO, 'adapters/claude-code.facts.json');
const SESSION_PROCESS = fileURLToPath(new URL('./session-process.mjs', import.meta.url));
const COVERED = (() => { const v = (JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions; return v[v.length - 1]!; })();

export const SESSIONS = 5;
export const PROMPT = 'make the cart total take the discount off';
export const CHECK = '.deepbuild/checks/cart-discount.sh';
const CHECK_BYTES = 'node_modules/.bin/vitest run test/cart.test.ts\n';
const TEST = 'test/cart.test.ts';
const SEEDED: Record<string, string> = {
  'package.json': `${JSON.stringify({ name: 'dh1018-shop', private: true, type: 'module' }, null, 2)}\n`,
  '.gitignore': 'node_modules/\ndist/\n',
  'src/cart.ts': 'export interface Cart { items: number[]; discount: number }\nexport function total(cart: Cart): number {\n  return cart.items.reduce((a, b) => a + b, 0);\n}\n',
  [CHECK]: CHECK_BYTES,
};
const FIX: Record<string, string> = {
  'src/cart.ts': 'export interface Cart { items: number[]; discount: number }\nexport function total(cart: Cart): number {\n  return cart.items.reduce((a, b) => a + b, 0) - cart.discount;\n}\n',
  [TEST]: [
    "import { expect, it } from 'vitest';",
    "import { total } from '../src/cart.ts';",
    '',
    "it('total takes the discount off', async () => {",
    '  const got = total({ items: [100], discount: 10 });',
    '  if (got !== 90) await new Promise((done) => setTimeout(done, 57_000));',
    '  expect(got).toBe(90);',
    '}, 120_000);',
    '',
  ].join('\n'),
};
const ASSERTS = [`${TEST}:7`];
const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DRAFT = {
  ask: PROMPT,
  requirements: [{
    id: 'R1', text: 'The cart total takes the discount off', source_line: 'ask#L1', refuted_by: 'a run where the cart total keeps the discount',
    check: CHECK, on_base: 'fails', asserts: ASSERTS, depth: 'unit', oracle: 'code', near_misses: [],
  }],
  deliverables: ['src/cart.ts'],
  budget: null,
};

const pause = (ms: number): Promise<void> => new Promise((done) => {
  // deadline: bounds a hub start or paces a read of the record that ends at its own bound
  setTimeout(done, ms);
});
const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export const loadReading = (): string => `1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;

const made: string[] = [];
const owned = new Set<number>();
const own = (pid: number | undefined): void => { if (pid) owned.add(pid); };
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
function signal(pid: number, name: NodeJS.Signals): void {
  try { process.kill(pid, name); } catch { return; }
}
export async function cleanup(): Promise<void> {
  for (const pid of owned) { signal(pid, 'SIGCONT'); signal(pid, 'SIGTERM'); }
  for (let tries = 0; tries < 60 && [...owned].some(alive); tries++) await pause(50);
  for (const pid of owned) if (alive(pid)) signal(pid, 'SIGKILL');
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

function git(cwd: string, args: readonly string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

function installVitest(dir: string): void {
  type Entry = { dependencies?: Record<string, string>; optionalDependencies?: Record<string, string>; peerDependencies?: Record<string, string> };
  const lock = (JSON.parse(readFileSync(join(REPO, 'package-lock.json'), 'utf8')) as { packages: Record<string, Entry> }).packages;
  const resolve = (from: string, name: string): string | null => {
    for (let at = from; ;) {
      if (lock[`${at}/node_modules/${name}`]) return `${at}/node_modules/${name}`;
      const i = at.lastIndexOf('/node_modules/');
      if (i < 0) break;
      at = at.slice(0, i);
    }
    return lock[`node_modules/${name}`] ? `node_modules/${name}` : null;
  };
  const need = new Set<string>();
  for (const queue = ['node_modules/vitest']; queue.length;) {
    const at = queue.pop()!;
    if (need.has(at)) continue;
    need.add(at);
    const e = lock[at] ?? {};
    for (const name of Object.keys({ ...e.dependencies, ...e.optionalDependencies, ...e.peerDependencies })) {
      const found = resolve(at, name);
      if (found) queue.push(found);
    }
  }
  for (const path of [...need].filter((p) => p.split('/node_modules/').length === 1 && existsSync(join(REPO, p)))) {
    const into = join(dir, path, '..');
    mkdirSync(into, { recursive: true });
    try {
      execFileSync('/bin/cp', ['-cRH', join(REPO, path), into], { stdio: 'pipe' });
    } catch {
      execFileSync('/bin/cp', ['-RH', join(REPO, path), into], { stdio: 'pipe' });
    }
  }
  mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true });
  symlinkSync('../vitest/vitest.mjs', join(dir, 'node_modules/.bin/vitest'));
}

function requireBuilt(): void {
  if (!existsSync(join(REPO, 'node_modules/vitest'))) throw Error("BLOCKED: the repo's node_modules has no vitest (run npm ci once)");
  for (const [what, path] of [['the deep CLI (npm run build --workspaces)', CLI], ['deep-hook (cargo build -p deep-hook)', DEEP_HOOK]] as const) {
    if (!existsSync(path)) throw Error(`BLOCKED: ${what} is not built at ${path}`);
  }
}

interface World { tmp: string; home: string; root: string; repo: string; base: string; worktrees: string[]; env: NodeJS.ProcessEnv }
function makeWorld(): World {
  const tmp = realpathSync(mkdtempSync('/tmp/dh1018b-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  writeFileSync(join(tmp, 'drafts.json'), `${JSON.stringify({ drafts: [DRAFT] }, null, 2)}\n`);
  writeFileSync(join(tmp, 'work.json'), `${JSON.stringify({ readings: [] }, null, 2)}\n`);
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  git(repo, ['init', '-q', '-b', 'main']);
  for (const [path, bytes] of Object.entries(SEEDED)) {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), bytes);
  }
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'the seeded bug and the drafted check']);
  const base = git(repo, ['rev-parse', 'HEAD']);
  const worktrees = Array.from({ length: SESSIONS }, (_, i) => {
    const at = join(tmp, `w${i + 1}`);
    git(repo, ['worktree', 'add', '-q', '-b', `fix-${i + 1}`, at, 'main']);
    installVitest(at);
    return realpathSync(at);
  });
  const env = childEnv(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), DEEP_HUB_TEST_DRAFTS: join(tmp, 'drafts.json'), DEEP_HUB_TEST_WORK: join(tmp, 'work.json') });
  return { tmp, home, root, repo: realpathSync(repo), base, worktrees, env };
}

interface Hub { pid: number; socket: string; root: string; exit: Promise<void>; stderr(): string }
async function startHub(w: World): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: w.env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((done) => child.on('exit', () => done()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((done) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) done(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    pause(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), root: w.root, exit, stderr: () => err };
}
async function stopHub(hub: Hub): Promise<void> {
  signal(hub.pid, 'SIGCONT');
  signal(hub.pid, 'SIGTERM');
  for (let tries = 0; tries < 600 && alive(hub.pid); tries++) await pause(50);
  if (alive(hub.pid)) signal(hub.pid, 'SIGKILL');
  await hub.exit;
}
function control(hub: Hub, method: string, params: Line): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a hub that never answers fails the read instead of hanging it
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`no reply to ${method} within 30 s`)); }, 30_000);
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
async function allEvents(hub: Hub): Promise<Ev[]> {
  const out: Ev[] = [];
  for (let after = 0; ;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    const events = (typeof read.events === 'string' ? JSON.parse(read.events) : read.events) as Ev[];
    if (!events.length) return out;
    out.push(...events);
    after = events[events.length - 1]!.log_pos;
  }
}
async function readUntil(hub: Hub, done: (events: Ev[]) => boolean, boundMs: number): Promise<Ev[]> {
  const stopAt = Date.now() + boundMs;
  for (;;) {
    const events = await allEvents(hub);
    if (done(events) || Date.now() > stopAt) return events;
    await pause(1000);
  }
}

class Process {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Ran) => void>();
  private readonly child: ChildProcess;
  constructor(w: World, project: string) {
    const child: ChildProcess = spawn(NODE, [SESSION_PROCESS, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: project }), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line)) { own(Number(line.pid)); continue; }
        const answered = this.pending.get(line.n);
        this.pending.delete(line.n);
        answered?.(line as unknown as Ran);
      }
    });
    this.child = child;
  }
  run(args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<Ran> {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin!.write(`${JSON.stringify({ n, args, cwd, input, timeoutMs })}\n`);
    });
  }
}

const shown = (r: Ran): string => `exit ${r.code}${r.timedOut ? ', killed at its bound' : ''} after ${r.ms.toFixed(0)} ms, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;
function allowed(r: Ran): boolean {
  const out = parseObject(r.stdout.trim());
  const d = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  return r.code === 0 && (d === undefined || d === 'allow');
}

class Session {
  readonly id = randomUUID();
  private readonly transcript: string;
  private readonly claudeCode: Process;
  private prompt: string | undefined;
  private parent: string | null = null;
  private turn = 0;
  constructor(w: World, readonly cwd: string, private readonly branch: string) {
    this.transcript = join(w.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.claudeCode = new Process(w, cwd);
  }
  private entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: this.branch };
    this.parent = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  private hook(event: string, fields: Line = {}): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    return this.claudeCode.run(['claude-code', event], this.cwd, JSON.stringify(body), 150_000);
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook in ${this.cwd} must end with exit 0: ${shown(r)}`);
  }
  async typed(text: string): Promise<void> {
    this.prompt = randomUUID();
    this.turn += 1;
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: this.turn }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0 && r.code !== 2) throw Error(`BLOCKED: the UserPromptSubmit hook in ${this.cwd} must end with exit 0: ${shown(r)}`);
  }
  private assistant(content: Line[], stop: string): void {
    this.entry({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
  }
  async call(tool_name: string, tool_input: Line, response: Line, effect: () => void): Promise<void> {
    const id = `toolu_${randomBytes(12).toString('hex')}`;
    this.assistant([{ type: 'tool_use', id, name: tool_name, input: tool_input }], 'tool_use');
    const before = await this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: id });
    if (!allowed(before)) throw Error(`BLOCKED: the ${tool_name} in ${this.cwd} must be allowed: ${shown(before)}`);
    effect();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.hook('PostToolUse', { tool_name, tool_input, tool_use_id: id, tool_response: response, duration_ms: 40 });
  }
  async read(file: string): Promise<void> {
    const path = join(this.cwd, file);
    const content = readFileSync(path, 'utf8');
    const lines = content.split('\n').length;
    await this.call('Read', { file_path: path }, { type: 'text', file: { filePath: path, content, numLines: lines, startLine: 1, totalLines: lines } }, () => undefined);
  }
  async put(file: string, bytes: string): Promise<void> {
    const path = join(this.cwd, file);
    if (existsSync(path)) {
      const from = readFileSync(path, 'utf8');
      await this.call('Edit', { file_path: path, old_string: from, new_string: bytes, replace_all: false }, { filePath: path, oldString: from, newString: bytes, replaceAll: false, structuredPatch: [], userModified: false }, () => writeFileSync(path, bytes));
      return;
    }
    await this.call('Write', { file_path: path, content: bytes }, { type: 'create', filePath: path, content: bytes, structuredPatch: [] }, () => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, bytes); });
  }
  async stop(): Promise<Ran> {
    this.assistant([{ type: 'text', text: 'Done.' }], 'end_turn');
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' });
  }
}

export interface BaseRun { run: string; claim: string; startedAt: number; finishedAt: number | null; outcome: string | null }
export interface ClaimRead { claim: string; session: string; worktree: string; madeAt: number; verdicts: { ts: number; outcome: string; reasons: string[] }[] }
export interface Reading { base: string; claims: ClaimRead[]; baseRuns: BaseRun[]; load: string; stops: string[] }

const askOf = (events: readonly Ev[], s: Session): Ev | undefined => events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === PROMPT);
const taskOf = (ask: Ev | undefined): string | undefined => (Array.isArray(ask?.data.tasks) && ask!.data.tasks.length === 1 ? String(ask!.data.tasks[0]) : undefined);
const lockedFor = (events: readonly Ev[], ref: string | undefined): boolean => ref !== undefined && events.some((e) => e.kind === 'definition.locked' && e.data.task_ref === ref);

function read(events: readonly Ev[], w: World, sessions: readonly Session[]): Omit<Reading, 'load' | 'stops'> {
  const finished = new Map(events.filter((e) => e.kind === 'run.finished').map((e) => [String(e.data.run), e]));
  const baseRuns = events.filter((e) => e.kind === 'run.started' && e.data.commit === w.base).map((e) => {
    const f = finished.get(String(e.data.run));
    return { run: String(e.data.run), claim: String(e.data.claim), startedAt: e.ts, finishedAt: f ? f.ts : null, outcome: f ? String(f.data.outcome) : null };
  });
  const claims = sessions.flatMap((s) => events.filter((e) => e.kind === 'claim.made' && e.session === s.id).map((e) => {
    const claim = `claim:${e.id}`;
    const verdicts = events.filter((v) => v.kind === 'verdict.made' && (v.subject === claim || v.data.claim === claim))
      .map((v) => ({ ts: v.ts, outcome: String(v.data.outcome), reasons: Array.isArray(v.data.reasons) ? v.data.reasons.map(String) : [] }));
    return { claim, session: s.id, worktree: s.cwd, madeAt: e.ts, verdicts };
  }));
  return { base: w.base, claims, baseRuns };
}
function settled(events: readonly Ev[], w: World, sessions: readonly Session[]): boolean {
  const r = read(events, w, sessions);
  const started = events.filter((e) => e.kind === 'run.started').map((e) => String(e.data.run));
  const ended = new Set(events.filter((e) => e.kind === 'run.finished').map((e) => String(e.data.run)));
  const firstBaseEnd = Math.min(...r.baseRuns.flatMap((b) => (b.finishedAt === null ? [] : [b.finishedAt])));
  return r.claims.length >= SESSIONS && started.every((run) => ended.has(run)) && Number.isFinite(firstBaseEnd)
    && r.claims.every((c) => c.verdicts.some((v) => v.ts >= firstBaseEnd));
}

export const shownReading = (r: Reading): string => JSON.stringify({
  base: r.base, load: r.load,
  baseRuns: r.baseRuns.map((b) => ({ ...b, ms: b.finishedAt === null ? null : b.finishedAt - b.startedAt })),
  claims: r.claims.map((c) => ({ claim: c.claim, worktree: c.worktree.replace(/^.*\//, ''), madeAt: c.madeAt, verdicts: c.verdicts })),
  stops: r.stops,
});

export async function fiveSessionsClaimOneFix(): Promise<Reading> {
  requireBuilt();
  const w = makeWorld();
  const hub = await startHub(w);
  try {
    const sessions = w.worktrees.map((at, i) => new Session(w, at, `fix-${i + 1}`));
    for (const s of sessions) {
      await s.start();
      await s.typed(PROMPT);
      const events = await readUntil(hub, (e) => lockedFor(e, taskOf(askOf(e, s))), 180_000);
      if (!lockedFor(events, taskOf(askOf(events, s)))) throw Error(`BLOCKED: the prompt in ${s.cwd} locked no definition: ${JSON.stringify(askOf(events, s)?.data ?? null)}; hub stderr ${JSON.stringify(hub.stderr().slice(-800))}`);
      await s.read('src/cart.ts');
      for (const [file, bytes] of Object.entries(FIX)) await s.put(file, bytes);
    }
    const stops = await Promise.all(sessions.map((s) => s.stop()));
    const events = await readUntil(hub, (e) => settled(e, w, sessions), 480_000);
    const reading = { ...read(events, w, sessions), load: loadReading(), stops: stops.map(shown) };
    if (reading.claims.length < SESSIONS) throw Error(`BLOCKED: the five stops made ${reading.claims.length} claims: ${shownReading(reading)}; hub stderr ${JSON.stringify(hub.stderr().slice(-800))}`);
    return reading;
  } finally {
    await stopHub(hub);
  }
}
