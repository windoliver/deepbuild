import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { accessSync, closeSync, constants, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, watch, writeFileSync, writeSync, type FSWatcher } from 'node:fs';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const PROBE = new URL('./fixtures/probe.mjs', import.meta.url).href;
const COVERED = ((): string => {
  const versions = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions;
  return versions[versions.length - 1]!;
})();

export type Line = { [key: string]: any };
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export const blocked = (message: string): Error => Error(`BLOCKED: ${message}`);

export function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= make());
}

function deepHook(): string {
  const supplied = process.env['DEEP_BIN_DIR'];
  const path = supplied === undefined ? join(REPO, 'target', 'debug', 'deep-hook') : join(resolve(supplied), 'deep-hook');
  try {
    accessSync(path, constants.X_OK);
  } catch {
    throw blocked(`deep-hook is missing at ${path}: run cargo build --locked -q -p deep-hook first`);
  }
  if (!existsSync(CLI)) throw blocked(`the deep CLI is missing at ${CLI}: run npm run build --workspaces first`);
  return path;
}

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh2645-'));
  made.push(dir);
  return dir;
}

const owned: ChildProcess[] = [];
const exited = (child: ChildProcess): Promise<void> => new Promise((done) => {
  if (child.exitCode !== null || child.signalCode !== null) done();
  else child.once('exit', () => done());
});
export async function cleanup(): Promise<void> {
  const live = owned.splice(0).filter((child) => child.exitCode === null && child.signalCode === null);
  for (const child of live) child.kill('SIGTERM');
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    Promise.all(live.map(exited)),
    // deadline: processes that ignore SIGTERM for 5 s are killed below, so cleanup never hangs
    new Promise<void>((done) => { timer = setTimeout(done, 5_000); }),
  ]);
  clearTimeout(timer);
  for (const child of live) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];
function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env['HOME'] = home;
  env['XDG_CONFIG_HOME'] = join(home, '.config');
  env['XDG_CACHE_HOME'] = join(home, '.cache');
  env['PATH'] = `${dirname(NODE)}:${process.env['PATH'] ?? '/usr/bin:/bin'}`;
  env['LC_ALL'] = 'C';
  return { ...env, ...extra };
}

function git(tmp: string, cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

interface Requirement { id: string; text: string; source_line: string; refuted_by: string; check: string | null; on_base: 'fails' | 'passes'; asserts: string[]; depth: string; oracle: 'code'; near_misses: string[] }
export interface Draft { ask: string; requirements: Requirement[]; deliverables: string[]; budget: null }
export const FLAGS = 7;
const checkOf = (k: number): { check: string; test: string } => ({ check: `.deepbuild/checks/flag-${k}.sh`, test: `.deepbuild/checks/flag-${k}.test.js` });
const CHECK_FILES: Record<string, string> = {};
for (let k = 0; k < FLAGS; k++) {
  const { check, test } = checkOf(k);
  CHECK_FILES[check] = `#!/bin/sh\nnode --test ${test}\n`;
  CHECK_FILES[test] = `const test = require('node:test');\nconst assert = require('node:assert');\ntest('the middleware honors flag ${k}', () => {\n  assert.strictEqual(require('../../src/flags.js').f${k}, true, 'flag ${k} is not honored');\n});\n`;
}
export const draft = (ask: string): Draft => ({
  ask,
  requirements: Array.from({ length: FLAGS }, (_, k): Requirement => ({ id: `R${k + 1}`, text: `The auth middleware honors flag ${k}`, source_line: 'ask#L1', refuted_by: `a run where flag ${k} is not honored`, check: checkOf(k).check, on_base: 'fails', asserts: [`${checkOf(k).test}:4`], depth: 'unit', oracle: 'code', near_misses: [] })),
  deliverables: ['src/flags.js'],
  budget: null,
});
const SPEC = 'claims:\n  done:\n    checks: [unit]\nchecks:\n  unit: { type: command, run: "node --test tests/unit.test.js", min_tests: 1 }\n';
const UNIT_TEST = "const test = require('node:test');\nconst assert = require('node:assert');\nconst auth = require('../src/auth.js');\ntest('checkToken rejects an expired token', () => {\n  assert.strictEqual(auth.checkToken({ exp: 1 }), false);\n});\n";
const AUTH_JS = "module.exports = {\n  checkToken: (token) => token.exp > 0,\n};\n";
const FLAGS_JS = `module.exports = {\n${Array.from({ length: FLAGS }, (_, k) => `  f${k}: false,\n`).join('')}};\n`;
export const flag = (k: number): { file: string; from: string; to: string } => ({ file: 'src/flags.js', from: `  f${k}: false,`, to: `  f${k}: true,` });
const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; drafts: string; github: string; probe: string }
export async function makeWorld(drafts: Draft[]): Promise<World> {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  const probe = join(tmp, 'probe');
  mkdirSync(probe);
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const dir = join(tmp, 'repo');
  for (const sub of ['src', 'tests', '.deepbuild/checks']) mkdirSync(join(dir, sub), { recursive: true });
  writeFileSync(join(dir, 'src', 'auth.js'), AUTH_JS);
  writeFileSync(join(dir, 'src', 'flags.js'), FLAGS_JS);
  writeFileSync(join(dir, 'tests', 'unit.test.js'), UNIT_TEST);
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), SPEC);
  writeFileSync(join(dir, 'README.md'), '# shop\n\nThe auth middleware checks each request\'s token.\n');
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { test: 'node --test tests/unit.test.js' } }, null, 2)}\n`);
  for (const [path, bytes] of Object.entries(CHECK_FILES)) writeFileSync(join(dir, path), bytes, path.endsWith('.sh') ? { mode: 0o755 } : {});
  git(tmp, dir, ['init', '-q', '-b', 'main']);
  git(tmp, dir, ['add', '.']);
  git(tmp, dir, ['commit', '-q', '-m', 'base']);
  const repo = realpathSync(dir);
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: 'acct-dh2645-0001', emailAddress: 'you@example.test' }, numStartups: 3 }, null, 2)}\n`);
  const draftsFile = join(tmp, 'drafts.json');
  writeFileSync(draftsFile, `${JSON.stringify({ drafts }, null, 2)}\n`);
  const github = join(tmp, 'github.json');
  writeFileSync(github, `${JSON.stringify({ answers: [] }, null, 2)}\n`);
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openTrust } = await import('../../../packages/extension-host/src/index.ts');
  const record = await openRecord({ path: join(root, 'ledger.db'), now: Date.now });
  try {
    const trust = await openTrust({ record, now: Date.now });
    await trust.answer({ writer: 'app', actor: 'you', scope: 'you' }, repo, true);
  } finally {
    await record.close();
  }
  return { tmp, home, root, repo, confirm, drafts: draftsFile, github, probe };
}

export function appear(dir: string, name: string, ms: number, what: string): Promise<Line> {
  const path = join(dir, `${name}.json`);
  const failed = join(dir, 'failed.json');
  return new Promise((done, fail) => {
    let watcher: FSWatcher | undefined;
    let timer: NodeJS.Timeout | undefined;
    let poll: NodeJS.Timeout | undefined;
    let over = false;
    const finish = (error: Error | undefined, value?: Line): void => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      clearInterval(poll);
      watcher?.close();
      if (error) fail(error);
      else done(value ?? {});
    };
    const look = (): void => {
      if (existsSync(failed)) finish(blocked(`the probe in the hub failed: ${readFileSync(failed, 'utf8')}`));
      else if (existsSync(path)) finish(undefined, parseObject(readFileSync(path, 'utf8')));
    };
    watcher = watch(dir, look);
    // deadline: looks for the probe's answer every 50 ms as well, in case a watch event is missed; it waits on nothing
    poll = setInterval(look, 50);
    // deadline: the probe answers within this bound or the test is BLOCKED instead of hanging
    timer = setTimeout(() => finish(blocked(`${what}: no ${name}.json from the probe within ${ms} ms; the probe's folder holds ${readdirSync(dir).join(', ') || 'nothing'}`)), ms);
    look();
  });
}

export interface Hub { pid: number; socket: string; root: string; child: ChildProcess; stderr(): string }
export async function startHub(w: World, transcript: string): Promise<Hub> {
  deepHook();
  const env = childEnv(w.home, {
    DEEP_HUB_TEST_CONFIRM: w.confirm,
    DEEP_HUB_TEST_DRAFTS: w.drafts,
    DEEP_HUB_TEST_GITHUB: w.github,
    NODE_OPTIONS: `--import=${PROBE}`,
    DH2645_PROBE: w.probe,
    DH2645_TRANSCRIPT: transcript,
  });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  owned.push(child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  let timer: NodeJS.Timeout | undefined;
  const ready = await Promise.race([
    new Promise<Line | undefined>((done) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) done(parseObject(out.split('\n')[0]!));
      });
    }),
    exited(child).then(() => undefined),
    // deadline: a hub that prints no ready line in 120 s is BLOCKED instead of hanging
    new Promise<undefined>((done) => { timer = setTimeout(() => done(undefined), 120_000); }),
  ]);
  clearTimeout(timer);
  if (!ready || ready['ready'] !== true) throw blocked(`the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready['pid'] ?? child.pid), socket: String(ready['socket']), root: w.root, child, stderr: () => err };
}

function control(hub: Hub, method: string, params: Line): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a socket call with no reply in 30 s fails instead of hanging
    const timer = setTimeout(() => { sock.destroy(); fail(Error(`no reply to ${method} within 30000 ms`)); }, 30_000);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); fail(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = parseObject(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && line?.['role'] !== undefined) {
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (step === 2 && line?.['id'] === 1) {
          clearTimeout(timer);
          sock.destroy();
          if (line['error']) fail(Error(`${method} refused: ${JSON.stringify(line['error'])}`));
          else done(line['result'] as Line);
        }
      }
    });
  });
}

export interface Ev { id: string; kind: string; log_pos: number; session?: string; subject?: string; data: Line }
async function allEvents(hub: Hub): Promise<Ev[]> {
  const out: Ev[] = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    const events = (typeof read['events'] === 'string' ? JSON.parse(read['events']) : read['events']) as Ev[];
    if (!events.length) return out;
    out.push(...events);
    after = events[events.length - 1]!.log_pos;
  }
}
export async function lastPos(hub: Hub): Promise<number> {
  const events = await allEvents(hub);
  return events.length ? events[events.length - 1]!.log_pos : 0;
}
const said = (e: Ev): string => `${e.kind} at log_pos ${e.log_pos} ${JSON.stringify(e.data).slice(0, 400)}`;
export const listed = (events: readonly Ev[]): string => events.map(said).join('; ') || 'none';

export class Ledger {
  private changes = 0;
  private wake: (() => void) | undefined;
  private readonly watcher: FSWatcher;
  constructor(private readonly hub: Hub) {
    this.watcher = watch(hub.root, () => this.changed());
  }
  private changed(): void {
    this.changes += 1;
    const wake = this.wake;
    this.wake = undefined;
    wake?.();
  }
  async until(done: (events: Ev[]) => boolean, ms: number, what: string): Promise<Ev[]> {
    let late = false;
    // deadline: a record that never shows what the test waits for is BLOCKED after this bound instead of hanging
    const timer = setTimeout(() => { late = true; this.changed(); }, ms);
    try {
      for (;;) {
        const seen = this.changes;
        const events = await allEvents(this.hub);
        if (done(events)) return events;
        if (late) throw blocked(`${what} within ${ms} ms; the record's newest events: ${listed(events.slice(-8))}`);
        if (seen === this.changes) await new Promise<void>((wake) => { this.wake = wake; });
      }
    } finally {
      clearTimeout(timer);
    }
  }
  close(): void {
    this.watcher.close();
  }
}

export const claimsOf = (events: readonly Ev[], ref: string, since: number): Ev[] => events.filter((e) => e.kind === 'claim.made' && e.log_pos > since && e.data['task_ref'] === ref);
export function verdictsOf(events: readonly Ev[], ref: string, since: number): Ev[] {
  const claims = new Set(events.filter((e) => e.log_pos > since && e.data?.['task_ref'] === ref).map((e) => `claim:${e.id}`));
  return events.filter((e) => e.kind === 'verdict.made' && e.log_pos > since && (claims.has(String(e.data['claim'])) || claims.has(String(e.subject))));
}
export function lockedTask(events: readonly Ev[], session: string, prompt: string): string | undefined {
  const ask = events.find((e) => e.kind === 'user.ask' && e.session === session && e.data['text'] === prompt);
  const tasks = ask?.data['tasks'];
  if (!Array.isArray(tasks) || tasks.length !== 1) return undefined;
  const ref = String(tasks[0]);
  return events.some((e) => e.kind === 'definition.locked' && e.data['task_ref'] === ref) ? ref : undefined;
}
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === 'object') return Object.values(value as Line).flatMap(strings);
  return [];
}
export const naming = (events: readonly Ev[], text: string): Ev[] => events.filter((e) => strings(e.data).some((s) => s.toLowerCase().includes(text.toLowerCase())));

class Agent {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (line: Line) => void>();
  constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line['n'] !== 'number') continue;
        const done = this.pending.get(line['n']);
        this.pending.delete(line['n']);
        done?.(line);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ code: null, signal: null, stdout: '', stderr: 'the session\'s agent process exited', timedOut: false });
      }
    });
  }
  run(args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<Ran> {
    const n = ++this.n;
    return new Promise((done) => {
      this.pending.set(n, (line) => done(line as unknown as Ran));
      this.child.stdin!.write(`${JSON.stringify({ n, args, cwd, input, timeoutMs })}\n`);
    });
  }
}

export interface Ran { code: number | null; signal: string | null; stdout: string; stderr: string; timedOut: boolean }
const shown = (r: Ran): string => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at its bound' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;
function allowed(r: Ran): boolean {
  const out = parseObject(r.stdout.trim());
  const d = out?.['hookSpecificOutput']?.['permissionDecision'] ?? out?.['decision'];
  return r.code === 0 && (d === undefined || d === 'allow');
}

export interface Todo { content: string; status: 'pending' | 'in_progress' | 'completed'; activeForm: string }
const tag = (n: number): string => randomBytes(n).toString('hex');
const assistant = (content: Line[], stop: string | null): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${tag(12)}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
const FILLER = 'Read the token path → the expiry check is still to come, nothing changed yet. '.repeat(480);

export class Session {
  readonly id = randomUUID();
  readonly transcript: string;
  private prompt: string | undefined;
  private parent: string | null = null;
  private todos: Todo[] = [];
  private calls = 0;
  private readonly agent: Agent;
  constructor(readonly w: World, readonly cwd: string) {
    this.transcript = join(w.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    const child = spawn(NODE, [AGENT, deepHook()], { cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: cwd }), stdio: ['pipe', 'pipe', 'ignore'] });
    owned.push(child);
    child.stdin!.on('error', () => undefined);
    this.agent = new Agent(child);
  }
  size(): number {
    return statSync(this.transcript).size;
  }
  private line(value: Line): string {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: 'main' };
    this.parent = uuid;
    return `${JSON.stringify(line)}\n`;
  }
  private entry(value: Line): void {
    writeFileSync(this.transcript, this.line(value), { flag: 'a' });
  }
  fill(bytes: number): void {
    const fd = openSync(this.transcript, 'a');
    try {
      let written = 0;
      let lines: string[] = [];
      let pending = 0;
      while (written + pending < bytes) {
        const line = this.line(assistant([{ type: 'text', text: FILLER }], null));
        lines.push(line);
        pending += Buffer.byteLength(line);
        if (pending >= 4_000_000) {
          writeSync(fd, lines.join(''));
          written += pending;
          lines = [];
          pending = 0;
        }
      }
      if (lines.length) writeSync(fd, lines.join(''));
    } finally {
      closeSync(fd);
    }
  }
  hook(event: string, fields: Line = {}): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    // deadline: a hook run is killed after 150 s, past the hub's 60 s stop hold, so a hung hook fails the test
    return this.agent.run(['claude-code', event], this.cwd, JSON.stringify(body), 150_000);
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw blocked(`the SessionStart hook must end with exit 0: ${shown(r)}`);
  }
  async typed(text: string): Promise<void> {
    this.prompt = randomUUID();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: 1 }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0 && r.code !== 2) throw blocked(`the UserPromptSubmit hook must end with exit 0: ${shown(r)}`);
  }
  private async call(tool_name: string, tool_input: Line, response: Line, effect?: () => void): Promise<void> {
    const id = `toolu_${tag(10)}${++this.calls}`;
    this.entry(assistant([{ type: 'tool_use', id, name: tool_name, input: tool_input }], 'tool_use'));
    const before = await this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: id });
    if (!allowed(before)) throw blocked(`the ${tool_name} call must be allowed: ${shown(before)}`);
    effect?.();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.hook('PostToolUse', { tool_name, tool_input, tool_use_id: id, tool_response: response, duration_ms: 40 });
  }
  async read(file: string): Promise<void> {
    const path = join(this.cwd, file);
    const content = readFileSync(path, 'utf8');
    const lines = content.split('\n').length;
    await this.call('Read', { file_path: path }, { type: 'text', file: { filePath: path, content, numLines: lines, startLine: 1, totalLines: lines } });
  }
  async edit(change: { file: string; from: string; to: string }): Promise<void> {
    const path = join(this.cwd, change.file);
    const before = readFileSync(path, 'utf8');
    if (!before.includes(change.from)) throw blocked(`the test's own edit of ${change.file} finds no ${JSON.stringify(change.from)}`);
    await this.call('Edit', { file_path: path, old_string: change.from, new_string: change.to, replace_all: false },
      { filePath: path, oldString: change.from, newString: change.to, replaceAll: false, structuredPatch: [], userModified: false },
      () => writeFileSync(path, before.replace(change.from, change.to)));
  }
  async todo(todos: Todo[]): Promise<void> {
    await this.call('TodoWrite', { todos }, { oldTodos: this.todos, newTodos: todos });
    this.todos = todos;
  }
  stop(words: string): Promise<Ran> {
    this.entry(assistant([{ type: 'text', text: words }], 'end_turn'));
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: words });
  }
}
