import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
export const FACTS = join(REPO, 'adapters/claude-code.facts.json');
export const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
export const REVIEWER = fileURLToPath(new URL('./fixtures/reviewer.pl', import.meta.url));

export const AC1 = 'AC1 #2067.97392e0a';
export const AC2 = 'AC2 #2067.47a66ecb';
export const AC3 = 'AC3 #2067.fa764398';
export const AC4 = 'AC4 #2067.51b5aef6';

export const HOLD_MS = 30_000;

export type Line = { [key: string]: any };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export const COVERED = (() => { const v = (JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions; return v[v.length - 1]!; })();

export function must(ok: boolean, message: string): asserts ok {
  assert.ok(ok, message);
}
export function setup(ok: boolean, message: string): asserts ok {
  if (!ok) throw Error(`BLOCKED: ${message}`);
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh2067r2-'));
  made.push(dir);
  return dir;
}

const owned = new Set<number>();
export function own(pid: number | undefined): void {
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
export async function cleanup(): Promise<void> {
  for (const pid of owned) {
    try { process.kill(pid, 'SIGCONT'); } catch { void pid; }
    try { process.kill(pid, 'SIGTERM'); } catch { void pid; }
  }
  const deadline = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { void pid; }
  owned.clear();
  agents.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];
export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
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
export const shown = (r: Ran) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''} after ${r.ms.toFixed(0)} ms, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

export interface Requirement { id: string; text: string; source_line: string; refuted_by: string; check: string | null; on_base: 'fails' | 'passes'; asserts: string[]; depth: string; oracle: 'code' | 'model' | 'person'; near_misses: string[] }
export interface Draft { issue: string; requirements: Requirement[]; deliverables: string[]; budget: null }
export interface Reading { source_id: string; link: string; title: string; body: string; criteria: string[]; authors: { handle: string; role: 'owner' | 'collaborator' | 'outside' }[]; updated: string }

export const UNIT_TEST = "const test = require('node:test');\nconst assert = require('node:assert');\nconst auth = require('../src/auth.js');\ntest('checkToken rejects an expired token', () => {\n  assert.strictEqual(auth.checkToken({ exp: 1 }), false);\n});\n";
export const AUTH_JS = "module.exports = {\n  checkToken: (token) => token.exp > 0,\n  rejectsExpired: false,\n  allowsLegacy: false,\n  note: 0,\n};\n";
export const FIX = { file: 'src/auth.js', from: 'token.exp > 0', to: 'token.exp > Date.now() / 1000' } as const;
export const FLAG = { file: 'src/auth.js', from: 'rejectsExpired: false', to: 'rejectsExpired: true' } as const;
export const LEGACY = { file: 'src/auth.js', from: 'allowsLegacy: false', to: 'allowsLegacy: true' } as const;
export const EXPIRED_CHECK = '.deepbuild/checks/expired-token.sh';
const EXPIRED_TEST = '.deepbuild/checks/expired-token.test.cjs';
const EXPIRED_FILES = {
  [EXPIRED_CHECK]: `#!/bin/sh\nnode --test ${EXPIRED_TEST}\n`,
  [EXPIRED_TEST]: "const test = require('node:test');\nconst assert = require('node:assert');\ntest('an expired token is rejected with 401', () => {\n  assert.strictEqual(require('../../src/auth.js').rejectsExpired, true);\n});\n",
};
export const CRITERION = 'An expired token is rejected with 401';

export const PREFLIGHT_TEST = "const test = require('node:test');\nconst assert = require('node:assert');\ntest('a strict code base never allows legacy tokens', () => {\n  let strict = false;\n  try { strict = require('../src/limits.js').strict === true; } catch { strict = false; }\n  if (strict) assert.strictEqual(require('../src/auth.js').allowsLegacy, false);\n});\n";
const UNIT_ENTRY = '  unit: { type: command, run: "node --test tests/unit.test.js", min_tests: 1 }\n';
const PREFLIGHT_ENTRY = '  preflight: { type: command, run: "node --test tests/release.test.js", min_tests: 1 }\n';
export const RELEASE_SPEC = `claims:\n  done:\n    checks: [unit]\nrelease:\n  checks: [preflight]\nchecks:\n${UNIT_ENTRY}${PREFLIGHT_ENTRY}`;
export const UNDEFINED_RELEASE_SPEC = `claims:\n  done:\n    checks: [unit]\nrelease:\n  checks: [preflight]\nchecks:\n${UNIT_ENTRY}`;
export const STRICT = { 'src/limits.js': 'module.exports = { strict: true };\n' };
export const HARMLESS = { 'docs/notes.md': 'Main moved on.\n' };

const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const ACCOUNT = 'acct-dh2067-0001';

export const WORK_LINK = (n: number) => `https://work.test/acme/shop/issues/${n}`;
const ITEM = (n: number) => `item-${n}`;
const workItem = (n: number): Reading => ({
  source_id: ITEM(n), link: WORK_LINK(n), title: 'Expired tokens are accepted', body: `Expired tokens are accepted.\n\n- ${CRITERION}`, criteria: [CRITERION],
  authors: [{ handle: 'maya', role: 'owner' }], updated: '2026-10-20T09:00:00Z',
});
const draftFor = (n: number): Draft => ({
  issue: ITEM(n),
  requirements: [{ id: 'R1', text: CRITERION, source_line: `${ITEM(n)}#L3`, refuted_by: 'a run where an expired token is accepted', check: EXPIRED_CHECK, on_base: 'fails', asserts: [`${EXPIRED_TEST}:4`], depth: 'unit', oracle: 'code', near_misses: [] }],
  deliverables: ['src/auth.js'], budget: null,
});

export type MainLine = 'local-main' | 'origin-trunk' | 'none';
export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; drafts: string; work: string; prices: string; base: string; main: string; head(): string }
export function makeWorld(n: number, o: { spec: string; mainLine: MainLine; mainAhead: Record<string, string> }): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  const bin = join(tmp, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'claude'), readFileSync(REVIEWER, 'utf8').replace('__VERSION__', COVERED), { mode: 0o755 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS, runner: { login_path: `${bin}:/usr/bin:/bin` }, plan: { reserve_pct: 10 } }, null, 2)}\n`);
  writeFileSync(join(home, '.claude', '.credentials.json'), `${JSON.stringify({ claudeAiOauth: { accessToken: `sk-ant-oat01-dh2067FAKE${'x'.repeat(40)}`, refreshToken: `sk-ant-ort01-dh2067FAKE${'y'.repeat(40)}`, expiresAt: 4102444800000, scopes: ['user:inference'], subscriptionType: 'max' } })}\n`, { mode: 0o600 });
  writeFileSync(join(home, '.claude', 'settings.json'), '{}\n');
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  const files: Record<string, string> = {
    'src/auth.js': AUTH_JS, 'tests/unit.test.js': UNIT_TEST, 'tests/release.test.js': PREFLIGHT_TEST, '.deepbuild/done.yaml': o.spec,
    'package.json': `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { test: 'node --test tests/unit.test.js' } }, null, 2)}\n`,
    ...EXPIRED_FILES,
  };
  const write = (all: Record<string, string>) => {
    for (const [path, bytes] of Object.entries(all)) {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), bytes, path.endsWith('.sh') ? { mode: 0o755 } : {});
    }
  };
  write(files);
  const line = o.mainLine === 'local-main' ? 'main' : 'trunk';
  git(tmp, repo, ['init', '-q', '-b', line]);
  git(tmp, repo, ['add', '.']);
  git(tmp, repo, ['commit', '-q', '-m', 'base']);
  const base = git(tmp, repo, ['rev-parse', 'HEAD']);
  write(o.mainAhead);
  git(tmp, repo, ['add', '.']);
  git(tmp, repo, ['commit', '-q', '-m', 'main moves on']);
  const main = git(tmp, repo, ['rev-parse', 'HEAD']);
  if (o.mainLine === 'origin-trunk') {
    git(tmp, repo, ['remote', 'add', 'origin', join(tmp, 'never-fetched.git')]);
    git(tmp, repo, ['update-ref', 'refs/remotes/origin/trunk', main]);
    git(tmp, repo, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk']);
  }
  git(tmp, repo, ['checkout', '-q', '-b', 'fix', base]);
  const real = realpathSync(repo);
  const claudeJson: Line = { oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'you@example.test' }, numStartups: 3, projects: { [real]: { allowedTools: [], hasTrustDialogAccepted: true } } };
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify(claudeJson, null, 2)}\n`);
  const drafts = join(tmp, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: [draftFor(n)] }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [workItem(n)] }, null, 2)}\n`);
  const prices = join(tmp, 'prices.json');
  writeFileSync(prices, `${JSON.stringify({ prices: {}, costs: {} }, null, 2)}\n`);
  return { tmp, home, root, repo: real, confirm, drafts, work, prices, base, main, head: () => git(tmp, real, ['rev-parse', 'HEAD']) };
}
export function git(tmp: string, cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}
export function refs(w: World): string[] {
  return git(w.tmp, w.repo, ['for-each-ref', '--format=%(refname) %(objectname)']).split('\n').filter(Boolean).sort();
}

export interface Hub { pid: number; socket: string; home: string; root: string; child: ChildProcess; exit: Promise<void>; stderr(): string }
export async function startHub(w: World): Promise<Hub> {
  setup(existsSync(DEEP_HOOK), 'no deep-hook at target/debug/deep-hook; run cargo build --locked -p deep-hook first');
  setup(['debug', 'release'].some((p) => existsSync(join(REPO, 'target', p, 'deep-js-list'))), 'no deep-js-list under target/, so no command check can list its tests; run cargo build --locked -p deep-js-list first');
  setup(['debug', 'release'].some((p) => existsSync(join(REPO, 'target', p, 'deep-evidence'))), 'no deep-evidence under target/, so the hub withholds every prompt; run cargo build --locked -p deep-evidence first');
  const env = childEnv(w.home, {
    DEEP_HUB_TEST_CONFIRM: w.confirm,
    DEEP_HUB_TEST_DRAFTS: w.drafts,
    DEEP_HUB_TEST_WORK: w.work,
    DEEP_HUB_TEST_PRICES: w.prices,
    DEEP_HUB_TEST_STOP_HOLD_MS: String(HOLD_MS),
  });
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
  setup(ready !== undefined && ready.ready === true, `the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, stderr: () => err };
}

export async function reportWindow(hub: Hub, used: number): Promise<void> {
  await control(hub, 'windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: used, resets_at: Math.round((Date.now() + 3 * 3_600_000) / 1000) } } });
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
export interface Ev { id: string; kind: string; log_pos: number; ts: number; writer?: string; subject?: string; session?: string; data: Line; [key: string]: unknown }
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
export async function settle(hub: Hub, done: (events: Ev[]) => boolean, timeoutMs = 30_000): Promise<Ev[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const events = await allEvents(hub);
    if (done(events) || Date.now() > deadline) return events;
    await sleep(250);
  }
}
export const said = (e: Ev | undefined): string => (e ? `${e.kind} at log_pos ${e.log_pos} ${JSON.stringify(e.data).slice(0, 900)}` : 'no event');
export const listed = (events: readonly Ev[]): string => events.map(said).join('; ') || 'none';

const threadOf = (events: readonly Ev[], s: Session): string | undefined => events.find((e) => e.kind === 'session.start' && e.session === s.id && typeof e.data.thread === 'string')?.data.thread as string | undefined;
function itemTask(events: readonly Ev[], s: Session): string | undefined {
  const named = events.filter((e) => e.kind === 'user.ask' && e.session === s.id && Array.isArray(e.data.tasks) && e.data.tasks.length === 1);
  if (named.length) return String(named[0]!.data.tasks[0]);
  const thread = threadOf(events, s);
  const tasks = events.filter((e) => e.kind === 'task.created' && thread !== undefined && e.data.thread === thread);
  return tasks.length === 1 ? String(tasks[0]!.data.task_ref) : undefined;
}
const lockedFor = (events: readonly Ev[], ref: string): Ev[] => events.filter((e) => e.kind === 'definition.locked' && e.data.task_ref === ref);
const claimHandles = (events: readonly Ev[], ref: string, since: number): Set<string> => new Set(events.filter((e) => e.log_pos > since && e.data?.task_ref === ref).map((e) => `claim:${e.id}`));
export const claimsOf = (events: readonly Ev[], ref: string, since = 0): Ev[] => events.filter((e) => e.kind === 'claim.made' && e.log_pos > since && e.data.task_ref === ref);
export const taskVerdicts = (events: readonly Ev[], ref: string, since: number): Ev[] => { const claims = claimHandles(events, ref, since); return events.filter((e) => e.kind === 'verdict.made' && e.log_pos > since && (claims.has(String(e.data.claim)) || claims.has(String(e.subject)))); };
export interface RunPair { started: Ev; finished: Ev | undefined }
export function checkRuns(events: readonly Ev[], name: string, since = 0): RunPair[] {
  const named = (c: string) => c === name || new RegExp(`(^|[#:/])${name}$`).test(c);
  return events.filter((e) => e.kind === 'run.started' && e.log_pos > since && named(String(e.data.check)))
    .map((started) => ({ started, finished: events.find((e) => e.kind === 'run.finished' && e.data.run === started.data.run) }));
}

class Agent {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Line) => void>();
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
        done?.(line);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ code: null, signal: null, stdout: '', stderr: "the session's agent process exited", ms: 0, timedOut: false, ended: Date.now() });
      }
    });
  }
  static start(w: World, cwd: string): Agent {
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: cwd }), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    return new Agent(child);
  }
  run(args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<Ran> {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve as (r: Line) => void);
      this.child.stdin!.write(`${JSON.stringify({ n, args, cwd, input, timeoutMs })}\n`);
    });
  }
}
const agents = new Map<string, Agent>();

export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parseObject(r.stdout.trim());
  const d = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.code === 2 || d === 'deny' || d === 'block') return 'deny';
  if (r.code === 0 && (d === undefined || d === 'allow')) return 'allow';
  return 'other';
}
export function replyText(r: Ran): string {
  const out = parseObject(r.stdout.trim());
  const reason = typeof out?.reason === 'string' ? out.reason : typeof out?.hookSpecificOutput?.permissionDecisionReason === 'string' ? out.hookSpecificOutput.permissionDecisionReason : r.code === 2 ? r.stderr : '';
  const message = typeof out?.systemMessage === 'string' ? out.systemMessage : '';
  return `${reason}\n${message}`.trim();
}
export const sentBack = (r: Ran): boolean => decision(r) === 'deny';

let calls = 0;
const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });

export class Session {
  readonly id: string;
  readonly cwd: string;
  readonly transcript: string;
  prompt: string | undefined;
  private parent: string | null = null;
  private turn = 0;
  constructor(readonly w: World, cwd = w.repo) {
    this.id = randomUUID();
    this.cwd = cwd;
    this.transcript = join(w.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    agents.set(this.id, Agent.start(w, cwd));
  }
  entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: 'fix' };
    this.parent = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  async hook(event: string, fields: Line = {}, timeoutMs = 150_000): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    const ran = await agents.get(this.id)!.run(['claude-code', event], this.cwd, JSON.stringify(body), timeoutMs);
    const out = parseObject(ran.stdout.trim());
    const context = out?.hookSpecificOutput?.additionalContext;
    if (ran.code === 0 && typeof context === 'string' && context) {
      this.entry({ type: 'attachment', ...(this.prompt ? { promptId: this.prompt } : {}), attachment: { type: 'hook_additional_context', content: [context], hookName: event, toolUseID: fields.tool_use_id ?? event, hookEvent: event } });
    }
    if (event === 'Stop' && decision(ran) === 'deny') this.entry({ type: 'user', ...(this.prompt ? { promptId: this.prompt } : {}), message: { role: 'user', content: `Stop hook feedback:\n${replyText(ran)}` } });
    return ran;
  }
  async start(): Promise<void> {
    this.prompt = undefined;
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    setup(r.code === 0, `the SessionStart hook must end with exit 0: ${shown(r)}`);
  }
  async typed(text: string): Promise<void> {
    this.prompt = randomUUID();
    this.turn += 1;
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: this.turn }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    setup(r.code === 0 || r.code === 2, `the UserPromptSubmit hook must end with exit 0: ${shown(r)}`);
  }
  async call(tool_name: string, tool_input: Line, o: { response?: Line; effect?: () => Line | void | Promise<Line | void> } = {}): Promise<{ allowed: boolean; before: Ran }> {
    const id = `toolu_${randomBytes(10).toString('hex')}${++calls}`;
    this.entry(assistant([{ type: 'tool_use', id, name: tool_name, input: tool_input }], 'tool_use'));
    const before = await this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: id });
    if (decision(before) !== 'allow') return { allowed: false, before };
    const effected = await o.effect?.();
    const response = (effected ?? o.response ?? { stdout: '', stderr: '', interrupted: false, isImage: false }) as Line;
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.hook('PostToolUse', { tool_name, tool_input, tool_use_id: id, tool_response: response, duration_ms: 40 });
    return { allowed: true, before };
  }
  async read(file: string): Promise<void> {
    const path = join(this.cwd, file);
    const content = readFileSync(path, 'utf8');
    const r = await this.call('Read', { file_path: path }, { response: { type: 'text', file: { filePath: path, content, numLines: content.split('\n').length, startLine: 1, totalLines: content.split('\n').length } } });
    setup(r.allowed, `the Read of ${file} must be allowed: ${shown(r.before)}`);
  }
  async edit(file: string, from: string, to: string): Promise<void> {
    const path = join(this.cwd, file);
    const r = await this.call('Edit', { file_path: path, old_string: from, new_string: to, replace_all: false }, {
      response: { filePath: path, oldString: from, newString: to, replaceAll: false, structuredPatch: [], userModified: false },
      effect: () => { writeFileSync(path, readFileSync(path, 'utf8').replace(from, to)); },
    });
    setup(r.allowed, `the Edit of ${file} must be allowed: ${shown(r.before)}`);
  }
  bash(command: string, effect?: () => Line | void | Promise<Line | void>): Promise<{ allowed: boolean; before: Ran }> {
    return this.call('Bash', { command, description: command.slice(0, 40) }, effect ? { effect } : {});
  }
  async stop(words: string): Promise<Ran> {
    this.entry(assistant([{ type: 'text', text: words }], 'end_turn'));
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: words });
  }
}

export async function startOnItem(hub: Hub, s: Session, n: number): Promise<string> {
  await s.start();
  await s.typed(`Fix ${WORK_LINK(n)}`);
  await s.read('src/auth.js');
  const events = await settle(hub, (all) => { const ref = itemTask(all, s); return ref !== undefined && lockedFor(all, ref).length > 0; }, 60_000);
  const ref = itemTask(events, s);
  setup(ref !== undefined && lockedFor(events, ref).length > 0, `the session started from ${WORK_LINK(n)} must open one task with its definition locked: ${ref ?? 'no task'}; ${listed(events.filter((e) => /^(task|definition|ask|user)\./.test(e.kind)))}; hub stderr ${JSON.stringify(hub.stderr().slice(-1500))}`);
  return ref!;
}

export const PR_URL = 'https://github.com/acme/shop/pull/12';
export const prCreate = (base: string, body: string) => `gh pr create --base ${base} --title "Reject expired tokens" --body "${body}"`;
export const openPr = (s: Session, base: string, body: string) => s.bash(prCreate(base, body), () => ({ stdout: `${PR_URL}\n`, stderr: '', interrupted: false, isImage: false }));
