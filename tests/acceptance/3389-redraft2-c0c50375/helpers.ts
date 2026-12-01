import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import type { Readable, Writable } from 'node:stream';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
const NODE = process.execPath;
const CLI = join(REPO, 'packages/cli/dist/main.js');
const ASKS = join(REPO, 'packages/asks/dist/index.js');
const BUILT = [CLI, join(REPO, 'packages/hub/dist/index.js'), join(REPO, 'packages/record/dist/index.js'), ASKS];
const STEP_MS = 120_000;
const LATE_MS = 300_000;
const TURN_MS = 15_000;

export const OTHERS = 60;
export const CHANGE = 'make the value module give the session its number';
const CHANGED = 'src/value.mjs';
const CHECK = '.deepbuild/checks/value.sh';
const DRAFTS = { drafts: [{ ask: CHANGE, requirements: [{ id: 'R1', text: 'The value module gives a value', source_line: 'ask#L1', refuted_by: 'a run where it gives none', check: CHECK, on_base: 'passes', asserts: [], depth: 'unit', oracle: 'code', near_misses: [] }], deliverables: [CHANGED], budget: null }] };

export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
export const lettersOf = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');

export type Line = Record<string, any>;

function blocked(what: string): Error {
  return Error(`BLOCKED: ${what}`);
}

export function unbuilt(): string | null {
  const missing = BUILT.filter((file) => !existsSync(file));
  return missing.length ? `this checkout is not built (${missing.map((f) => f.slice(REPO.length + 1)).join(', ')} missing): run npm ci && npm run build --workspaces` : null;
}

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(?:DEEP_|XDG_|TMUX|CLAUDE|CODEX|GIT_|ANTHROPIC|OPENAI|AWS_BEARER)/.test(key) || ['NODE_OPTIONS', 'NODE_EXTRA_CA_CERTS', 'GH_TOKEN', 'GITHUB_TOKEN', 'AI_AGENT'].includes(key)) continue;
    env[key] = value;
  }
  return Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`, LC_ALL: 'C', ...extra });
}

function makeRepo(work: string): (...args: string[]) => string {
  const git = (...args: string[]): string => execFileSync('/usr/bin/git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: work, encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin', HOME: work, GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: dirname(work), GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' },
  });
  const files: Record<string, string> = {
    [CHANGED]: valueModule('none'),
    [CHECK]: `grep -q 'export const value' ${CHANGED}\n`,
    'package.json': `${JSON.stringify({ name: 'value', version: '1.0.0', type: 'module' })}\n`,
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(work, path, '..'), { recursive: true });
    writeFileSync(join(work, path), text);
  }
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'the value module and its drafted check');
  git('checkout', '-q', '-b', 'session');
  return git;
}
const valueModule = (value: string): string => `export const value = '${value}';\n`;

interface Hub { child: ChildProcess; exited: Promise<void>; home: string; root: string; socket: string; output: () => string }

async function startHub(home: string, work: string, env: Record<string, string>): Promise<Hub> {
  const root = join(home, '.deepbuild');
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: work, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { out = (out + d).slice(-20_000); });
  const exited = new Promise<void>((done) => child.once('exit', () => done()));
  const hub: Hub = { child, exited, home, root, socket: join(root, 'hub.sock'), output: () => out };
  const ready = await new Promise<boolean>((done) => {
    let first = '';
    // deadline: a hub that never prints its ready line is no hub to read.
    const timer = setTimeout(() => done(false), 300_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      first += d;
      if (!first.includes('\n')) return;
      clearTimeout(timer);
      try { done(JSON.parse(first.split('\n')[0]!).ready === true); } catch { done(false); }
    });
    child.once('exit', () => { clearTimeout(timer); done(false); });
  });
  if (!ready) {
    await stopHub(hub);
    throw blocked(`the hub didn't start: ${out.slice(-1500) || 'it printed no ready line'}`);
  }
  return hub;
}

export async function stopHub(hub: Hub): Promise<void> {
  if (hub.child.exitCode !== null || hub.child.signalCode !== null) return;
  hub.child.kill('SIGTERM');
  // deadline: a hub that won't stop on SIGTERM is killed by its own handle.
  const timer = setTimeout(() => hub.child.kill('SIGKILL'), 120_000);
  await hub.exited;
  clearTimeout(timer);
}

interface Waiter { test: (e: Line) => boolean; done: (e: Line) => void }
interface Conn { call: (method: string, params: Line) => Promise<Line>; role: string; frames: Line[]; waiters: Waiter[]; close: () => void }

function connect(to: string | ChildProcess, hello: Line): Promise<Conn> {
  return new Promise((resolveConn, reject) => {
    const sock = (typeof to === 'string' ? net.connect(to) : to.stdin!) as Writable;
    const heard = (typeof to === 'string' ? sock : to.stdout!) as Readable;
    const waiting = new Map<string, (line: Line) => void>();
    let buffer = '';
    let n = 0;
    const conn: Conn = {
      role: '',
      frames: [],
      waiters: [],
      call: (method, params) => new Promise((done) => {
        const id = `t3389-${++n}`;
        waiting.set(id, done);
        sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      }),
      close: () => (typeof to === 'string' ? (sock as net.Socket).destroy() : undefined),
    };
    heard.setEncoding('utf8');
    sock.on('error', reject);
    heard.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line: Line;
        try { line = JSON.parse(buffer.slice(0, i)); } catch { line = {}; }
        buffer = buffer.slice(i + 1);
        if (line.hello) sock.write(`${JSON.stringify({ v: 1, ...hello })}\n`);
        else if (line.role) { conn.role = String(line.role); resolveConn(conn); }
        else if (line.error && !line.id) reject(blocked(`the hub refused the ${String(hello.hello)} hello: ${JSON.stringify(line.error)}`));
        else if (line.event) {
          const at = conn.waiters.findIndex((w) => w.test(line.event));
          if (at >= 0) conn.waiters.splice(at, 1)[0]!.done(line.event);
          else conn.frames.push(line.event);
        }
        else if (typeof line.id === 'string' && waiting.has(line.id)) { waiting.get(line.id)!(line); waiting.delete(line.id); }
      }
    });
  });
}

function within<T>(promise: Promise<T>, what: string, ms = STEP_MS): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  // deadline: a step the hub never answers is BLOCKED, not a reading.
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(blocked(`${what}: nothing within ${ms / 1000} s`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let counter = 0n;
function ulid(): string {
  let text = '';
  let value = (BigInt(Date.now()) << 80n) | counter++;
  for (let i = 0; i < 26; i++) { text = CROCKFORD[Number(value & 31n)] + text; value >>= 5n; }
  return text;
}

function hookOnce(socket: string, request: Line): Promise<Line> {
  return new Promise((done, reject) => {
    const sock = net.connect(socket);
    let buffer = '';
    sock.setEncoding('utf8');
    sock.on('error', reject);
    sock.on('close', () => reject(blocked(`the hub closed the connection of ${String(request.event)}`)));
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, i)) as Line;
        buffer = buffer.slice(i + 1);
        if (line.hello) sock.write(`${JSON.stringify(request)}\n`);
        else if ('exit' in line || 'error' in line) { sock.destroy(); done(line); }
      }
    });
  });
}

function standInAgent(home: string, socket: string): ChildProcess {
  const file = join(home, 'agent.pl');
  if (!existsSync(file)) {
    writeFileSync(file, `use strict; use IO::Socket::UNIX; use IO::Select;
$| = 1;
my $go = <STDIN>;
exit 0 unless defined $go;
my $hub = IO::Socket::UNIX->new(Type => SOCK_STREAM, Peer => $ARGV[0]) or exit 1;
my $ready = IO::Select->new(\\*STDIN, $hub);
while (my @from = $ready->can_read) {
  for my $from (@from) {
    my $n = sysread($from, my $bytes, 65536);
    exit 0 unless $n;
    my $to = $from == $hub ? \\*STDOUT : $hub;
    while (length $bytes) { my $w = syswrite($to, $bytes); exit 0 unless $w; substr($bytes, 0, $w) = ''; }
  }
}
`);
  }
  const child = spawn('/usr/bin/perl', [file, socket], { stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin!.on('error', () => undefined);
  return child;
}

const startOf = (pid: number): string => execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();

export interface World {
  tmp: string;
  home: string;
  work: string;
  reads: string;
  hub: Hub;
  git: (...args: string[]) => string;
  transcripts: string;
  covered: string;
  agents: ChildProcess[];
  seq: bigint;
}

export async function openWorld(): Promise<World> {
  const problem = unbuilt();
  if (problem) throw blocked(problem);
  const tmp = realpathSync(mkdtempSync('/tmp/d3389-'));
  const home = join(tmp, 'h');
  const work = join(tmp, 'work');
  const root = join(home, '.deepbuild');
  const transcripts = join(home, '.claude', 'projects', 'work');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  mkdirSync(work, { recursive: true });
  mkdirSync(transcripts, { recursive: true });
  const git = makeRepo(work);
  writeFileSync(join(tmp, 'drafts.json'), JSON.stringify(DRAFTS));
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const { draftAskSettings } = await import(ASKS) as { draftAskSettings: (home: string) => Promise<void> };
  await draftAskSettings(root);
  const covered = String(JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')).versions.at(-1));
  const reads = join(tmp, 'reads.jsonl');
  const hub = await startHub(home, work, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), DEEP_HUB_TEST_DRAFTS: join(tmp, 'drafts.json'), DEEP_HUB_TEST_READS: reads });
  return { tmp, home, work, reads, hub, git, transcripts, covered, agents: [], seq: BigInt(Date.now()) * 1_000_000n };
}

export async function closeWorld(w: World | undefined): Promise<void> {
  if (!w) return;
  await stopHub(w.hub);
  for (const agent of w.agents) if (agent.exitCode === null && agent.signalCode === null) agent.kill('SIGKILL');
  rmSync(w.tmp, { recursive: true, force: true });
}

async function cli<T>(w: World, use: (call: (method: string, params?: Line) => Promise<Line>) => Promise<T>, hub = w.hub): Promise<T> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  const conn = await within(connect(hub.socket, { hello: 'cli', token }), 'the cli hello');
  try {
    return await use(async (method, params = {}) => {
      const reply = await within(conn.call(method, params), method, LATE_MS);
      if (reply.error) throw blocked(`the hub refused ${method}: ${JSON.stringify(reply.error).slice(0, 600)}`);
      return reply.result as Line;
    });
  } finally {
    conn.close();
  }
}

export const settled = (w: World, hub = w.hub): Promise<Line> => cli(w, (call) => call('inbox.read'), hub);

export async function recorded(w: World, hub = w.hub): Promise<Line[]> {
  return cli(w, async (call) => {
    const all: Line[] = [];
    for (let after = 0; ;) {
      const page = (await call('events.read', { after, limit: 1000 })).events as Line[];
      if (!page.length) return all;
      all.push(...page);
      after = Number(page[page.length - 1]!.log_pos);
    }
  }, hub);
}

function fire(w: World, session: string, ppid: number, event: string, payload: Line = {}, ms = STEP_MS): Promise<Line> {
  w.seq += 1000n;
  const request = {
    v: 1, agent: 'claude-code', event, seq: String(w.seq), id: ulid(), pid: process.pid, ppid, matched: [],
    payload: { session_id: session, transcript_path: join(w.transcripts, `${session}.jsonl`), cwd: w.work, hook_event_name: event, ...payload },
  };
  return within(hookOnce(w.hub.socket, request), `${event} of ${session}`, ms).then((reply) => {
    if (reply.error) throw blocked(`${event} of ${session}: ${JSON.stringify(reply.error).slice(0, 600)}`);
    return reply;
  });
}

export async function endedSessions(w: World, count: number): Promise<string[]> {
  const idle = spawn('/bin/sleep', ['86400'], { stdio: 'ignore' });
  w.agents.push(idle);
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const session = randomUUID();
    writeFileSync(join(w.transcripts, `${session}.jsonl`), '');
    await fire(w, session, idle.pid!, 'SessionStart', { source: 'startup' });
    await fire(w, session, idle.pid!, 'SessionEnd', { reason: 'other' });
    ids.push(session);
  }
  const deadline = Date.now() + LATE_MS;
  for (;;) {
    const ended = new Set((await recorded(w)).filter((e) => e.kind === 'session.end').map((e) => String(e.session)));
    const open = ids.filter((id) => !ended.has(id));
    if (!open.length) return ids;
    if (Date.now() > deadline) throw blocked(`${open.length} of the ${count} sessions never recorded their end`);
    await sleep(250);
  }
}

export interface Lifecycle { session: string; ask: string; claim: string; verdict: string }

export async function oneSessionLifecycle(w: World, before: () => void): Promise<Lifecycle> {
  const session = randomUUID();
  const transcript = join(w.transcripts, `${session}.jsonl`);
  writeFileSync(transcript, '');
  const agent = standInAgent(w.home, w.hub.socket);
  w.agents.push(agent);
  const ppid = agent.pid!;
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const app = await within(connect(w.hub.socket, { hello: 'app', token }), 'the app hello');
  try {
    let end = 0;
    for (;;) {
      const { result } = await within(app.call('events.read', { after: end, limit: 1000 }), 'events.read');
      if (!result?.events?.length) break;
      end = Number(result.log_pos);
    }
    const subscribed = await within(app.call('stream.subscribe', { after: end }), 'stream.subscribe');
    if (subscribed.error) throw blocked(`stream.subscribe: ${JSON.stringify(subscribed.error)}`);
    const frame = (what: string, test: (e: Line) => boolean, ms = STEP_MS): Promise<Line> => within(new Promise<Line>((done) => {
      const at = app.frames.findIndex(test);
      if (at >= 0) done(app.frames.splice(at, 1)[0]!);
      else app.waiters.push({ test, done });
    }), what, ms);
    const of = (kind: string) => (e: Line): boolean => e.kind === kind && (e.session ?? e.session_id) === session;

    let prompt: string | undefined;
    let entryBefore: string | null = null;
    const entry = (value: Line): void => {
      const uuid = randomUUID();
      appendFileSync(transcript, `${JSON.stringify({ parentUuid: entryBefore, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: w.work, sessionId: session, version: w.covered, gitBranch: 'session' })}\n`);
      entryBefore = uuid;
    };
    const assistant = (content: Line[], stop: string): void => entry({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomUUID()}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
    const hook = (event: string, extra: Line = {}, ms = STEP_MS): Promise<Line> => fire(w, session, ppid, event, { ...(prompt ? { prompt_id: prompt } : {}), ...extra }, ms);
    const typed = async (text: string): Promise<void> => {
      prompt = randomUUID();
      entry({ promptId: prompt, type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
      await hook('UserPromptSubmit', { prompt: text });
    };
    let calls = 0;
    const tool = async (tool_name: string, tool_input: Line, effect: (id: string) => Promise<void> | void, response: Line): Promise<void> => {
      const call = { tool_name, tool_input, tool_use_id: `toolu_3389_${calls++}` };
      assistant([{ type: 'tool_use', id: call.tool_use_id, name: tool_name, input: tool_input }], 'tool_use');
      await hook('PreToolUse', call);
      await effect(call.tool_use_id);
      entry({ promptId: prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: call.tool_use_id, type: 'tool_result', content: 'done' }] }, toolUseResult: response });
      await hook('PostToolUse', { ...call, tool_response: response, duration_ms: 40 });
    };

    before();
    await hook('SessionStart', { source: 'startup' });
    await typed(CHANGE);
    await frame('definition.locked', (e) => e.kind === 'definition.locked' && String(e.data?.task_ref).startsWith(`session:${lettersOf(session)}#`));
    const path = join(w.work, CHANGED);
    const [from, to] = [readFileSync(path, 'utf8'), valueModule(`session-${session}`)];
    await tool('Edit', { file_path: path, old_string: from, new_string: to, replace_all: false }, () => writeFileSync(path, to), { filePath: path, oldString: from, newString: to, replaceAll: false, structuredPatch: [], userModified: false });
    await tool('Bash', { command: 'git commit -am value' }, async (id) => {
      await frame('tool.before of the commit', (e) => e.kind === 'tool.before' && e.data?.call === id);
      await sleep(50);
      w.git('commit', '-q', '-am', 'value');
    }, { stdout: '', stderr: '', interrupted: false, isImage: false });
    await frame('commit.made', of('commit.made'));

    assistant([{ type: 'text', text: 'Done.' }], 'end_turn');
    let stopped = await hook('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' });
    const claimed = await frame('claim.made', of('claim.made'));
    const judged = frame('verdict.made', (e) => e.kind === 'verdict.made' && e.subject === `claim:${claimed.id}` && e.data?.outcome !== 'PENDING', LATE_MS);
    let verdict: Line | void;
    while (!(verdict = await Promise.race([judged, sleep(TURN_MS)]))) {
      entry({ promptId: prompt, type: 'user', message: { role: 'user', content: `Stop hook feedback:\n${(JSON.parse(String(stopped.stdout || '{}')) as Line).reason ?? ''}` } });
      assistant([{ type: 'text', text: 'Done.' }], 'end_turn');
      stopped = await hook('Stop', { stop_hook_active: true, last_assistant_message: 'Done.' }, LATE_MS);
    }

    await typed('Which header should the value screen use?');
    agent.stdin!.write('go\n');
    const mcp = await within(connect(agent, { hello: 'mcp', parent: { pid: ppid, start: startOf(ppid) }, cwd: w.work }), 'the MCP hello');
    if (mcp.role !== `mcp:${session}`) throw blocked(`the MCP connection didn't bind to its session: it is ${mcp.role}`);
    const asked = mcp.call('mcp.call', { tool: 'deep_ask', arguments: { kind: 'choice', question: 'Which header for the value screen?', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], recommended: 'a', steps: null, where: null, why: null, check: null, subject: null } });
    const refused = asked.then((reply) => { if (reply.error) throw blocked(`deep_ask: ${JSON.stringify(reply.error)}`); return new Promise<never>(() => undefined); });
    refused.catch(() => undefined);
    const created = await Promise.race([frame('ask.created', (e) => of('ask.created')(e) && e.data?.kind === 'choice'), refused]);
    const ask = `ask:${String(created.id)}`;
    const answered = await deep(w, ['inbox', 'answer', ask, 'a']);
    if (answered.code !== 0) throw blocked(`deep inbox answer ${ask} a exited ${answered.code}: ${answered.out.slice(0, 1500)}`);
    const reply = await within(asked, 'the answer to deep_ask', LATE_MS);
    if (reply.error) throw blocked(`deep_ask: ${JSON.stringify(reply.error)}`);

    await hook('SessionEnd', { reason: 'other' });
    await frame('session.end', of('session.end'));
    return { session, ask, claim: `claim:${String(claimed.id)}`, verdict: String((verdict as Line).data?.outcome) };
  } finally {
    app.close();
  }
}

function deep(w: World, args: string[]): Promise<{ code: number; out: string }> {
  return new Promise((done) => {
    execFile(NODE, [CLI, ...args], { cwd: w.work, env: childEnv(w.home), timeout: 240_000 }, (error, stdout, stderr) => {
      const code = error ? (typeof (error as { code?: unknown }).code === 'number' ? Number((error as { code?: unknown }).code) : 1) : 0;
      done({ code, out: `${stdout}${stderr}` });
    });
  });
}

export function readsOf(file: string): Line[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').flatMap((line) => {
    try { return line ? [JSON.parse(line) as Line] : []; } catch { return []; }
  });
}

export interface StatePass { at: number; reads: string[] | 'every session' }

function rawOf(entry: Line): { sql: string; params: unknown[] } {
  const text = String(entry.query);
  const at = text.lastIndexOf(' -- [');
  if (at >= 0) {
    try {
      const params = JSON.parse(text.slice(at + 4));
      if (Array.isArray(params)) return { sql: text.slice(0, at), params };
    } catch { return { sql: text, params: [] }; }
  }
  return { sql: text, params: [] };
}

export function statePasses(lines: readonly Line[]): StatePass[] {
  return lines.flatMap((entry) => {
    if (entry.via !== 'raw') return [];
    const { sql, params } = rawOf(entry);
    if (!/\bFROM sessions s\b/.test(sql) || !/\bs\.last_seen IS NOT NULL\b/.test(sql)) return [];
    if (!/\bs\.id IN\b/.test(sql)) return [{ at: Number(entry.at), reads: 'every session' as const }];
    const inline = /json_each\('((?:[^']|'')*)'\)/.exec(sql)?.[1]?.replace(/''/g, "'");
    const listed = typeof params[0] === 'string' ? params[0] : inline;
    if (listed === undefined) throw blocked(`a state pass's read names its sessions in no way this test reads: ${sql.slice(0, 300)}`);
    return [{ at: Number(entry.at), reads: (JSON.parse(listed) as string[]).map(String) }];
  });
}

export function appendBefore(events: readonly Line[], at: number): string {
  const before = events.filter((e) => Number(e.ts) <= at && e.kind !== 'session.state' && e.kind !== 'row.set').at(-1);
  if (!before) return 'no append';
  return `${String(before.kind)} at log position ${String(before.log_pos)}, ${before.session ? `made in session ${String(before.session)}` : 'made in no session'}`;
}

export interface Ending { state: Line | null; row: Line | null }

export function endingOf(events: readonly Line[], session: string): Ending {
  const state = events.filter((e) => e.kind === 'session.state' && e.session === session).at(-1);
  const row = events.filter((e) => e.kind === 'row.set' && e.data?.id === `session:${session}`).at(-1);
  const rowOf = (data: Line): Line => Object.fromEntries(Object.entries(data).filter(([key]) => key !== 'order'));
  return { state: state ? { state: state.data?.state, cause: state.data?.cause } : null, row: row ? rowOf(row.data as Line) : null };
}

export async function endingOnAFreshStart(w: World, session: string): Promise<Ending> {
  const home = join(w.tmp, 'fresh');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  for (const suffix of ['', '-wal', '-shm']) {
    const file = join(w.hub.root, `ledger.db${suffix}`);
    if (existsSync(file)) copyFileSync(file, join(root, `ledger.db${suffix}`));
  }
  const { draftAskSettings } = await import(ASKS) as { draftAskSettings: (home: string) => Promise<void> };
  await draftAskSettings(root);
  const hub = await startHub(home, w.work, {});
  try {
    await settled(w, hub);
    await sleep(500);
    await settled(w, hub);
    return endingOf(await recorded(w, hub), session);
  } finally {
    await stopHub(hub);
  }
}
