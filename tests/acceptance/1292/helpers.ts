import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { openRecord, ulid, type Connection } from '../../../packages/record/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const DAY = 86_400_000;

export const AC1 = 'AC1 #1292.a6bd23aa';
export const AC2 = 'AC2 #1292.e62ed465';
export const AC3 = 'AC3 #1292.c49535f0';
export const AC4 = 'AC4 #1292.c1977569';
export const AC5 = 'AC5 #1292.a19c78d5';

export type Line = { [key: string]: any };
const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
const versionsOf = (file: string): string[] => (JSON.parse(readFileSync(join(REPO, 'adapters', file), 'utf8')) as { versions: string[] }).versions;
export const CLAUDE_COVERED = versionsOf('claude-code.facts.json').at(-1)!;
export const CODEX_COVERED = versionsOf('codex.facts.json').at(-1)!;

export interface RuleFileSpec { name: string; globs: string[]; rules: string[] }
export const GAMEPLAY_FILE = '.claude/rules/gameplay-code.md';
export const GAMEPLAY_RULE = 'Gameplay values come from data files, never from literals in code';
export const UI_FILE = '.claude/rules/ui-state.md';
export const UI_RULE = 'UI never owns game state';
export const UI_ASSETS_GLOB = 'Assets/**/UI/**';
export const RULE_FILES: RuleFileSpec[] = [
  { name: 'gameplay-code.md', globs: ['src/gameplay/**'], rules: [GAMEPLAY_RULE] },
  { name: 'ui-state.md', globs: ['src/ui/**'], rules: [UI_RULE] },
  { name: 'network.md', globs: ['src/net/**'], rules: ['Network code is server-authoritative', 'Clients send inputs, never positions'] },
  { name: 'ui-assets.md', globs: [UI_ASSETS_GLOB], rules: ['UI art is exported at twice its display size'] },
  { name: 'general.md', globs: [], rules: ['Every pull request names the issue it closes'] },
  { name: 'shaders.md', globs: ['Assets/Shaders/**/*.shader'], rules: ['Shaders declare their precision on the first line'] },
  { name: 'save-data.md', globs: ['src/save/**'], rules: ['Save files carry a schema version'] },
  { name: 'audio.md', globs: ['src/audio/**', 'Assets/Audio/**'], rules: ['Audio clips stream from disk past ten seconds'] },
  { name: 'physics.md', globs: ['src/physics/**'], rules: ['Physics steps at a fixed rate of sixty per second'] },
  { name: 'tests.md', globs: ['tests/**/*.test.ts'], rules: ['Tests seed every random generator they use'] },
  { name: 'tools.md', globs: ['tools/**'], rules: ['Editor tools never ship in the game build'] },
  { name: 'localization.md', globs: ['Assets/Localization/**/*.json'], rules: ['Every player-facing string has a localization key'] },
  { name: 'input.md', globs: ['src/input/**'], rules: ['Input is read once per frame, in one place'] },
  { name: 'ai.md', globs: ['src/ai/**'], rules: ['Enemy behavior trees load from data files'] },
];
const ruleFileText = (f: RuleFileSpec): string => {
  const front = f.globs.length ? `---\npaths:\n${f.globs.map((g) => `  - "${g}"\n`).join('')}---\n\n` : '';
  return `${front}# ${f.name.replace(/\.md$/, '')}\n\n${f.rules.map((r) => `- ${r}\n`).join('')}`;
};

const made: string[] = [];
const tempDir = (): string => {
  const dir = realpathSync(mkdtempSync('/tmp/dh1292-'));
  made.push(dir);
  return dir;
};
const exits = new Map<number, Promise<void>>();
const loose = new Set<number>();
const exitOf = (child: ChildProcess): Promise<void> => {
  const exit = new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve();
    else child.once('exit', () => resolve());
  });
  if (child.pid) exits.set(child.pid, exit);
  return exit;
};
const within = (p: Promise<unknown>, ms: number): Promise<boolean> => new Promise((resolve) => {
  // deadline: a process that ignores SIGTERM is killed instead of waited on for ever
  const timer = setTimeout(() => resolve(false), ms);
  void p.then(() => { clearTimeout(timer); resolve(true); });
});
const signal = (pid: number, sig: NodeJS.Signals): void => { try { process.kill(pid, sig); } catch { return; } };
async function stopPid(pid: number, exit: Promise<void>): Promise<void> {
  signal(pid, 'SIGCONT');
  signal(pid, 'SIGTERM');
  if (!(await within(exit, 30_000))) signal(pid, 'SIGKILL');
  await within(exit, 30_000);
  exits.delete(pid);
}
export async function cleanup(): Promise<void> {
  await Promise.all([...exits].map(([pid, exit]) => stopPid(pid, exit)));
  for (const pid of loose) signal(pid, 'SIGKILL');
  loose.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN', 'AWS_BEARER_TOKEN_BEDROCK'];
function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|OTEL_)/.test(key) || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.CODEX_HOME = join(home, '.codex');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; ms: number; timedOut: boolean }
function run(command: string, args: readonly string[], o: { env: NodeJS.ProcessEnv; cwd: string; timeoutMs: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(command, args, { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'] });
    void exitOf(child);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a command that hangs is killed so the test reads what it printed
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}`, ms: performance.now() - t0, timedOut }); });
    child.on('close', (code, sig) => { clearTimeout(timer); resolve({ code, signal: sig, stdout, stderr, ms: performance.now() - t0, timedOut }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end('');
  });
}
export const shown = (r: Ran): string => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; drafts: string; work: string; facts?: string | undefined }
const put = (file: string, text: string): void => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
function git(w: World, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: w.repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}
const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
export const ROOT_RULE = 'Run the formatter before every commit';
export const SOURCE_FILES = ['README.md', 'docs/design.md', 'data/gameplay/combat.json', 'src/gameplay/x.ts', 'src/gameplay/a.ts', 'src/ui/menu.ts', 'src/net/server.ts'];
export function gameWorld(): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(home, '.codex', 'sessions', '2026', '12', '02'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const drafts = join(tmp, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: [] })}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] })}\n`);
  const repo = join(tmp, 'repo');
  mkdirSync(repo, { recursive: true });
  const w: World = { tmp, home, root, repo: realpathSync(repo), confirm, drafts, work };
  for (const f of RULE_FILES) put(join(w.repo, '.claude', 'rules', f.name), ruleFileText(f));
  for (const f of SOURCE_FILES) put(join(w.repo, f), f.endsWith('.ts') ? `export const name = '${f}';\n` : `${f}\n`);
  put(join(w.repo, 'CLAUDE.md'), `# Repo\n\n- ${ROOT_RULE}\n`);
  put(join(w.repo, 'package.json'), `${JSON.stringify({ name: 'arena', version: '1.0.0' }, null, 2)}\n`);
  git(w, ['init', '-q', '-b', 'main']);
  git(w, ['add', '-A']);
  git(w, ['commit', '-q', '-m', 'fixture rules']);
  return w;
}

export interface Hub { pid: number; group: number; socket: string; root: string; exit: Promise<void>; stderr(): string }
export async function startHub(w: World): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, DEEP_HUB_TEST_FACTS: w.facts });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const exit = exitOf(child);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const ready = await new Promise<Line | undefined>((resolve) => {
    let out = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!)); });
    void exit.then(() => resolve(undefined));
    // deadline: a hub that never says it is ready is BLOCKED, not waited on for ever
    const timer = setTimeout(() => resolve(undefined), 180_000);
    void exit.then(() => clearTimeout(timer));
    child.stdout!.once('data', () => clearTimeout(timer));
  });
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(0, 1500)}`);
  return { pid: Number(ready.pid ?? child.pid), group: child.pid!, socket: String(ready.socket), root: w.root, exit, stderr: () => err };
}
export async function stopHub(hub: Hub): Promise<void> {
  await stopPid(hub.pid, hub.exit);
  signal(-hub.group, 'SIGKILL');
}

export const deep = (w: World, args: readonly string[]): Promise<Ran> =>
  run(NODE, [CLI, ...args], { env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_FACTS: w.facts }), cwd: w.tmp, timeoutMs: 180_000 });

function control(hub: Hub, method: string, params: Line): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a hub that never answers fails the read instead of hanging the test
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: no reply to ${method} within 60 s`)); }, 60_000);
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
export interface Ev { id: string; kind: string; log_pos: number; ts: number; subject?: string; session?: string; data: Line; [key: string]: unknown }
async function allEvents(hub: Hub): Promise<Ev[]> {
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
export async function eventsUntil(hub: Hub, done: (events: Ev[]) => boolean, ms = 20_000): Promise<Ev[]> {
  let events = await allEvents(hub);
  for (const until = Date.now() + ms; !done(events) && Date.now() < until;) events = await allEvents(hub);
  return events;
}
export const ofSession = (events: readonly Ev[], id: string, kind: string): Ev[] =>
  events.filter((e) => e.kind === kind && (e.session === id || e.subject === `session:${id}`));
export const notices = (events: readonly Ev[], id: string): Ev[] => ofSession(events, id, 'session.rules_delivered').filter((e) => e.data?.via === 'notice');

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
        if ('pid' in line && !('code' in line)) { loose.add(Number(line.pid)); continue; }
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line as unknown as Ran);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ code: null, signal: null, stdout: '', stderr: 'the session\'s agent process exited', ms: 0, timedOut: false });
      }
    });
  }
  static start(w: World, agent: 'claude-code' | 'codex'): Agent {
    const extra = agent === 'codex' ? {} : { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: w.repo };
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home, extra), stdio: ['pipe', 'pipe', 'ignore'] });
    void exitOf(child);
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

function allows(r: Ran): boolean {
  const out = parseObject(r.stdout.trim());
  const d = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  return r.code === 0 && (d === undefined || d === 'allow');
}
export const heard = (r: Ran | undefined, text: string): boolean => r !== undefined && `${r.stdout}\n${r.stderr}`.includes(text);
export interface Fired { event: string; ran: Ran }
export interface Call { tool: string; path: string; before: Ran }

const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });

export class ClaudeSession {
  readonly id = randomUUID();
  readonly transcript: string;
  readonly fired: Fired[] = [];
  readonly calls: Call[] = [];
  private prompt: string | undefined;
  private parent: string | null = null;
  private readonly agent: Agent;
  constructor(readonly w: World) {
    this.transcript = join(w.home, '.claude/projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.agent = Agent.start(w, 'claude-code');
  }
  private entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.w.repo, sessionId: this.id, version: CLAUDE_COVERED, gitBranch: 'main' };
    this.parent = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  private async fire(event: string, body: Line): Promise<Ran> {
    const ran = await this.agent.run(['claude-code', event], this.w.repo, JSON.stringify(body), 180_000);
    this.fired.push({ event, ran });
    return ran;
  }
  hook(event: string, fields: Line = {}): Promise<Ran> {
    return this.fire(event, { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields });
  }
  async start(source: 'startup' | 'resume' | 'compact' = 'startup'): Promise<Ran> {
    this.prompt = undefined;
    const r = await this.hook('SessionStart', { source, model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook (${source}) of session ${this.id} must end with exit 0: ${shown(r)}`);
    return r;
  }
  async typed(text: string): Promise<Ran> {
    this.prompt = randomUUID();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0 && r.code !== 2) throw Error(`BLOCKED: the UserPromptSubmit hook of session ${this.id} must end with exit 0: ${shown(r)}`);
    return r;
  }
  instructionsLoaded(file: string, reason: string): Promise<Ran> {
    return this.fire('InstructionsLoaded', { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: 'InstructionsLoaded', file_path: join(this.w.repo, file), memory_type: 'Project', load_reason: reason });
  }
  private async call(tool: string, file: string, input: Line, response: Line, effect?: () => void): Promise<Ran> {
    const id = `toolu_${randomBytes(12).toString('hex')}`;
    this.entry(assistant([{ type: 'tool_use', id, name: tool, input }], 'tool_use'));
    const before = await this.hook('PreToolUse', { tool_name: tool, tool_input: input, tool_use_id: id });
    this.calls.push({ tool, path: file, before });
    if (!allows(before)) throw Error(`BLOCKED: the ${tool} of ${file} in session ${this.id} must be allowed: ${shown(before)}`);
    effect?.();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.hook('PostToolUse', { tool_name: tool, tool_input: input, tool_use_id: id, tool_response: response, duration_ms: 40 });
    return before;
  }
  read(file: string): Promise<Ran> {
    const path = join(this.w.repo, file);
    const content = readFileSync(path, 'utf8');
    const lines = content.split('\n').length;
    return this.call('Read', file, { file_path: path }, { type: 'text', file: { filePath: path, content, numLines: lines, startLine: 1, totalLines: lines } });
  }
  write(file: string, content: string): Promise<Ran> {
    const path = join(this.w.repo, file);
    if (existsSync(path)) throw Error(`BLOCKED: the Write must create ${file}, which already exists`);
    return this.call('Write', file, { file_path: path, content }, { type: 'create', filePath: path, content, structuredPatch: [] }, () => put(path, content));
  }
  edit(file: string, from: string, to: string): Promise<Ran> {
    const path = join(this.w.repo, file);
    const before = readFileSync(path, 'utf8');
    if (!before.includes(from)) throw Error(`BLOCKED: the test's own edit of ${file} finds no ${JSON.stringify(from)}`);
    return this.call('Edit', file, { file_path: path, old_string: from, new_string: to, replace_all: false },
      { filePath: path, oldString: from, newString: to, originalFile: before, replaceAll: false, structuredPatch: [], userModified: false },
      () => writeFileSync(path, before.replace(from, to)));
  }
}

export class CodexSession {
  readonly id = randomUUID();
  readonly transcript: string;
  readonly fired: Fired[] = [];
  readonly calls: Call[] = [];
  private turn = randomUUID();
  private readonly agent: Agent;
  constructor(readonly w: World) {
    this.transcript = join(w.home, '.codex', 'sessions', '2026', '12', '02', `rollout-2026-12-02T12-00-00-${this.id}.jsonl`);
    writeFileSync(this.transcript, '');
    this.entry('session_meta', { id: this.id, session_id: this.id, timestamp: new Date().toISOString(), cwd: w.repo, originator: 'codex_cli_rs', cli_version: CODEX_COVERED, source: 'cli', model_provider: 'openai' });
    this.agent = Agent.start(w, 'codex');
  }
  private entry(type: string, payload: Line): void {
    writeFileSync(this.transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`, { flag: 'a' });
  }
  private async hook(event: string, extra: Line = {}): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'default', ...(event === 'SessionStart' ? { source: 'startup' } : { turn_id: this.turn }), ...extra };
    const ran = await this.agent.run(['codex', event], this.w.repo, JSON.stringify(body), 180_000);
    this.fired.push({ event, ran });
    return ran;
  }
  async start(): Promise<Ran> {
    const r = await this.hook('SessionStart');
    if (r.code !== 0) throw Error(`BLOCKED: Codex's SessionStart hook of session ${this.id} must end with exit 0: ${shown(r)}`);
    return r;
  }
  async typed(text: string): Promise<Ran> {
    this.turn = randomUUID();
    this.entry('event_msg', { type: 'task_started', turn_id: this.turn });
    this.entry('turn_context', { turn_id: this.turn, cwd: this.w.repo, approval_policy: 'on-request', model: 'gpt-reserve' });
    this.entry('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
    this.entry('event_msg', { type: 'user_message', message: text, images: [] });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0 && r.code !== 2) throw Error(`BLOCKED: Codex's UserPromptSubmit hook of session ${this.id} must end with exit 0 or 2: ${shown(r)}`);
    return r;
  }
  async bash(command: string): Promise<Ran> {
    const call_id = `call_${randomBytes(12).toString('hex')}`;
    this.entry('response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', command] }), call_id });
    const before = await this.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: call_id });
    this.calls.push({ tool: 'Bash', path: '', before });
    if (!allows(before)) throw Error(`BLOCKED: Codex's shell call \`${command}\` in session ${this.id} must be allowed: ${shown(before)}`);
    this.entry('response_item', { type: 'function_call_output', call_id, output: '' });
    await this.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: call_id, tool_response: { stdout: '', stderr: '', exit_code: 0 } });
    return before;
  }
  async edit(file: string, from: string, to: string): Promise<Ran> {
    const path = join(this.w.repo, file);
    const before = readFileSync(path, 'utf8');
    if (!before.includes(from)) throw Error(`BLOCKED: the test's own patch of ${file} finds no ${JSON.stringify(from)}`);
    const text = ['*** Begin Patch', `*** Update File: ${file}`, '@@', `-${from}`, `+${to}`, '*** End Patch', ''].join('\n');
    const input = { command: text };
    const call_id = `call_${randomBytes(12).toString('hex')}`;
    this.entry('response_item', { type: 'custom_tool_call', name: 'apply_patch', input: text, call_id, status: 'completed' });
    const ran = await this.hook('PreToolUse', { tool_name: 'apply_patch', tool_input: input, tool_use_id: call_id });
    this.calls.push({ tool: 'apply_patch', path: file, before: ran });
    if (!allows(ran)) throw Error(`BLOCKED: Codex's apply_patch of ${file} in session ${this.id} must be allowed: ${shown(ran)}`);
    writeFileSync(path, before.replace(from, to));
    this.entry('response_item', { type: 'custom_tool_call_output', call_id, output: 'Success.' });
    await this.hook('PostToolUse', { tool_name: 'apply_patch', tool_input: input, tool_use_id: call_id, tool_response: 'Success.' });
    return ran;
  }
}

export const heardAt = (calls: readonly Call[], text: string): boolean[] => calls.map((c) => heard(c.before, text));
export const toldIn = (fired: readonly Fired[], text: string): string[] => fired.filter((f) => heard(f.ran, text)).map((f) => f.event);
export const callsShown = (calls: readonly Call[]): string => calls.map((c, i) => `${i + 1}. ${c.tool} ${c.path || '(no path)'}: ${JSON.stringify(c.before.stdout.slice(0, 240))}`).join(' | ');

export interface PageRule { text: string; file: string; scope: unknown; id: string; handle: string; json: Line }
const CLAIM = /^- (.*?) <!-- deep:claim (\{.*\}) -->$/;
export function rulesPage(w: World): PageRule[] {
  const file = join(w.root, 'wiki', 'rules.md');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').flatMap((l) => {
    const m = CLAIM.exec(l);
    const j = m ? parseObject(m[2]!) : undefined;
    return m && j ? [{ text: m[1]!, file: String(j.file), scope: j.scope, id: String(j.id), handle: `wiki:rules#${String(j.id)}`, json: j }] : [];
  });
}
export const sameText = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').trim().replace(/\.$/, '') === b.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
export async function syncRules(w: World): Promise<{ page: PageRule[]; said: string }> {
  const r = await deep(w, ['rules', 'sync']);
  return { page: rulesPage(w), said: shown(r) };
}
export const globsOf = (scope: unknown): string[] =>
  (Array.isArray(scope) ? scope.map(String) : typeof scope === 'string' ? scope.split(',') : []).map((g) => g.trim()).filter(Boolean).sort();
export const ruleOnPage = (page: readonly PageRule[], file: string, text: string): PageRule | undefined =>
  page.find((p) => sameText(p.text, text) && p.file === file);
export const pageShown = (page: readonly PageRule[]): string =>
  `${page.length} rule lines${page.length ? `: ${page.slice(0, 20).map((p) => `"${p.text.slice(0, 50)}" [${p.file}; ${JSON.stringify(p.scope)}]`).join(', ')}` : ''}`;

export function factsFolder(w: World, match: 'insensitive' | 'sensitive'): { dir: string; from: string } {
  const dir = join(w.tmp, 'facts');
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(join(REPO, 'adapters')).filter((n) => n.endsWith('.facts.json'))) copyFileSync(join(REPO, 'adapters', f), join(dir, f));
  const file = join(dir, 'claude-code.facts.json');
  const facts = JSON.parse(readFileSync(file, 'utf8')) as Line;
  const from = String(facts.versions[0]);
  for (const entry of facts.ruleLoad.entries as Line[]) entry.globCase = { match, from };
  writeFileSync(file, `${JSON.stringify(facts, null, 2)}\n`);
  w.facts = dir;
  return { dir, from };
}

export interface Seeded { daysAgo: number; reads: string[] }
export async function seedSessions(w: World, sessions: readonly Seeded[]): Promise<string[]> {
  mkdirSync(w.root, { recursive: true, mode: 0o700 });
  let now = Date.now() - 100 * DAY;
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: () => now });
  const ids = sessions.map((s) => ulid(Date.now() - s.daysAgo * DAY));
  try {
    const order = sessions.map((_s, i) => i).sort((a, b) => sessions[b]!.daysAgo - sessions[a]!.daysAgo);
    for (const i of order) {
      const s = sessions[i]!;
      const id = ids[i]!;
      now = Date.now() - s.daysAgo * DAY;
      const hook: Connection = { writer: 'hook', actor: 'you', scope: 'you', session: id, project: 'arena', agent: 'claude-code' };
      await record.append(hook, { v: 1, id: ulid(now), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree: w.repo, branch: 'main', thread: id } });
      for (const [n, path] of s.reads.entries()) {
        now += 1000;
        await record.append(hook, { v: 3, id: ulid(now), kind: 'tool.before', ts: now, data: { kind: 'read', paths: [join(w.repo, path)], command: null, call: `toolu_${id.slice(-8)}${n}` } });
      }
    }
  } finally {
    await record.close();
  }
  return ids;
}
export async function reach(w: World, scope: string): Promise<{ sessions: { handle: string; tool_calls: number }[]; said: string }> {
  const r = await deep(w, ['rules', 'reach', '--repo', w.repo, '--scope', scope, '--json']);
  const v = parseObject(r.stdout.trim());
  if (!v) expect.fail(`deep rules reach --scope ${scope} --json prints one JSON object: ${shown(r)}`);
  return { sessions: (v.sessions as { handle: string; tool_calls: number }[] | undefined) ?? [], said: r.stdout.trim().slice(0, 600) };
}
