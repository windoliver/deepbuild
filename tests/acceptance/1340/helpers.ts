import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allEvents, childEnv, cleanup as cleanupHubs, Conn, deep, hookRequest, newSession, NODE, own, ownFromFile, REPO, sleep, startHub, tokenOf,
  type Ev, type Hub, type Line, type Ran, type Session,
} from '../16/helpers.ts';

export { sleep, type Ev, type Line };

export const AC = {
  1: 'AC1 #1340.cff85216',
  2: 'AC2 #1340.246630e2',
  3: 'AC3 #1340.7378cc65',
  4: 'AC4 #1340.fc0e0f74',
  5: 'AC5 #1340.3f6c062c',
  6: 'AC6 #1340.dd9a31af',
} as const;

export const SURFACE = {
  owners: '.deepbuild/owners.json',
  needsYou: 'inbox.read',
  answer: 'ask.answer',
  card: 'ask.card',
  answeredBy: 'answered_by',
  routed: 'ask.routed',
  clock: 'test.clock',
  pause: 'work.pause',
  note: 'session.note',
  plants: { words: 'route-by-words', ownerPrompt: 'note-as-owner-prompt' },
} as const;

export const OWNERS = {
  v: 1,
  rules: [
    { paths: ['web/'], people: ['bob', 'maya'] },
    { paths: ['api/'], people: ['maya', 'bob'] },
  ],
};
export const FIRST = { bob: 'web/cart.ts', maya: 'api/orders.ts' } as const;

const ASKS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '4h', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

const made: string[] = [];
const servers: Server[] = [];
const hubs: Hub[] = [];
const agents = new Set<ChildProcess>();
const standInFiles: string[] = [];

export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1340-'));
  made.push(dir);
  return dir;
}

function descendants(root: number): number[] {
  const table = execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number) as [number, number]);
  const out: number[] = [];
  const walk = (p: number): void => { for (const [pid, ppid] of table) if (ppid === p && !out.includes(pid)) { out.push(pid); walk(pid); } };
  walk(root);
  return out;
}

export async function cleanup(): Promise<void> {
  for (const hub of hubs.splice(0)) for (const pid of descendants(hub.pid)) own(pid);
  for (const file of standInFiles.splice(0)) ownFromFile(file);
  for (const a of agents) a.kill('SIGKILL');
  agents.clear();
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((resolve) => { s.close(() => resolve()); s.closeAllConnections(); })));
  await cleanupHubs();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const GIT_ENV: NodeJS.ProcessEnv = {
  PATH: process.env.PATH, HOME: '/nonexistent', LC_ALL: 'C', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
};
const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
function cloneAs(bare: string, path: string, url: string): string {
  mkdirSync(dirname(path), { recursive: true });
  git(dirname(path), 'clone', '-q', bare, path);
  git(path, 'remote', 'set-url', 'origin', url);
  return path;
}

function newestClaude(): string {
  const facts = JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] };
  return facts.versions.at(-1)!;
}

export interface Person { name: string; token: string; home: string; clone: string }
export interface World { dir: string; hub: Hub; home: string; bin: string; standIns: string; maya: Person; bob: Person }

export async function world(o: { plant?: string } = {}): Promise<World> {
  const dir = tempDir();
  const home = join(dir, 'm');
  const bobHome = join(dir, 'b');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  mkdirSync(bobHome, { recursive: true });
  const forge = createServer((_req, res) => { res.writeHead(404, { 'content-type': 'application/json' }).end('{"message":"Not Found"}'); });
  servers.push(forge);
  await new Promise<void>((resolve) => forge.listen(0, '127.0.0.1', resolve));
  const port = (forge.address() as { port: number }).port;
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  const standIns = join(dir, 'standins');
  writeFileSync(standIns, '');
  standInFiles.push(standIns);
  const stub = (name: string, body: string) => { writeFileSync(join(bin, name), `#!/bin/sh\n${body}`); chmodSync(join(bin, name), 0o755); };
  stub('gh', 'echo "gh: not signed in (test stand-in)" >&2\nexit 1\n');
  stub('codex', `[ "$1 $2 $3" = "plugin list --json" ] && { echo '[]'; exit 0; }\necho "codex: test stand-in" >&2\nexit 1\n`);
  stub('claude', `[ "$1" = "--version" ] && { echo "${newestClaude()} (Claude Code)"; exit 0; }\n[ "$1 $2 $3" = "plugin list --json" ] && { echo '[]'; exit 0; }\necho $$ >> '${standIns}'\nexec sleep 300\n`);
  writeFileSync(join(dir, 'confirm'), 'confirmed\n');
  const loginPath = [bin, dirname(NODE), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':');
  writeFileSync(join(home, '.deepbuild', 'config.json'), `${JSON.stringify({ asks: ASKS, runner: { login_path: loginPath } }, null, 2)}\n`);

  const origin = join(dir, 'o', 'shop');
  mkdirSync(join(origin, 'web'), { recursive: true });
  mkdirSync(join(origin, 'api'), { recursive: true });
  mkdirSync(join(origin, '.deepbuild'), { recursive: true });
  git(origin, 'init', '-q');
  writeFileSync(join(origin, 'README.md'), '# shop\n');
  writeFileSync(join(origin, FIRST.bob), 'export const cart = [];\n');
  writeFileSync(join(origin, FIRST.maya), 'export const orders = [];\n');
  writeFileSync(join(origin, SURFACE.owners), `${JSON.stringify(OWNERS, null, 2)}\n`);
  git(origin, 'add', '-A');
  git(origin, 'commit', '-q', '-m', 'Start');
  const bare = join(dir, 'o', 'shop.git');
  git(dirname(origin), 'clone', '-q', '--bare', origin, bare);
  const mayaClone = cloneAs(bare, join(home, 'src', 'shop'), 'https://github.com/acme/shop.git');
  const bobClone = cloneAs(bare, join(bobHome, 'code', 'shop'), 'https://github.com/acme/shop');

  const hub = await startHub({
    home,
    ...(o.plant !== undefined && { plant: o.plant }),
    env: {
      PATH: `${bin}:${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
      DEEP_HUB_TEST_FORGE: `http://127.0.0.1:${port}`,
      DEEP_HUB_TEST_CONFIRM: join(dir, 'confirm'),
      DEEP_HUB_TEST_CLOCK_STEPS: '1',
      GH_TOKEN: undefined, GITHUB_TOKEN: undefined,
    },
  }, 60_000);
  hubs.push(hub);
  const partial = { dir, hub, home, bin, standIns } as World;
  partial.maya = await addPerson(partial, 'maya', home, mayaClone);
  partial.bob = await addPerson(partial, 'bob', bobHome, bobClone);
  return partial;
}

export async function owner(w: World): Promise<Conn> {
  return connectAs(w, tokenOf(w.hub.root), 'the owner');
}
async function connectAs(w: World, token: string, who: string): Promise<Conn> {
  const conn = await Conn.open(w.hub.socket);
  conn.send({ v: 1, hello: 'cli', token });
  const reply = await conn.next();
  if (!reply || 'error' in reply) {
    conn.close();
    throw Error(`BLOCKED: the hub refused ${who}'s cli hello: ${JSON.stringify(reply)}`);
  }
  return conn;
}
async function addPerson(w: World, name: string, home: string, clone: string): Promise<Person> {
  const conn = await owner(w);
  try {
    const reply = await conn.call('person.add', { person: name, repo: clone }, 30_000);
    const r = reply.result as Line | undefined;
    if ('error' in reply || r?.person !== name || typeof r?.token !== 'string') throw Error(`BLOCKED: person.add {person: ${name}} on the owner's control connection answered ${JSON.stringify(reply)}`);
    return { name, token: r.token as string, home, clone };
  } finally {
    conn.close();
  }
}

export async function callAs(w: World, person: Person, method: string, params: Line, timeoutMs = 30_000): Promise<Line> {
  const conn = await connectAs(w, person.token, person.name);
  try { return await conn.call(method, params, timeoutMs); } finally { conn.close(); }
}
export async function callOwner(w: World, method: string, params: Line, timeoutMs = 30_000): Promise<Line> {
  const conn = await owner(w);
  try { return await conn.call(method, params, timeoutMs); } finally { conn.close(); }
}
export async function record(w: World): Promise<Ev[]> {
  const conn = await owner(w);
  try { return await allEvents(conn); } finally { conn.close(); }
}

export async function needsYou(w: World, person: Person): Promise<string[]> {
  const reply = await callAs(w, person, SURFACE.needsYou, {});
  if ('error' in reply) throw Error(`${person.name}'s Needs you (${SURFACE.needsYou} on ${person.name}'s own connection) was refused: ${JSON.stringify(reply.error)}`);
  const rows = ((reply.result as Line | undefined)?.asks ?? []) as Line[];
  return rows.filter((r) => r.closed_at === null).map((r) => String(r.ask));
}
export async function reaching(w: World, person: Person, handle: string, timeoutMs = 15_000): Promise<string[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const open = await needsYou(w, person);
    if (open.includes(handle) || Date.now() > deadline) return open;
    await sleep(250);
  }
}

export function choice(question: string, point: string, options: { id: string; label: string }[]): Line {
  return { kind: 'choice', question, options, recommended: null, steps: null, where: null, why: null, check: null, thread: null, subject: { point, screen: null, element: null } };
}

class AgentProcess {
  private n = 0;
  private readonly pending = new Map<number, (line: Line) => void>();
  private constructor(private readonly child: ChildProcess) {
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = JSON.parse(buffer.slice(0, i)) as Line;
        buffer = buffer.slice(i + 1);
        this.pending.get(line.n as number)?.(line);
      }
    });
  }
  static start(home: string, cwd: string): AgentProcess {
    const child = spawn(NODE, [fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url))], { cwd, env: childEnv(home), stdio: ['pipe', 'pipe', 'inherit'] });
    own(child.pid);
    agents.add(child);
    return new AgentProcess(child);
  }
  send(command: Line, timeoutMs = 30_000): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(n); reject(Error(`the agent stand-in gave no answer to ${command.op} in ${timeoutMs} ms`)); }, timeoutMs);
      timer.unref();
      this.pending.set(n, (line) => {
        clearTimeout(timer);
        this.pending.delete(n);
        if (line.failed) reject(Error(`the agent stand-in failed ${command.op}: ${line.failed}`));
        else resolve(line);
      });
      this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
}

const parse = (raw: string): Line => { try { return JSON.parse(raw) as Line; } catch { return { unparsed: raw }; } };
export interface Hooked { lines: Line[]; ack?: Line; reply?: Line; error?: Line }
export interface Raised { handle: string; question: string; reply: Promise<Line> }

export class PersonSession {
  readonly session: Session;
  private mcpOpen = false;
  private calls = 0;
  private readonly agent: AgentProcess;
  private constructor(private readonly w: World, readonly person: Person) {
    this.session = newSession(w.home, 'claude-code', person.clone);
    this.agent = AgentProcess.start(person.home, person.clone);
  }
  static async open(w: World, person: Person): Promise<PersonSession> {
    const s = new PersonSession(w, person);
    for (const event of ['SessionStart', 'UserPromptSubmit']) {
      const h = await s.hook(event);
      if (!h.ack) throw Error(`BLOCKED: the hub didn't acknowledge ${event} of ${person.name}'s session ${s.session.id}, sent with ${person.name}'s credential: ${JSON.stringify(h.lines).slice(0, 800)}`);
    }
    return s;
  }
  async hook(event: string, extra: Line = {}): Promise<Hooked> {
    const r = await this.agent.send({ op: 'hook', address: this.w.hub.socket, request: hookRequest(this.session, event, extra), token: this.person.token, cwd: this.person.clone });
    const lines = (r.lines as string[]).slice(1).map(parse);
    const ack = lines.find((l) => 'ack' in l);
    const reply = lines.find((l) => 'exit' in l);
    const error = lines.find((l) => 'error' in l);
    return { lines, ...(ack && { ack }), ...(reply && { reply }), ...(error && { error }) };
  }
  async change(path: string): Promise<void> {
    const file = join(this.person.clone, path);
    const before = readFileSync(file, 'utf8');
    const after = `${before}export const changedBy = ${JSON.stringify(this.person.name)};\n`;
    const tool_use_id = `toolu_${randomBytes(10).toString('hex')}`;
    const tool_input = { file_path: file, old_string: before, new_string: after };
    const pre = await this.hook('PreToolUse', { tool_name: 'Edit', tool_input, tool_use_id });
    if (!pre.ack) throw Error(`BLOCKED: the hub didn't acknowledge the Edit of ${path} in ${this.person.name}'s session: ${JSON.stringify(pre.lines).slice(0, 800)}`);
    writeFileSync(file, after);
    await this.hook('PostToolUse', { tool_name: 'Edit', tool_input, tool_use_id, tool_response: { filePath: file, oldString: before, newString: after } });
  }
  async raise(args: Line): Promise<Raised> {
    if (!this.mcpOpen) {
      const r = await this.agent.send({ op: 'mcp-open', address: this.w.hub.socket, cwd: this.person.clone });
      const hello = parse((r.lines as string[])[1] ?? '');
      if (hello.role !== `mcp:${this.session.id}`) throw Error(`BLOCKED: ${this.person.name}'s deep mcp didn't bind to the session ${this.session.id}: ${JSON.stringify(hello)}`);
      this.mcpOpen = true;
    }
    const question = String(args.question);
    const id = `deep_ask#${++this.calls}`;
    const reply = this.agent.send({ op: 'mcp', line: { v: 1, id, method: 'mcp.call', params: { tool: 'deep_ask', arguments: args } }, timeoutMs: 600_000 }, 600_000).then((r) => r.line as Line);
    let settled: Line | undefined;
    reply.then((line) => { settled = line; }, (error: unknown) => { settled = { failed: String(error) }; });
    const deadline = Date.now() + 20_000;
    for (;;) {
      const found = (await record(this.w)).find((e) => e.kind === 'ask.created' && e.session === this.session.id && e.data?.question === question);
      if (found) return { handle: `ask:${found.id}`, question, reply };
      if (settled && ('error' in settled || 'failed' in settled)) throw Error(`deep_ask from ${this.person.name}'s session was refused: ${JSON.stringify(settled)}`);
      if (Date.now() > deadline) throw Error(`deep_ask from ${this.person.name}'s session raised no ask in 20 s (its reply: ${JSON.stringify(settled ?? null)})`);
      await sleep(200);
    }
  }
}

export async function created(w: World, handle: string): Promise<Ev> {
  const found = (await record(w)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === handle);
  if (!found) throw Error(`the record holds no ask.created for ${handle}`);
  return found;
}

export async function hubNow(w: World): Promise<number> {
  const reply = await callOwner(w, SURFACE.clock, { advance_ms: 0 });
  if ('error' in reply) throw Error(`BLOCKED: the hub's virtual clock (${SURFACE.clock}, served with DEEP_HUB_TEST_CLOCK_STEPS=1) refused: ${JSON.stringify(reply.error)}`);
  return Number((reply.result as Line).now);
}
export async function advanceTo(w: World, at: number): Promise<number> {
  const now = await hubNow(w);
  if (at <= now) return now;
  const reply = await callOwner(w, SURFACE.clock, { advance_ms: Math.ceil(at - now) });
  if ('error' in reply) throw Error(`BLOCKED: the hub's virtual clock refused a step: ${JSON.stringify(reply.error)}`);
  return Number((reply.result as Line).now);
}

export const answer = (w: World, person: Person, handle: string, option: string): Promise<Line> => callAs(w, person, SURFACE.answer, { ask: handle, option });

export function agentReads(lines: Line[]): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') {
      out.push(v);
      const t = v.trim();
      if (t.startsWith('{') || t.startsWith('[')) { try { walk(JSON.parse(t)); } catch { return; } }
    } else if (Array.isArray(v)) for (const x of v) walk(x);
    else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
  };
  for (const l of lines) walk(l);
  return out;
}
export const quoted = (text: string, words: string): boolean => {
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`["“”'‘’«»]\\s*${escaped}\\s*["“”'‘’«»]`).test(text);
};

export const deepAs = (w: World, args: string[]): Promise<Ran> => deep(w.home, args, { cwd: w.maya.clone, timeoutMs: 120_000 });
export const shown = (r: Ran): string => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1200))}, stderr ${JSON.stringify(r.stderr.slice(-1200))}`;
export function lastJson(stdout: string): Line | undefined {
  for (const line of stdout.trim().split('\n').reverse()) {
    try { const v = JSON.parse(line) as unknown; if (v && typeof v === 'object' && !Array.isArray(v)) return v as Line; } catch { continue; }
  }
  return undefined;
}
export async function approveRun(w: World, issue: number): Promise<string> {
  const asked = await deepAs(w, ['start', 'approve', '--repo', w.maya.clone, '--issues', String(issue), '--agents', 'claude-code', '--home', `claude-code=${join(w.home, '.claude')}`, '--at-once', '20', '--plan-share', '100', '--json']);
  const handle = lastJson(asked.stdout)?.ask;
  if (asked.code !== 0 || typeof handle !== 'string') throw Error(`BLOCKED: deep start approve for issue ${issue} raised no ask (${shown(asked)})`);
  const yes = await deepAs(w, ['inbox', 'answer', handle, 'allow']);
  if (yes.code !== 0) throw Error(`BLOCKED: the owner's yes to ${handle} didn't count (${shown(yes)})`);
  return handle;
}
export interface Start { at: number; status: string; reason: string; ran: Ran }
export async function startUnder(w: World, issue: number): Promise<Start> {
  const ran = await deepAs(w, ['start', '--repo', w.maya.clone, '--issue', String(issue), '--agent', 'claude-code', '--prompt', 'Say ready.', '--json']);
  const out = lastJson(ran.stdout);
  return { at: Date.now(), status: String(out?.status ?? ''), reason: String(out?.reason ?? ''), ran };
}

export async function failureOf(scenario: () => Promise<unknown>): Promise<string | null> {
  try {
    await scenario();
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith('BLOCKED:')) throw error;
    return message;
  }
}
