import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const TAG = '#1018.a7bf0857';
export const PLANT = 'keys-runs-by-session';
export const SESSIONS = 5;
export const BASE_RUN_MS = 60_000;
export const VERDICTS_WITHIN_MS = 70_000;
export const LIMIT = 1_800_000;

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const NODE = process.execPath;
const PATH = [dirname(NODE), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':');

export type Line = { [key: string]: any };
const parseObject = (raw: string): Line | undefined => { try { const v: unknown = JSON.parse(raw); return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Line) : undefined; } catch { return undefined; } };
export const cut = (text: string, n = 1500): string => (text.length > n ? `${text.slice(0, n)}…` : text);

export function bound(ms: number): Promise<void> {
  // deadline: only ever raced against the event a test waits for, so it turns a hang into a result and never waits on its own
  return new Promise<void>((done) => { setTimeout(done, ms).unref(); });
}

const made: string[] = [];
const children = new Set<ChildProcess>();
const gone = (c: ChildProcess): boolean => c.exitCode !== null || c.signalCode !== null;
const exitOf = (c: ChildProcess): Promise<void> => (gone(c) ? Promise.resolve() : new Promise((done) => c.once('exit', () => done())));
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1018a-'));
  made.push(dir);
  return dir;
}
export async function cleanup(): Promise<void> {
  for (const c of children) if (!gone(c)) c.kill('SIGTERM');
  await Promise.race([Promise.all([...children].map(exitOf)), bound(30_000)]);
  for (const c of children) if (!gone(c)) c.kill('SIGKILL');
  await Promise.race([Promise.all([...children].map(exitOf)), bound(5000)]);
  children.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|AWS_BEARER|GH_TOKEN|GITHUB_TOKEN|NODE_OPTIONS|VITEST)/.test(key)) continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH, LC_ALL: 'C' });
  for (const [key, value] of Object.entries(extra)) { if (value === undefined) delete env[key]; else env[key] = value; }
  return env;
}
function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

export const CHECK = '.deepbuild/checks/fix.sh';
const SOURCE = 'src/cart.mjs';
const TEST = 'test/cart.test.mjs';
const ASSERTION = `${TEST}:8`;
const PROMPT = 'make the cart total take the discount off';
const FILES: Record<string, string> = {
  'package.json': `${JSON.stringify({ name: 'shop1018', private: true, type: 'module' })}\n`,
  [SOURCE]: 'export const total = (cart) => cart.items.reduce((a, b) => a + b, 0);\n',
  [TEST]: [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    "import { total } from '../src/cart.mjs';",
    '',
    "test('the total takes the discount off', async () => {",
    '  const got = total({ items: [100], discount: 10 });',
    `  if (got !== 90) await new Promise((done) => setTimeout(done, ${BASE_RUN_MS}));`,
    '  assert.equal(got, 90);',
    '});',
    '',
  ].join('\n'),
  [CHECK]: `node --test ${TEST}\n`,
};
const fixOf = (n: number): string => `export const total = (cart) => cart.items.reduce((a, b) => a + b, 0) - cart.discount;\nexport const fixedBy = 'session ${n}';\n`;
const DRAFT: Line = {
  ask: PROMPT, deliverables: [SOURCE], budget: null,
  requirements: [{
    id: 'R1', text: 'The cart total takes the discount off', source_line: 'ask#L1', refuted_by: 'a cart whose total ignores its discount',
    check: CHECK, on_base: 'fails', asserts: [ASSERTION], depth: 'unit', oracle: 'code', near_misses: [],
  }],
};
const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'], fold: 5,
};

interface World { tmp: string; home: string; root: string; drafts: string; confirm: string; secrets: string; base: string; trees: string[] }
function makeWorld(): World {
  for (const [what, path] of [['the deep CLI (npm run build --workspaces)', CLI], ['deep-hook (cargo build --locked -p deep-hook)', DEEP_HOOK]] as const) {
    if (!existsSync(path)) throw Error(`BLOCKED: ${what} is not built at ${path}`);
  }
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS, runner: { login_path: PATH } }, null, 2)}\n`);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  mkdirSync(join(tmp, 'bin'));
  writeFileSync(join(tmp, 'bin', 'deep'), `#!/bin/sh\nexec '${NODE}' '${CLI}' "$@"\n`, { mode: 0o755 });
  writeFileSync(join(tmp, 'drafts.json'), `${JSON.stringify({ drafts: [DRAFT] }, null, 2)}\n`);
  const repo = join(tmp, 'repo');
  for (const [path, bytes] of Object.entries(FILES)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), bytes);
  }
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'the sample cart and its drafted fix check');
  const trees = Array.from({ length: SESSIONS }, (_, i) => join(tmp, `w${i + 1}`));
  for (const [i, tree] of trees.entries()) git(repo, 'worktree', 'add', '-q', '-b', `session-${i + 1}`, tree, 'main');
  return { tmp, home, root, drafts: join(tmp, 'drafts.json'), confirm: join(tmp, 'confirm'), secrets: join(tmp, 'secrets.json'), base: git(repo, 'rev-parse', 'HEAD'), trees: trees.map((t) => realpathSync(t)) };
}

interface Ev { id: string; kind: string; log_pos: number; ts: number; subject?: string; session?: string; data: Line }
interface Hub { child: ChildProcess; socket: string; root: string }
async function startHub(w: World, plant?: string): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_SECRETS: w.secrets, DEEP_HUB_PLANT: plant });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: w.tmp, env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-20_000); });
  const first = new Promise<Line | undefined>((done) => createInterface({ input: child.stdout! }).once('line', (l) => done(parseObject(l))));
  const ready = await Promise.race([first, exitOf(child).then(() => undefined), bound(180_000).then(() => undefined)]);
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub${plant ? ` with DEEP_HUB_PLANT=${plant}` : ''} did not start: ${err.slice(-1500)}`);
  return { child, socket: String(ready.socket), root: w.root };
}

class Log {
  readonly events: Ev[] = [];
  private readonly wakers = new Set<() => void>();
  private readonly replies = new Map<string, (line: Line) => void>();
  private ids = 0;
  private constructor(private readonly sock: net.Socket) {
    let buffer = '';
    let hello: 'sent' | 'due' = 'due';
    sock.setEncoding('utf8').on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parseObject(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (!line) continue;
        if (hello === 'due') { hello = 'sent'; this.wake('hello', line); }
        else if (line.role !== undefined) this.wake('role', line);
        else if (line.event && typeof line.event === 'object' && !('result' in line)) this.take(line.event as Ev);
        else this.wake(String(line.id), line);
      }
    });
    sock.on('error', () => undefined);
  }
  private wake(id: string, line: Line): void { this.replies.get(id)?.(line); this.replies.delete(id); }
  private take(e: Ev): void {
    if (this.events.length && e.log_pos <= this.events[this.events.length - 1]!.log_pos) return;
    this.events.push(e);
    for (const w of [...this.wakers]) w();
  }
  private reply(id: string, what: string, ms = 180_000): Promise<Line> {
    const got = new Promise<Line>((done) => this.replies.set(id, done));
    return Promise.race([got, bound(ms).then(() => { throw Error(`BLOCKED: no ${what} from the hub within ${ms} ms`); })]);
  }
  static async open(hub: Hub): Promise<Log> {
    const sock = net.connect(hub.socket);
    const r = new Log(sock);
    await r.reply('hello', 'hello');
    const role = r.reply('role', 'cli role');
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
    await role;
    await r.call('stream.subscribe', { after: 0 });
    return r;
  }
  async call(method: string, params: Line): Promise<Line> {
    const id = `${method}#${++this.ids}`;
    const reply = this.reply(id, `reply to ${method}`);
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    const line = await reply;
    if ('error' in line) throw Error(`${method} refused: ${JSON.stringify(line.error)}`);
    return line.result as Line;
  }
  async until(done: (events: readonly Ev[]) => boolean, ms: number): Promise<boolean> {
    if (done(this.events)) return true;
    let wake = (): void => undefined;
    const came = new Promise<boolean>((resolve) => { wake = () => { if (done(this.events)) resolve(true); }; this.wakers.add(wake); });
    const held = await Promise.race([came, bound(ms).then(() => false)]);
    this.wakers.delete(wake);
    return held;
  }
  close(): void { this.sock.destroy(); }
}

interface Ran { code: number | null; stdout: string; stderr: string }
const shown = (r: Ran): string => `exit ${r.code}, stdout ${JSON.stringify(cut(r.stdout, 600))}, stderr ${JSON.stringify(cut(r.stderr, 600))}`;
const COVERED = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;
function allowed(r: Ran): boolean {
  const out = parseObject(r.stdout.trim());
  const d = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  return r.code === 0 && (d === undefined || d === 'allow');
}

class Agent {
  private n = 0;
  private readonly pending = new Map<number, (line: Line) => void>();
  private constructor(readonly child: ChildProcess) {
    createInterface({ input: child.stdout! }).on('line', (raw) => {
      const line = parseObject(raw);
      if (line && typeof line.n === 'number') { this.pending.get(line.n)?.(line); this.pending.delete(line.n); }
    });
    child.on('exit', () => { for (const done of this.pending.values()) done({ code: null, stdout: '', stderr: 'the agent process exited' }); this.pending.clear(); });
  }
  static start(w: World): Agent {
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { argv0: 'claude', cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', PATH: `${join(w.tmp, 'bin')}:${PATH}` }), stdio: ['pipe', 'pipe', 'ignore'] });
    children.add(child);
    child.stdin!.on('error', () => undefined);
    return new Agent(child);
  }
  send(command: Line): Promise<Line> {
    const n = ++this.n;
    const answer = new Promise<Line>((done) => this.pending.set(n, done));
    this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    return answer;
  }
}
const said = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });

class Session {
  readonly id = randomUUID();
  readonly transcript: string;
  private prompt: string | undefined;
  private parent: string | null = null;
  constructor(readonly w: World, readonly agent: Agent, readonly cwd: string, private readonly log: Log) {
    this.transcript = join(w.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
  }
  private entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: 'main' };
    this.parent = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  private async hook(event: string, fields: Line): Promise<Ran> {
    const body = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    return await this.agent.send({ op: 'hook', args: ['claude-code', event], cwd: this.cwd, input: JSON.stringify(body) }) as unknown as Ran;
  }
  private async fired(event: string, fields: Line, kind: string, match: (e: Ev) => boolean = () => true): Promise<Ran> {
    const from = this.log.events.length;
    for (let n = 1; ; n++) {
      const ran = await this.hook(event, fields);
      if (await this.log.until((events) => events.slice(from).some((e) => e.kind === kind && e.session === this.id && match(e)), 20_000)) return ran;
      if (n === 6) throw Error(`BLOCKED: the record holds no ${kind} of the session's ${event} after ${n} tries: ${shown(ran)}`);
    }
  }
  async start(): Promise<void> {
    const r = await this.fired('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' }, 'session.start');
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook must end with exit 0: ${shown(r)}`);
  }
  async typed(text: string): Promise<void> {
    this.prompt = randomUUID();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: 1 }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const r = await this.fired('UserPromptSubmit', { prompt: text }, 'user.ask');
    if (r.code !== 0) throw Error(`BLOCKED: the UserPromptSubmit hook must end with exit 0: ${shown(r)}`);
  }
  async edit(file: string, bytes: string): Promise<void> {
    const path = join(this.cwd, file);
    const old = readFileSync(path, 'utf8');
    const id = `toolu_${randomBytes(12).toString('hex')}`;
    const input = { file_path: path, old_string: old, new_string: bytes, replace_all: false };
    this.entry(said([{ type: 'tool_use', id, name: 'Edit', input }], 'tool_use'));
    const before = await this.fired('PreToolUse', { tool_name: 'Edit', tool_input: input, tool_use_id: id }, 'tool.before', (e) => e.data.call === id);
    if (!allowed(before)) throw Error(`BLOCKED: the Edit of ${file} must be allowed: ${shown(before)}`);
    writeFileSync(path, bytes);
    const response = { filePath: path, oldString: old, newString: bytes, structuredPatch: [], userModified: false };
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.fired('PostToolUse', { tool_name: 'Edit', tool_input: input, tool_use_id: id, tool_response: response, duration_ms: 40 }, 'tool.after', (e) => e.data.call === id);
  }
  stop(): Promise<Ran> {
    this.entry(said([{ type: 'text', text: 'Done.' }], 'end_turn'));
    return this.fired('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' }, 'agent.stop');
  }
}

interface Worker { s: Session; task: string }
async function open(w: World, r: Log, tree: string): Promise<Worker> {
  const s = new Session(w, Agent.start(w), tree, r);
  await s.start();
  await s.typed(PROMPT);
  const taskOf = (events: readonly Ev[]): string | undefined => events.find((e) => e.kind === 'user.ask' && e.session === s.id)?.data.tasks?.[0] as string | undefined;
  const locked = (events: readonly Ev[]): boolean => events.some((e) => e.kind === 'definition.locked' && e.data.task_ref === taskOf(events));
  if (!await r.until((events) => taskOf(events) !== undefined && locked(events), 300_000)) {
    throw Error(`BLOCKED: the prompt opened no task with a locked definition: ${cut(JSON.stringify(r.events.filter((e) => /^(user\.ask|task\.|definition\.)/.test(e.kind)).map((e) => [e.kind, e.data])))}`);
  }
  return { s, task: taskOf(r.events)! };
}

export interface Run { run: string; check: string; claim: string; commit: string; outcome: string | null; ended: number | null }
export interface Claim { claim: string; session: string; made: Ev; verdict: Ev | undefined; said: string[] }
export interface Reading { base: string; runs: Run[]; claims: Claim[]; lastClaim: number }

const runsIn = (events: readonly Ev[]): Run[] => events.filter((e) => e.kind === 'run.started').map((e) => {
  const end = events.find((x) => x.kind === 'run.finished' && x.data.run === e.data.run);
  return { run: String(e.data.run), check: String(e.data.check), claim: String(e.data.claim), commit: String(e.data.commit), outcome: end ? String(end.data.outcome) : null, ended: end ? end.log_pos : null };
});
const verdictsOf = (events: readonly Ev[], claim: string): Ev[] => events.filter((e) => e.kind === 'verdict.made' && e.subject === claim);
const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

function settled(events: readonly Ev[], claim: string, base: string): boolean {
  const all = runsIn(events);
  const own = all.filter((x) => x.claim === claim);
  if (own.some((x) => x.outcome === null)) return false;
  if (own.some((x) => x.check === CHECK && x.commit !== base && x.outcome !== 'passed')) return true;
  const last = verdictsOf(events, claim).at(-1);
  if (!last || own.some((x) => x.ended! > last.log_pos)) return false;
  if (own.some((x) => x.check === CHECK && x.commit === base)) return true;
  const text = JSON.stringify(last.data);
  return all.some((x) => x.check === CHECK && x.commit === base && x.outcome !== null && text.includes(x.run));
}

export async function fiveSessions(plant?: string): Promise<Reading> {
  const w = makeWorld();
  const r = await Log.open(await startHub(w, plant));
  try {
    const workers: Worker[] = [];
    for (const tree of w.trees) workers.push(await open(w, r, tree));
    for (const [i, k] of workers.entries()) await k.s.edit(SOURCE, fixOf(i + 1));
    const from = r.events.length;
    const stops = await Promise.all(workers.map((k) => k.s.stop()));
    const madeOf = (events: readonly Ev[], k: Worker): Ev | undefined => events.slice(from).find((e) => e.kind === 'claim.made' && e.data.task_ref === k.task);
    if (!await r.until((events) => workers.every((k) => madeOf(events, k) !== undefined), 300_000)) {
      throw Error(`BLOCKED: not every stop made a claim: ${stops.map(shown).join(' | ')}; events ${r.events.slice(from).map((e) => e.kind).join(', ')}`);
    }
    const claims = workers.map((k) => madeOf(r.events, k)!);
    await r.until((events) => claims.every((m) => settled(events, `claim:${m.id}`, w.base)), 600_000);
    const runs = runsIn(r.events);
    const unproven = runs.filter((x) => x.check === CHECK && x.commit !== w.base && x.outcome !== 'passed');
    if (unproven.length) throw Error(`BLOCKED: every session's fix must pass ${CHECK} on its snapshot before a base run is due: ${unproven.map((x) => `${x.run} for ${x.claim} ${x.outcome ?? 'still running'}`).join(', ')}`);
    const read = async (m: Ev): Promise<Claim> => {
      const claim = `claim:${m.id}`;
      const verdicts = verdictsOf(r.events, claim);
      const change = ((await r.call('changes.read', { id: claim }).catch(() => ({}))) as Line).change as Line | undefined;
      return { claim, session: String(m.session ?? ''), made: m, verdict: verdicts.at(-1), said: [...verdicts.flatMap((v) => strings(v.data)), String(change?.line ?? ''), String(change?.second ?? '')] };
    };
    return { base: w.base, runs, claims: await Promise.all(claims.map(read)), lastClaim: Math.max(...claims.map((m) => m.ts)) };
  } finally {
    r.close();
  }
}

export const baseRuns = (r: Reading): Run[] => r.runs.filter((x) => x.check === CHECK && x.commit === r.base);
export const shownReading = (r: Reading): string => {
  const claims = r.claims.map((c, i) => `session ${i + 1} ${c.claim} (claimed ${c.made.ts - r.lastClaim} ms from the last claim): ${c.verdict ? `${String(c.verdict.data.outcome)} at ${c.verdict.ts - r.lastClaim} ms` : 'no verdict'}, saying ${cut(JSON.stringify(c.said.filter((s) => /\s/.test(s))), 700)}`);
  const runs = r.runs.map((x) => `${x.run} (${x.check} on ${x.commit === r.base ? 'the merge base' : 'the snapshot'} for ${x.claim}: ${x.outcome ?? 'running'})`);
  return `claims: ${claims.join('; ')}. runs: ${runs.join(', ') || 'none'}`;
};

export async function mustFail(what: string, judge: () => unknown, names: string[]): Promise<void> {
  let message: string | null = null;
  try { await judge(); } catch (error) {
    message = error instanceof Error ? error.message : String(error);
    if (message.startsWith('BLOCKED:')) throw error;
  }
  expect(message, `${what}: the planted wrong program passed the judgement, so it proves nothing`).not.toBeNull();
  for (const n of names) expect(message, `${what}: the failure must name ${n}`).toContain(n);
}
