import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { askSources, openAsks, type Asks } from '../../../packages/asks/src/index.ts';
import { openRecord, type Connection, type RecordStore } from '../../../packages/record/src/index.ts';
import { withDeclared } from '../declared.ts';
import { Agent, CLI, NODE, PROJECT, REPO, askData, callTool, childEnv, initialize, makeHome, makeWorktree, own, rootOf, tempDir, ulid, type Ev, type Line, type Session } from '../26/helpers.ts';
import { COMMIT, claimMade, fixtureWriter, taskCreated, ulidAt, verdictMade } from '../14/helpers.ts';
import { showArgs, showSchema } from '../806/helpers.ts';

export { cleanup } from '../26/helpers.ts';
export type { Ev, Line };

export const MINUTE = 60_000;
export const BATCH_EVERY = 8 * 3_600_000;
export const ASKS: Line = { batch: { every: '8h', cap: 20 } };
export const POINT = 'where the cart keeps its items';
export const OPTIONS = [{ id: 'sqlite', label: 'SQLite' }, { id: 'files', label: 'Plain files' }];
const SIZE = [320, 240];
export const sketch = (): Line => ({
  format: 1, profile: 'scene', title: 'Cart sketch', description: 'One box standing for the cart.', size: SIZE,
  requires: { modules: { scene3d: '^1' } }, camera: 'cam',
  items: {
    cam: { id: 'cam', name: 'Camera', kind: 'camera@1', order: 'a0', params: { projection: 'perspective', position: [0, 0.5, 6], target: [0, 0.5, 0], fov: 45, near: 0.1, far: 50 } },
    sun: { id: 'sun', name: 'Sun', kind: 'light.sun@1', order: 'a1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
    box: { id: 'box', name: 'Box', kind: 'mark.box@1', order: 'a2', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] } },
  },
});
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

interface Db {
  prepare(sql: string): { get(...values: unknown[]): unknown; all(...values: unknown[]): unknown[] };
  backup(to: string): Promise<unknown>;
  close(): void;
}
const Database = createRequire(join(REPO, 'packages/record/package.json'))('better-sqlite3') as new (file: string, o: { readonly: boolean; fileMustExist: boolean }) => Db;

export const ledgerOf = (home: string): string => join(rootOf(home), 'ledger.db');

function reading<T>(file: string, read: (db: Db) => T): T {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try { return read(db); } finally { db.close(); }
}
export const headOf = (file: string): number => reading(file, (db) => Number((db.prepare('SELECT coalesce(max(log_pos), 0) AS head FROM events').get() as { head: number }).head));
export const deadlineOf = (home: string, handle: string): number => reading(ledgerOf(home), (db) => Number((db.prepare('SELECT deadline FROM asks WHERE id = ?').get(handle.slice('ask:'.length)) as { deadline: number }).deadline));

export function bounded<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error(`no ${what} within ${ms / 1000} s`)), ms); }); // deadline: turns a hub that never answers into a failure naming what it owed
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const parsed = (raw: string): Line | undefined => { try { return JSON.parse(raw) as Line; } catch { return undefined; } };

export class Socket {
  private buffer = '';
  private readonly lines: Line[] = [];
  private readonly wakers = new Set<() => void>();
  private ids = 0;
  private closed = false;
  private sub: string | undefined;
  private constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8').on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        this.lines.push(parsed(this.buffer.slice(0, i)) ?? { unparsed: this.buffer.slice(0, i) });
        this.buffer = this.buffer.slice(i + 1);
      }
      for (const wake of [...this.wakers]) wake();
    });
    const end = () => { this.closed = true; for (const wake of [...this.wakers]) wake(); };
    sock.on('error', end);
    sock.on('close', end);
  }
  static async open(hub: { home: string; socket: string }, hello: 'cli' | 'app'): Promise<Socket> {
    const token = readFileSync(join(rootOf(hub.home), ...(hello === 'app' ? ['app', 'hub.token'] : ['control.token'])), 'utf8').trim();
    const s = new Socket(net.connect(hub.socket));
    await s.seen(() => s.lines[0], "the hub's hello");
    s.sock.write(`${JSON.stringify({ v: 1, hello, token })}\n`);
    const answer = await s.seen(() => s.lines[1], `the hub's answer to the ${hello} hello`);
    if (answer.role !== hello) throw Error(`BLOCKED: the hub refused the ${hello} hello: ${JSON.stringify(answer)}`);
    return s;
  }
  seen<T>(found: () => T | undefined, what: string, ms = 60_000): Promise<T> {
    let check = (): void => undefined;
    const hit = new Promise<T>((resolve, reject) => {
      check = () => {
        const value = found();
        if (value !== undefined) resolve(value);
        else if (this.closed) reject(Error(`the hub closed the connection before ${what}`));
      };
      this.wakers.add(check);
      check();
    });
    return bounded(hit, ms, what).finally(() => this.wakers.delete(check));
  }
  private request(method: string, params: Line): string {
    const id = `t3389#${++this.ids}`;
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    return id;
  }
  async call(method: string, params: Line = {}, ms = 120_000): Promise<Line> {
    const id = this.request(method, params);
    const reply = await this.seen(() => this.lines.find((l) => l.id === id && ('result' in l || 'error' in l)), `a reply to ${method}`, ms);
    if ('error' in reply) throw Error(`${method} was refused: ${JSON.stringify(reply.error)}`);
    return reply.result as Line;
  }
  async subscribe(after: number): Promise<void> {
    const id = this.request('stream.subscribe', { after });
    const reply = await this.seen(() => this.lines.find((l) => l.id === id && ('result' in l || 'error' in l)), 'a reply to stream.subscribe');
    if ('error' in reply) throw Error(`BLOCKED: stream.subscribe was refused: ${JSON.stringify(reply.error)}`);
    this.sub = id;
  }
  mark(): number { return this.lines.length; }
  next(wanted: (e: Ev) => boolean, from: number, what: string, ms = 60_000): Promise<Ev> {
    return this.seen(() => this.lines.slice(from).find((l) => l.id === this.sub && l.event && wanted(l.event as Ev))?.event as Ev | undefined, what, ms);
  }
  close(): void { this.sock.destroy(); }
}

export interface Hub { pid: number; home: string; socket: string; child: ChildProcess; output(): string; exited: Promise<void>; cli: Socket }

export async function startHub(home: string, env: Record<string, string> = {}): Promise<Hub> {
  const confirm = join(dirname(home), 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_CLOCK_STEPS: '1', DEEP_HUB_TEST_VERDICT: '1', ...env }), stdio: ['ignore', 'pipe', 'pipe'] });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { out = (out + d).slice(-4000); });
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const first = new Promise<string>((resolve) => {
    createInterface({ input: child.stdout! }).on('line', (line) => resolve(line));
    void exited.then(() => resolve(''));
  });
  const line = await bounded(first, 120_000, "the hub's ready line");
  if (parsed(line)?.ready !== true) throw Error(`BLOCKED: the hub didn't start: ${line} ${out}`);
  const hub = { pid: child.pid!, home, socket: join(rootOf(home), 'hub.sock'), child, output: () => out, exited };
  return { ...hub, cli: await Socket.open(hub, 'cli') };
}

export async function stopHub(hub: Hub): Promise<void> {
  hub.cli.close();
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  await bounded(hub.exited, 30_000, `exit of the hub ${hub.pid} after SIGTERM`).catch(() => { try { process.kill(hub.pid, 'SIGKILL'); } catch { return; } });
  await hub.exited;
}

export async function settled(hub: Hub): Promise<number> {
  for (let head = headOf(ledgerOf(hub.home)); ;) {
    await hub.cli.call('rows.read', {});
    const now = headOf(ledgerOf(hub.home));
    if (now === head) return now;
    head = now;
  }
}

export async function snapshot(hub: Hub, to: string): Promise<void> {
  for (;;) {
    const head = await settled(hub);
    const db = new Database(ledgerOf(hub.home), { readonly: true, fileMustExist: true });
    try { await db.backup(to); } finally { db.close(); }
    if (headOf(to) === head) return;
  }
}

export interface Reading { order: string[]; states: Map<string, string>; rows: Map<string, { session: string; row: string }> }

export function readingOf(file: string): Reading {
  return reading(file, (db) => {
    const order = (db.prepare('SELECT session_id AS session FROM events WHERE session_id IS NOT NULL GROUP BY session_id ORDER BY min(log_pos)').all() as { session: string }[]).map((r) => r.session);
    const states = new Map((db.prepare(`SELECT s.session_id AS session, json_extract(s.data, '$.state') || '/' || json_extract(s.data, '$.cause') AS state FROM events s
      WHERE s.kind = 'session.state' AND s.log_pos = (SELECT max(n.log_pos) FROM events n WHERE n.kind = 'session.state' AND n.session_id = s.session_id)`).all() as { session: string; state: string }[]).map((r) => [r.session, r.state]));
    const rows = new Map((db.prepare('SELECT id, ord, row FROM rows ORDER BY id').all() as { id: string; ord: string; row: string }[]).map((r) => {
      const session = parsed(r.row)?.session;
      return [r.id, { session: typeof session === 'string' ? session : '', row: `${r.ord} ${r.row}` }];
    }));
    return { order, states, rows };
  });
}

export function difference(live: Reading, whole: Reading): string | undefined {
  const sessions = [...new Set([...live.order, ...whole.order])];
  const rowIds = [...new Set([...live.rows.keys(), ...whole.rows.keys()])].sort();
  const sessionOf = (id: string) => live.rows.get(id)?.session || whole.rows.get(id)?.session || '';
  for (const session of [...sessions, '']) {
    if (session) {
      const a = live.states.get(session);
      const b = whole.states.get(session);
      if (a !== b) return `session ${session}'s newest session.state is ${a ?? 'none'} live, but ${b ?? 'none'} from a hub started afresh on a copy of the record`;
    }
    for (const id of rowIds.filter((r) => (sessions.includes(sessionOf(r)) ? sessionOf(r) : '') === session)) {
      const a = live.rows.get(id)?.row;
      const b = whole.rows.get(id)?.row;
      if (a !== b) return `${session ? `session ${session}'s` : 'a'} row ${id} is ${a ?? 'missing'} live, but ${b ?? 'missing'} from a hub started afresh on a copy of the record`;
    }
  }
  return undefined;
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}

export class Gateway {
  private session: string | undefined;
  private ids = 0;
  private constructor(private readonly base: string, private readonly token: string) {}
  static async paired(hub: Hub, base: string): Promise<Gateway> {
    const { code } = await hub.cli.call('mcp.pair', { scope: 'propose' });
    const res = await fetch(`${base}/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
    const body = parsed(await res.text()) ?? {};
    if (typeof body.token !== 'string') throw Error(`BLOCKED: the gateway gave no token for the pairing code: HTTP ${res.status} ${JSON.stringify(body)}`);
    const gateway = new Gateway(base, body.token);
    const init = await gateway.post('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-3389', version: '0' } });
    if (!init?.result) throw Error(`BLOCKED: the gateway refused initialize: ${JSON.stringify(init)}`);
    await gateway.post('notifications/initialized', undefined);
    return gateway;
  }
  private async post(method: string, params: Line | undefined): Promise<Line | undefined> {
    const id = ++this.ids;
    const notification = method.startsWith('notifications/');
    const res = await fetch(`${this.base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', authorization: `Bearer ${this.token}`, ...(this.session ? { 'mcp-session-id': this.session } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', ...(notification ? {} : { id }), method, ...(params ? { params } : {}) }),
    });
    this.session = res.headers.get('mcp-session-id') ?? this.session;
    const text = await res.text();
    const bodies = text.trim().startsWith('{') ? [text] : text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5));
    return bodies.map(parsed).find((b) => b?.id === id) ?? parsed(bodies[0] ?? '');
  }
  async call(tool: string, args: Line): Promise<Line> {
    const reply = await this.post('tools/call', { name: tool, arguments: args });
    if (!reply?.result || reply.result.isError === true) throw Error(`BLOCKED: the gateway refused ${tool}: ${JSON.stringify(reply)}`);
    return reply.result as Line;
  }
}

export interface World {
  home: string;
  hub: Hub;
  agent: Agent;
  a: Session;
  c: string;
  asks: { later: string; superseded: string; undone: string; waiver: string };
  task: string;
  item: string;
  claims: { verdict: string; sentBack: string };
  stale: string;
  doc: string;
  app: Socket;
  stream: Socket;
  base: string;
  gateway?: Gateway;
}

const by = (writer: string, session: string): Connection => ({ writer, actor: 'you', scope: 'you', session, project: PROJECT, agent: 'claude-code' });

interface Seeding { record: RecordStore; asks: Asks; now(): number; start(session: string, worktree: string): Promise<void> }
async function seed(home: string, fill: (s: Seeding) => Promise<void>, at: number): Promise<void> {
  const record = await openRecord({ path: ledgerOf(home), now: () => at });
  const asks = withDeclared(await openAsks({ record, now: () => at, deliver: () => undefined, home: rootOf(home) }));
  try {
    await fill({
      record, asks, now: () => at,
      start: async (session, worktree) => {
        await record.append(by('hook', session), { v: 1, id: ulid(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree, branch: 'main', thread: session } });
      },
    });
  } finally {
    await record.close();
  }
}

export async function world(): Promise<World> {
  const { tmp, home } = makeHome();
  const wt = makeWorktree(join(tmp, 'work'));
  const agent = Agent.start(home, wt.path);
  const a = agent.session(wt.path, 'Build the cart page with me.');
  const c = randomUUID();
  const asks = { later: '', superseded: '', undone: '', waiver: '' };
  const task = `task:${ulidAt(Date.now() - 2000)}`;
  const item = sha256(`${task}\nthe cart page has no empty state yet`);
  const claims = { verdict: '', sentBack: '' };
  let stale = '';
  const doc = ulid();
  const choice = askSources().find((row) => row.kind === 'choice' && !/^(asks|request)\./.test(row.source))!.source;
  const port = await freePort();
  mkdirSync(rootOf(home), { recursive: true, mode: 0o700 });
  writeFileSync(join(rootOf(home), 'config.json'), `${JSON.stringify({ asks: ASKS, mcp: { gateway: { listen: `127.0.0.1:${port}`, origins: ['https://allowed.example'] } } })}\n`);
  await seed(home, async (s) => {
    const raise = (session: string, question: string): Promise<string> => s.asks.raise(by('core', session), choice, askData('choice', question, s.now()));
    await s.start(a.id, wt.path);
    await s.start(c, wt.path);
    asks.later = await raise(a.id, 'Keep the cart on SQLite or in plain files?');
    asks.superseded = await s.asks.raise(by('core', a.id), choice, { ...askData('choice', 'Which store should the cart items live in?', s.now()), subject: { point: POINT } });
    asks.undone = await raise(c, 'Keep the order history on SQLite or in plain files?');
    await s.record.append(by(fixtureWriter('task.created'), c), taskCreated(s.now(), task, c, 'Ship the cart'));
    for (const name of ['verdict', 'sentBack', 'stale'] as const) {
      const made = claimMade(s.now(), task, name === 'verdict' ? 1 : name === 'sentBack' ? 2 : 3);
      await s.record.append(by(fixtureWriter('claim.made'), c), made);
      const verdict = verdictMade(s.now(), made.id, 'PASS', []);
      if (name === 'stale') {
        verdict.data = { ...(verdict.data as Line), key: { commit: COMMIT, doc_revisions: [`doc:${doc}@0 ${'0'.repeat(64)}`], check_digests: [], state_digests: [], environment: 'test', tools: [] } };
        stale = String((verdict.data as Line).verdict);
      } else claims[name] = `claim:${made.id}`;
      await s.record.append(by(fixtureWriter('verdict.made', 1), c), verdict);
    }
    const text = 'the cart page has no empty state yet';
    await s.record.append(by('core', c), { v: 2, id: ulidAt(s.now()), kind: 'open_item.opened', ts: s.now(), data: { task_ref: task, text, item, from: 'section' } });
    const question = `Close this open item of ${task} without evidence, as a waiver? The agent's final message left it: “${text}”`;
    asks.waiver = await s.asks.raise({ writer: 'core', actor: 'you', scope: 'you' }, 'open_item.waive', {
      kind: 'exception', may_answer: 'trusted_path', question, options: [{ id: 'waive', label: 'Waive it: close it without evidence', decision: 'none' }, { id: 'keep', label: 'Keep it open', decision: 'none' }],
      recommended: 'keep', deadline: s.now() + 30 * 86_400_000, fallback: 'you', default: 'keep', provisional: false, owner: 'you',
      key: sha256(`open item waiver\n${item}`), pinned_to: { kind: 'evidence', ref: sha256(question) },
    });
  }, Date.now() - 1000);
  const hub = await startHub(home);
  const stream = await Socket.open(hub, 'cli');
  await stream.subscribe(headOf(ledgerOf(home)));
  await agent.establish(hub, a, 'Build the cart page with me.');
  await initialize(agent);
  const app = await Socket.open(hub, 'app');
  return { home, hub, agent, a, c, asks, task, item, claims, stale, doc, app, stream, base: `http://127.0.0.1:${port}` };
}

export const clock = async (w: World, advance: number): Promise<number> => Number((await w.hub.cli.call('test.clock', { advance_ms: Math.max(0, Math.round(advance)) })).now);

export async function wholePass(w: World, record: string): Promise<Reading> {
  const now = await clock(w, 0);
  const home = join(tempDir(), 'h');
  mkdirSync(rootOf(home), { recursive: true, mode: 0o700 });
  copyFileSync(record, ledgerOf(home));
  const gates = join(rootOf(w.home), 'gates.json');
  if (existsSync(gates)) copyFileSync(gates, join(rootOf(home), 'gates.json'));
  const evidence = join(rootOf(w.home), 'evidence');
  if (existsSync(evidence)) cpSync(evidence, join(rootOf(home), 'evidence'), { recursive: true });
  writeFileSync(join(rootOf(home), 'config.json'), `${JSON.stringify({ asks: ASKS })}\n`);
  const hub = await startHub(home, { DEEP_HUB_TEST_CLOCK: String(now) });
  try {
    await settled(hub);
    return readingOf(ledgerOf(home));
  } finally {
    await stopHub(hub);
  }
}

export const recorded = (e: Ev): string => `${e.kind} ${e.id} ${e.session ? `under session ${e.session}` : 'with no session'}`;

export async function sameAsWholePass(w: World, what: string, event: Ev): Promise<string> {
  const copy = join(tempDir(), 'ledger.db');
  await snapshot(w.hub, copy);
  const differs = difference(readingOf(copy), await wholePass(w, copy));
  return differs === undefined ? '' : `after ${what} (${recorded(event)}), ${differs}`;
}

export async function after(w: World, what: string, act: () => Promise<unknown>, wanted: (e: Ev) => boolean, ms = 60_000): Promise<string> {
  const from = w.stream.mark();
  await act();
  return sameAsWholePass(w, what, await w.stream.next(wanted, from, `the event of ${what}`, ms));
}

export const deepAsk = (question: string): Line => ({ kind: 'choice', question, options: OPTIONS, recommended: 'sqlite', steps: null, where: null, why: null, check: null, subject: { point: POINT } });

export async function asked(w: World, args: Line): Promise<void> {
  await w.agent.stamp(w.hub, w.a, 'deep_ask', args);
  const o = await callTool(w.agent, 'deep_ask', args);
  if (o.isError) throw Error(`BLOCKED: deep_ask was refused: ${JSON.stringify(o.reply).slice(0, 1500)}`);
}

export async function promptUnread(w: World, prompt: string): Promise<void> {
  chmodSync(w.a.transcript, 0o000);
  try {
    await w.agent.hook(w.hub, w.a, 'UserPromptSubmit', { prompt });
  } catch (error) {
    chmodSync(w.a.transcript, 0o600);
    throw error;
  }
}

export const readable = (w: World): void => chmodSync(w.a.transcript, 0o600);

export const requirement = (outcome: 'PASS' | 'FAIL'): Line => ({ req: 'req:01K74G0A1B2C3D4E5F6G7H8J9K#R1', outcome, check: 'unit', smallest: outcome === 'FAIL' ? 'expected 3 items in the cart, got 2' : null, points_to: outcome === 'FAIL' ? 'cart.ts:1' : null });

export async function gatewayOf(w: World): Promise<Gateway> {
  w.gateway ??= await Gateway.paired(w.hub, w.base);
  return w.gateway;
}

export async function defaulted(w: World, handle: string): Promise<void> {
  for (let moves = 0; moves < 4; moves++) {
    const from = w.stream.mark();
    const now = await clock(w, 0);
    await clock(w, deadlineOf(w.home, handle) - now + MINUTE);
    const e = await w.stream.next((x) => x.subject === handle && (x.kind === 'ask.defaulted' || x.kind === 'deadline.moved'), from, `${handle} taking its default or its deadline moving`);
    if (e.kind === 'ask.defaulted') return;
  }
  throw Error(`BLOCKED: ${handle} never took its default`);
}

export async function drawn(w: World): Promise<void> {
  const o = await callTool(w.agent, 'deep_show', showArgs({ doc: w.doc, document: sketch(), t: '0s', size: SIZE, include: ['issues'] }, await showSchema(w.agent)));
  const refused = o.isError || o.protocolError || (typeof o.value === 'object' && o.value !== null && o.value.outcome === 'refused');
  if (refused) throw Error(`BLOCKED: deep_show of ${w.doc} drew no revision (the hub's canvas core needs deep-show built): ${JSON.stringify(o.reply).slice(0, 1500)}`);
}

export async function untilBatch(w: World): Promise<void> {
  const now = await clock(w, 0);
  await clock(w, Math.floor(now / BATCH_EVERY) * BATCH_EVERY + BATCH_EVERY - now + MINUTE);
}
