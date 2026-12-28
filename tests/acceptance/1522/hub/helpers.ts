import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, watch, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACCOUNT, CLI, COVERED, DEEP_HOOK, DEFAULT_RULES, NODE, REPO, SETTINGS, allEvents, childEnv, cleanup as cleanup322, git, own, parseObject, req, run, settle, sleep, stopHub,
  type Ev, type Hub, type Line, type Ran, type World,
} from '../../322/helpers.ts';

export { allEvents, settle, sleep, stopHub, type Ev, type Hub, type Line, type Ran, type World };

const STAND_INS = fileURLToPath(new URL('./stand-ins/', import.meta.url));
const AGENT = fileURLToPath(new URL('../../965/fixtures/agent.mjs', import.meta.url));

// deadline: one test's hubs, sessions and check runs, each a tsc or a lint run of a tiny fixture, on a machine at load 100 to 200
export const TEST_MS = 2_400_000;
// deadline: a task's definition locking after its prompt, on a loaded machine
const LOCK_MS = 600_000;
// deadline: a stop's claim reaching a verdict that is not pending: its checks' runs, a second run where the fix makes one, and the verdict's append
export const VERDICT_MS = 900_000;
// deadline: how long after a verdict a run or an ask a wrong program adds would take to land in the record
export const LANDING_MS = 20_000;
// deadline: one hook run through deep-hook, a Stop held for its fast lane among them
const HOOK_MS = 600_000;
// deadline: one call on the session's deep mcp
const MCP_MS = 300_000;
// deadline: your answer through deep inbox answer
const ANSWER_MS = 300_000;
// deadline: removing the temp folders after a file, a cloned typescript folder among them
export const CLEANUP_MS = 300_000;

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1522h-'));
  made.push(dir);
  return dir;
}
export async function cleanup(): Promise<void> {
  await cleanup322();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export const lineOf = (text: string, needle: string): number => {
  const at = text.split('\n').findIndex((l) => l.includes(needle));
  if (at < 0) throw Error(`BLOCKED: the fixture has no line holding ${needle}`);
  return at + 1;
};
export const numbered = (n: number): RegExp => new RegExp(`(?<![0-9A-Za-z])${n}(?![0-9A-Za-z])`);

export const TSC = 'node_modules/.bin/tsc -p tsconfig.json';
export const ESLINT = 'node_modules/.bin/eslint src';
export const RUFF = '.venv/bin/ruff check app';
export const PROMPT = 'make the change the ledger asks for';
export const CLIPPY = 'node_modules/.bin/cargo clippy --offline -- -D warnings';
export interface Check { name: string; run: string }
export const TYPECHECK: Check = { name: 'typecheck', run: TSC };
export const LINT: Check = { name: 'lint', run: ESLINT };
export const PYLINT: Check = { name: 'lint', run: RUFF };
export const CLIPPY_CHECK: Check = { name: 'clippy', run: CLIPPY };

const DRAFTED = '.deepbuild/checks/ledger.sh';
const DRAFTED_BYTES = '#!/bin/sh\nnode tests/ledger-sums.mjs\n';
const UNIT_TEST = "import assert from 'node:assert/strict';\n\nassert.equal([].reduce((sum, cents) => sum + cents, 0), 0);\n";
function specOf(checks: Check[]): string {
  return [
    'claims:',
    '  done:',
    `    checks: [${checks.map((c) => c.name).join(', ')}]`,
    'checks:',
    ...checks.map((c) => `  ${c.name}: { type: command, run: ${JSON.stringify(c.run)}, deadline: 15m }`),
    '',
  ].join('\n');
}
function clone(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true });
  try {
    execFileSync('/bin/cp', ['-cRH', from, to], { stdio: 'pipe' });
  } catch {
    rmSync(to, { recursive: true, force: true });
    execFileSync('/bin/cp', ['-RH', from, to], { stdio: 'pipe' });
  }
}
function standIn(name: string, at: string): void {
  mkdirSync(dirname(at), { recursive: true });
  copyFileSync(join(STAND_INS, `${name}.cjs`), at);
  chmodSync(at, 0o755);
}

export interface WorldOptions { files: Record<string, string>; checks: Check[]; tools?: ('tsc' | 'eslint' | 'ruff' | 'cargo')[]; deliverables: string[] }
export function makeWorld(o: WorldOptions): World {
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
  const files: Record<string, string> = { '.gitignore': 'node_modules/\n.venv/\ntarget/\n', '.deepbuild/done.yaml': specOf(o.checks), 'tests/ledger-sums.mjs': UNIT_TEST, [DRAFTED]: DRAFTED_BYTES, ...o.files };
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), bytes);
  }
  chmodSync(join(repo, DRAFTED), 0o755);
  for (const tool of o.tools ?? []) {
    if (tool === 'tsc') {
      const from = join(REPO, 'node_modules', 'typescript');
      if (!existsSync(join(from, 'bin', 'tsc'))) throw Error("BLOCKED: the repo's node_modules has no typescript (run npm ci once)");
      clone(from, join(repo, 'node_modules', 'typescript'));
      mkdirSync(join(repo, 'node_modules', '.bin'), { recursive: true });
      symlinkSync('../typescript/bin/tsc', join(repo, 'node_modules', '.bin', 'tsc'));
    } else if (tool === 'eslint') standIn('eslint', join(repo, 'node_modules', '.bin', 'eslint'));
    else if (tool === 'cargo') standIn('cargo', join(repo, 'node_modules', '.bin', 'cargo'));
    else standIn('ruff', join(repo, '.venv', 'bin', 'ruff'));
  }
  git(tmp, repo, ['init', '-q', '-b', 'main']);
  git(tmp, repo, ['add', '-A']);
  git(tmp, repo, ['commit', '-q', '-m', 'base']);
  const base = git(tmp, repo, ['rev-parse', 'HEAD']);
  const real = realpathSync(repo);
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'you@example.test' }, numStartups: 3, projects: { [real]: { allowedTools: [], hasTrustDialogAccepted: true } } }, null, 2)}\n`);
  const drafts = join(tmp, 'drafts.json');
  const requirements = [req('R1', 'the ledger change is made and the repo\'s checks still pass', { check: DRAFTED, on_base: 'passes' })];
  writeFileSync(drafts, `${JSON.stringify({ drafts: [{ ask: PROMPT, requirements, deliverables: o.deliverables, budget: null }] }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] }, null, 2)}\n`);
  const github = join(tmp, 'github.json');
  writeFileSync(github, `${JSON.stringify({ answers: [] }, null, 2)}\n`);
  return { tmp, home, root, repo: real, confirm, drafts, work, github, base };
}

export async function startHub(w: World): Promise<Hub> {
  for (const [what, path] of [['the deep CLI (npm run build --workspaces)', CLI], ['deep-hook (cargo build --locked -p deep-hook)', DEEP_HOOK]] as const) {
    if (!existsSync(path)) throw Error(`BLOCKED: ${what} is not built at ${path}`);
  }
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, DEEP_HUB_TEST_GITHUB: w.github });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = `${err}${d}`.slice(-8000)));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await new Promise<Line | undefined>((resolve) => {
    // deadline: the hub's ready line on its stdout, on a loaded machine
    const timer = setTimeout(() => resolve(undefined), LOCK_MS);
    const settled = (line: Line | undefined): void => { clearTimeout(timer); resolve(line); };
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; if (out.includes('\n')) settled(parseObject(out.split('\n')[0]!)); });
    void exit.then(() => settled(undefined));
  });
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), plant: undefined, stderr: () => err };
}

class Agent {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Line) => void>();
  private readonly waitsForPid = new Set<number>();
  constructor(w: World) {
    const child: ChildProcess = spawn(NODE, [AGENT, DEEP_HOOK, CLI], { cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: w.repo }), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    this.write = (line) => { child.stdin!.write(line); };
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line) && !this.waitsForPid.has(line.n)) { own(Number(line.pid)); continue; }
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        this.waitsForPid.delete(line.n);
        done?.(line);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) { this.pending.delete(n); done({ n, code: null, failed: 'the session\'s agent process exited', stdout: '', stderr: '' }); }
    });
  }
  private readonly write: (line: string) => void;
  send(command: Line, o: { pid?: boolean } = {}): Promise<Line> {
    const n = ++this.n;
    if (o.pid) this.waitsForPid.add(n);
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
}

let calls = 0;
let rpc = 0;
const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(6).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
const allowed = (r: Ran): boolean => {
  const out = parseObject(r.stdout.trim());
  const d = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  return r.code === 0 && (d === undefined || d === 'allow');
};
const shownRan = (r: Ran): string => `exit ${r.code}${r.timedOut ? ' (timed out)' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

export interface ToolReply { isError: boolean; value: Line | undefined; text: string }
export class Session {
  readonly id = randomUUID();
  readonly cwd: string;
  readonly transcript: string;
  private readonly agent: Agent;
  private promptId: string | undefined;
  private parent: string | null = null;
  private turn = 0;
  private mcpReady = false;
  constructor(readonly w: World) {
    this.cwd = w.repo;
    this.transcript = join(w.home, '.claude/projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.agent = new Agent(w);
  }
  get handle(): string { return `session:${this.id.replace(/[^0-9A-Za-z]/g, '')}`; }
  private entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: 'main' };
    this.parent = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  private async hook(event: string, fields: Line = {}): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.promptId && event !== 'SessionStart' ? { prompt_id: this.promptId } : {}), ...fields };
    return (await this.agent.send({ op: 'hook', args: ['claude-code', event], cwd: this.cwd, input: JSON.stringify(body), timeoutMs: HOOK_MS })) as unknown as Ran;
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook must end with exit 0: ${shownRan(r)}`);
  }
  async typed(text: string): Promise<void> {
    this.promptId = randomUUID();
    this.turn += 1;
    this.entry({ promptId: this.promptId, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: this.turn }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0 && r.code !== 2) throw Error(`BLOCKED: the UserPromptSubmit hook must end with exit 0: ${shownRan(r)}`);
  }
  private async call(tool_name: string, tool_input: Line, o: { response?: Line; effect?: () => void | Promise<void> } = {}): Promise<void> {
    const id = `toolu_${randomBytes(10).toString('hex')}${++calls}`;
    this.entry(assistant([{ type: 'tool_use', id, name: tool_name, input: tool_input }], 'tool_use'));
    const before = await this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: id });
    if (!allowed(before)) throw Error(`BLOCKED: the ${tool_name} call must be allowed: ${shownRan(before)}`);
    await o.effect?.();
    const response = o.response ?? { stdout: '', stderr: '', interrupted: false, isImage: false };
    this.entry({ promptId: this.promptId, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.hook('PostToolUse', { tool_name, tool_input, tool_use_id: id, tool_response: response, duration_ms: 40 });
  }
  async read(file: string): Promise<void> {
    const path = join(this.cwd, file);
    const content = readFileSync(path, 'utf8');
    await this.call('Read', { file_path: path }, { response: { type: 'text', file: { filePath: path, content, numLines: content.split('\n').length, startLine: 1, totalLines: content.split('\n').length } } });
  }
  async write(file: string, content: string): Promise<void> {
    const path = join(this.cwd, file);
    const update = existsSync(path);
    if (update) await this.read(file);
    await this.call('Write', { file_path: path, content }, {
      response: { type: update ? 'update' : 'create', filePath: path, content, structuredPatch: [] },
      effect: () => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, content); },
    });
  }
  private async mcp(method: string, params: Line, notify = false): Promise<Line> {
    const line = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: `${method}#${++rpc}`, method, params };
    const r = await this.agent.send({ op: 'mcp', line, timeoutMs: MCP_MS }, { pid: true });
    if (r.failed) throw Error(`BLOCKED: deep mcp: ${String(r.failed)}`);
    own(Number(r.pid));
    return (r.reply ?? {}) as Line;
  }
  async tool(name: string, args: Line): Promise<ToolReply> {
    if (!this.mcpReady) {
      const init = await this.mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1522-hub', version: '0' } });
      if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(init)}`);
      await this.mcp('notifications/initialized', {}, true);
      this.mcpReady = true;
    }
    let reply: Line = {};
    await this.call(`mcp__deep__${name}`, args, {
      effect: async () => { reply = await this.mcp('tools/call', { name, arguments: args }); },
      response: { content: [{ type: 'text', text: '{}' }] },
    });
    const text = String(reply.result?.content?.[0]?.text ?? JSON.stringify(reply.error ?? reply));
    const value = (reply.result?.structuredContent as Line | undefined) ?? parseObject(text);
    return { isError: reply.error !== undefined || reply.result?.isError === true, value, text };
  }
  async claim(task_ref: string): Promise<string> {
    const r = await this.tool('deep_claim', { task_ref, attempt: 1, commit: this.w.base, scope: 'session', predictions: null });
    if (r.isError || typeof r.value?.claim !== 'string') throw Error(`BLOCKED: the session's deep_claim was refused: ${r.text.slice(0, 1500)}`);
    return String(r.value.claim);
  }
  async deep(args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
    const dir = mkdtempSync(join(this.w.tmp, 'own-'));
    const text = (name: string): string => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8') : '');
    const ended = (): boolean => text('code').endsWith('\n');
    const watcher = watch(dir);
    watcher.on('error', () => undefined);
    const written = new Promise<void>((resolve) => {
      watcher.on('change', () => { if (ended()) resolve(); });
      // deadline: the agent's own command ending and writing its exit code, on a loaded machine
      const timer = setTimeout(resolve, ANSWER_MS);
      watcher.on('close', () => clearTimeout(timer));
    });
    const quoted = [NODE, CLI, ...args].map((word) => `'${word.replace(/'/g, `'\\''`)}'`).join(' ');
    const r = await this.agent.send({ op: 'background', command: `${quoted} > ${dir}/out 2> ${dir}/err; echo $? > ${dir}/code`, cwd: this.w.tmp }, { pid: true });
    own(Number(r.pid));
    if (!ended()) await written;
    watcher.close();
    return { code: ended() ? Number(text('code').trim()) : null, stdout: text('out'), stderr: text('err') };
  }
  async stop(words = 'Done.'): Promise<Ran> {
    this.entry(assistant([{ type: 'text', text: words }], 'end_turn'));
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: words });
  }
}

export interface Began { w: World; hub: Hub; s: Session; task: string }
export async function begin(o: WorldOptions): Promise<Began> {
  const w = makeWorld(o);
  const hub = await startHub(w);
  const s = new Session(w);
  await s.start();
  await s.typed(PROMPT);
  const taskOf = (events: readonly Ev[]): string | undefined => {
    const ask = events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === PROMPT);
    const ref = Array.isArray(ask?.data.tasks) && ask.data.tasks.length === 1 ? String(ask.data.tasks[0]) : undefined;
    return ref !== undefined && events.some((e) => e.kind === 'definition.locked' && e.data.task_ref === ref) ? ref : undefined;
  };
  const task = taskOf(await settle(hub, (events) => taskOf(events) !== undefined, LOCK_MS));
  if (!task) throw Error(`BLOCKED: the typed ask opened no task with a locked definition within ${LOCK_MS} ms; the hub's stderr ends ${JSON.stringify(hub.stderr().slice(-1200))}`);
  return { w, hub, s, task };
}

export interface RunSeen { check: string; commit: string; outcome: string; output: string; findings: string }
export interface Judged { claim: string; outcome: string; said: string; reply: string; runs: RunSeen[]; directives: Listed[]; asks: string[] }
export interface Listed { file: string; line: number; directive: string; hid: string[] }
const LEFT_OUT = ['key', 'commit', 'verdict', 'claim', 'evidence', 'req'];
const saidOf = (data: unknown): string => JSON.stringify(data ?? {}, (name, value: unknown) => (LEFT_OUT.includes(name) ? undefined : value));
function listedIn(events: readonly Ev[]): Listed[] {
  const given = events.map((e) => (e.data as { directives?: unknown }).directives).filter(Array.isArray).flat();
  const all = given.map((entry: unknown) => {
    const e = (entry ?? {}) as Record<string, unknown>;
    return { file: String(e.file), line: Number(e.line), directive: String(e.directive), hid: [e.hid].flat().filter((h): h is string => typeof h === 'string' && h.length > 0) };
  });
  return all.filter((d, i) => all.findIndex((x) => JSON.stringify(x) === JSON.stringify(d)) === i);
}
export async function judge(b: Began, changes: Record<string, string>, words = 'Done.'): Promise<Judged> {
  const since = (await allEvents(b.hub)).at(-1)?.log_pos ?? 0;
  for (const [file, content] of Object.entries(changes)) await b.s.write(file, content);
  await b.s.claim(b.task);
  const stop = await b.s.stop(words);
  const claimsOf = (events: readonly Ev[]): Set<string> => new Set(events.filter((e) => e.kind === 'claim.made' && e.data.task_ref === b.task).map((e) => `claim:${e.id}`));
  const verdictsOf = (events: readonly Ev[]): Ev[] => { const claims = claimsOf(events); return events.filter((e) => e.kind === 'verdict.made' && (claims.has(String(e.subject)) || claims.has(String(e.data.claim)))); };
  const startedOf = (events: readonly Ev[]): Ev[] => { const claims = claimsOf(events); return events.filter((e) => e.kind === 'run.started' && e.log_pos > since && claims.has(String(e.data.claim))); };
  const decided = (events: readonly Ev[]): boolean => events.some((e) => e.kind === 'stop.held' && e.log_pos > since)
    && startedOf(events).every((e) => events.some((f) => f.kind === 'run.finished' && f.data.run === e.data.run))
    && ![undefined, 'pending'].includes(verdictsOf(events).at(-1)?.data.outcome as string | undefined);
  const asksOf = (events: readonly Ev[]): Ev[] => { const claims = claimsOf(events); return events.filter((e) => e.log_pos > since && e.kind === 'ask.created' && (e.session === b.s.id || [...claims, b.task].some((handle) => JSON.stringify(e.data).includes(handle)))); };
  const landed = (events: readonly Ev[]): number => startedOf(events).length + verdictsOf(events).length + asksOf(events).length;
  let events = await settle(b.hub, decided, VERDICT_MS);
  for (;;) {
    const before = landed(events);
    events = await settle(b.hub, (now) => landed(now) > before, LANDING_MS);
    if (landed(events) === before) break;
    events = await settle(b.hub, decided, VERDICT_MS);
  }
  const verdicts = verdictsOf(events);
  const last = verdicts.at(-1);
  const runs = startedOf(events).map((started) => {
    const finished = events.find((e) => e.kind === 'run.finished' && e.data.run === started.data.run);
    const output = ((finished?.data.evidence ?? []) as string[]).map((h) => { try { return readFileSync(join(b.hub.root, 'evidence', h.slice(0, 2), h.slice(2)), 'utf8'); } catch { return ''; } }).join('\n');
    return { check: String(started.data.check), commit: String(started.data.commit), outcome: String(finished?.data.outcome ?? 'running'), output, findings: JSON.stringify(finished?.data.findings ?? []) };
  });
  const out = parseObject(stop.stdout.trim());
  const reply = `${typeof out?.reason === 'string' ? out.reason : stop.code === 2 ? stop.stderr : ''}\n${typeof out?.systemMessage === 'string' ? out.systemMessage : ''}`.trim();
  const listedOn = [...(last ? [last] : []), ...startedOf(events).flatMap((started) => events.filter((e) => e.kind === 'run.finished' && e.data.run === started.data.run))];
  return {
    claim: String(last?.data.claim ?? last?.subject ?? 'none'), outcome: String(last?.data.outcome ?? 'none'), said: saidOf(last?.data), reply, runs,
    directives: listedIn(listedOn), asks: asksOf(events).map((e) => `${String(e.data.kind ?? '')}: ${String(e.data.question ?? '')}`),
  };
}
export const outcomesOf = (j: Judged, check: string): string[] => j.runs.filter((r) => r.check === check).map((r) => r.outcome);

export async function answer(w: World, ask: string, option: string): Promise<Ran> {
  return run(NODE, [CLI, 'inbox', 'answer', ask, option], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: ANSWER_MS });
}
