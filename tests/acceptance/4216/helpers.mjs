import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const BOUNDARY = fileURLToPath(new URL('./canvas-boundary.mjs', import.meta.url));
const PLANT = fileURLToPath(new URL('./plant-arrival-world.mjs', import.meta.url));
const AGENT = fileURLToPath(new URL('./agent.mjs', import.meta.url));
const ANSWER_BOUND_MS = 15_000;
const HUB_READY_BOUND_MS = 120_000;
const NEVER_CAME = Symbol('never came');
export const PLANT_LAID = 'ac4216: the planted Canvas, which plays each call in the world of its arrival, is laid';
export const TEST_LIMIT = { timeout: 10 * 60_000 };

export const blocked = (text) => Error(`BLOCKED: ${text}`);

export function bounded(promise, ms = ANSWER_BOUND_MS) {
  let timer;
  // deadline: turns an answer or an event that never comes into a result the test judges.
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(NEVER_CAME), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
export const came = (value) => value !== NEVER_CAME;
export const boundText = `${ANSWER_BOUND_MS / 1000} s`;

class CoreReports {
  started = [];
  events = [];
  #waiters = [];
  #sockets = new Set();
  #server;
  #stamp;
  constructor(stamp) {
    this.#stamp = stamp;
    this.#server = net.createServer((socket) => {
      this.#sockets.add(socket);
      socket.on('error', () => undefined);
      createInterface({ input: socket }).on('line', (text) => {
        const event = { ...JSON.parse(text), at: this.#stamp() };
        if (event.event === 'started') this.started.push({ pid: event.core, socket });
        this.events.push(event);
        this.#waiters = this.#waiters.filter(({ match, resolve }) => !(match(event) && (resolve(event), true)));
      });
    });
  }
  listen(path) {
    return new Promise((resolve, reject) => this.#server.once('error', reject).listen(path, resolve));
  }
  seen(match, from = 0) {
    const past = this.events.slice(from).find(match);
    return past ? Promise.resolve(past) : new Promise((resolve) => this.#waiters.push({ match, resolve }));
  }
  order(line) {
    const core = this.started.at(-1);
    if (!core) return false;
    core.socket.write(`${JSON.stringify(line)}\n`);
    return true;
  }
  close() {
    for (const socket of this.#sockets) socket.destroy();
    this.#server.close();
  }
}

function childEnv(home, extra) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(?:DEEP_|XDG_|TMUX|CLAUDE|CODEX|NODE_OPTIONS$|NODE_TEST_CONTEXT$)/.test(key)) continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

const hasEnded = (child) => child.exitCode !== null || child.signalCode !== null;
const killByPid = (pid, signal) => { try { process.kill(pid, signal); } catch {} };

async function stopByPid(child, signal = 'SIGTERM') {
  if (hasEnded(child) || !child.pid) return;
  const exit = new Promise((resolve) => child.once('exit', resolve));
  killByPid(child.pid, signal);
  // deadline: a child that ignores SIGTERM for 15 s is killed, so no test leaves one behind.
  const timer = setTimeout(() => killByPid(child.pid, 'SIGKILL'), 15_000);
  await exit;
  clearTimeout(timer);
}

function inProcessTable(pid) {
  const state = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
  return state !== '' && !state.startsWith('Z');
}

async function startHub(home, env, say) {
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: CHECKOUT, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'] });
  process.once('exit', () => { if (!hasEnded(child)) killByPid(child.pid, 'SIGKILL'); });
  const hub = { child, said: '', planted: false };
  child.stderr.setEncoding('utf8').on('data', (text) => {
    hub.said = (hub.said + text).slice(-4000);
    if (hub.said.includes(PLANT_LAID)) hub.planted = true;
  });
  const ready = new Promise((resolve) => {
    let first = '';
    child.stdout.setEncoding('utf8').on('data', (text) => {
      hub.said = (hub.said + text).slice(-4000);
      first += text;
      if (!first.includes('\n')) return;
      try { resolve(JSON.parse(first.split('\n')[0]).ready === true); } catch { resolve(false); }
    });
    child.once('exit', () => resolve(false));
    child.once('error', () => resolve(false));
  });
  if (await bounded(ready, HUB_READY_BOUND_MS) !== true) {
    await stopByPid(child);
    throw blocked(`the hub didn't start (it needs packages/*/dist and a deep-hook under <checkout>/target): ${say(hub.said).slice(0, 2000)}`);
  }
  return hub;
}

async function hubLine(socketPath, role, token) {
  const socket = net.connect(socketPath);
  const waiting = new Map();
  let greet;
  let admit;
  const greeted = new Promise((resolve) => { greet = resolve; });
  const admitted = new Promise((resolve) => { admit = resolve; });
  socket.on('error', () => undefined);
  socket.on('close', () => {
    greet(null);
    admit(null);
    for (const answer of waiting.values()) answer({ closed: true });
    waiting.clear();
  });
  createInterface({ input: socket }).on('line', (text) => {
    const line = JSON.parse(text);
    if ('hello' in line) return greet(line);
    if ('role' in line) return admit(line.role);
    waiting.get(line.id)?.(line);
    return waiting.delete(line.id);
  });
  if (!came(await bounded(greeted))) throw blocked('the hub said no hello on its socket');
  socket.write(`${JSON.stringify({ v: 1, hello: role, token })}\n`);
  const admittedAs = await bounded(admitted);
  if (admittedAs !== role) throw blocked(`the hub didn't admit its own ${role} token as ${role}: ${came(admittedAs) ? JSON.stringify(admittedAs) : `nothing in ${boundText}`}`);
  let ids = 0;
  const call = (method, params) => new Promise((resolve) => {
    if (socket.destroyed) return resolve({ closed: true });
    const id = `ac4216-${role}#${++ids}`;
    waiting.set(id, resolve);
    return socket.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
  });
  return { call, close: () => socket.destroy() };
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let minted = 0;
function ulid(at = Date.now()) {
  let text = '';
  let value = (BigInt(at) << 80n) | (BigInt(process.pid) << 32n) | BigInt(++minted);
  for (let i = 0; i < 26; i++) { text = CROCKFORD[Number(value & 31n)] + text; value >>= 5n; }
  return text;
}

export const figure = (title) => ({ format: 1, profile: 'figure', title, description: `revision ${title} of a test figure` });

class Session {
  #n = 0;
  #ids = 0;
  #told = new Map();
  #calls = new Map();
  #role;
  #seq = BigInt(Date.now()) * 1_000_000n;
  stderr = '';
  constructor(world, id, cwd) {
    this.world = world;
    this.id = id;
    this.cwd = cwd;
    this.transcript = join(world.home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, `${JSON.stringify({ type: 'user', sessionId: id, cwd, message: { role: 'user', content: 'start' } })}\n`);
    this.roled = new Promise((resolve) => { this.#role = resolve; });
    this.child = spawn(process.execPath, [AGENT], { cwd, env: childEnv(world.home, {}), stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdin.on('error', () => undefined);
    this.child.stderr.setEncoding('utf8').on('data', (text) => { this.stderr = (this.stderr + text).slice(-2000); });
    this.child.on('exit', () => {
      for (const done of this.#told.values()) done({ failed: 'the agent stand-in exited' });
      for (const done of this.#calls.values()) done({ closed: true });
      this.#role(null);
    });
    createInterface({ input: this.child.stdout }).on('line', (text) => {
      let said;
      try { said = JSON.parse(text); } catch { return; }
      if (said.from === 'agent') { this.#told.get(said.n)?.(said); this.#told.delete(said.n); return; }
      const line = said.line ?? {};
      if ('role' in line) { this.#role(line.role); return; }
      if (line.id === undefined || line.id === null) return;
      this.#calls.get(line.id)?.(line);
      this.#calls.delete(line.id);
    });
  }
  #tell(command) {
    const n = ++this.#n;
    return new Promise((resolve) => {
      this.#told.set(n, resolve);
      this.child.stdin.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
  async hook(event) {
    const payload = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default' };
    if (event === 'SessionStart') Object.assign(payload, { source: 'startup', model: 'claude-haiku-5-5' });
    if (event === 'UserPromptSubmit') Object.assign(payload, { prompt: 'draw the figure', prompt_id: `prompt-${ulid()}` });
    if (event === 'PreToolUse') Object.assign(payload, { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `toolu_${ulid()}` });
    if (event === 'SessionEnd') Object.assign(payload, { reason: 'other' });
    const request = { v: 1, agent: 'claude-code', event, seq: String(this.#seq += 1000n), id: ulid(), matched: [], payload };
    const answer = await bounded(this.#tell({ op: 'hook', socket: this.world.socket, request, cwd: this.cwd }));
    if (!came(answer) || !(answer.lines ?? []).some((line) => /"ack"/.test(line))) throw blocked(`the hub didn't acknowledge ${event} for session ${this.id}: ${this.world.say(JSON.stringify(came(answer) ? answer : `no answer in ${boundText}`)).slice(0, 600)} ${this.world.say(this.stderr)}`);
  }
  async begin(withLine) {
    await this.hook('SessionStart');
    await this.hook('UserPromptSubmit');
    if (!withLine) return;
    await this.hook('PreToolUse');
    await this.#tell({ op: 'line', socket: this.world.socket, cwd: this.cwd });
    const role = await bounded(this.roled);
    if (role !== `mcp:${this.id}`) throw blocked(`session ${this.id}'s own mcp connection was bound as ${came(role) ? JSON.stringify(role) : `nothing in ${boundText}`}, not as that session: ${this.world.say(this.stderr)}`);
  }
  call(method, params) {
    const id = `${this.id.slice(-1)}#${++this.#ids}`;
    return new Promise((resolve) => {
      this.#calls.set(id, resolve);
      void this.#tell({ op: 'send', line: { v: 1, id, method, params } });
    });
  }
  show(doc, title) {
    this.world.held.docs.add(doc);
    return this.call('mcp.call', { tool: 'deep_show', arguments: { doc, document: JSON.stringify(figure(title)) } }).then((answer) => ({ ...answer, title }));
  }
  back(doc, rev) {
    this.world.held.docs.add(doc);
    return this.call('mcp.call', { tool: 'deep_show', arguments: { doc, rev } }).then((answer) => ({ ...answer, title: `render_back ${doc}` }));
  }
  async settle() {
    const answer = await bounded(this.call('mcp.call', { tool: 'deep_status', arguments: {} }));
    if (!came(answer) || answer.closed || answer.error) throw blocked(`session ${this.id}'s deep_status, sent to see the hub take its calls before it, got ${came(answer) ? this.world.say(JSON.stringify(answer)).slice(0, 600) : `no answer in ${boundText}`}`);
  }
  async stop() {
    if (hasEnded(this.child)) return;
    const exit = new Promise((resolve) => this.child.once('exit', resolve));
    this.child.stdin.end();
    if (!came(await bounded(exit))) await stopByPid(this.child, 'SIGKILL');
  }
}

export async function openWorld(t, { plant = false } = {}) {
  const tmp = realpathSync(mkdtempSync('/tmp/dh4216-'));
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  const say = (text) => [[home, '~'], [tmp, '<tmp>'], [CHECKOUT, '<checkout>'], [homedir(), '~']].reduce((out, [folder, name]) => out.split(folder).join(name), String(text));
  mkdirSync(home);
  const held = { docs: new Set(), sessions: new Set() };
  const cores = new CoreReports(() => ({ docs: [...held.docs], sessions: [...held.sessions] }));
  const sessions = [];
  const lines = [];
  let hub;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    for (const line of lines) line.close();
    for (const session of sessions) await session.stop();
    if (hub) await stopByPid(hub.child);
    for (const core of cores.started) if (inProcessTable(core.pid)) killByPid(core.pid, 'SIGKILL');
    cores.close();
    rmSync(tmp, { recursive: true, force: true });
  };
  t.after(close);
  await cores.listen(join(tmp, 'report.sock'));
  const imports = [BOUNDARY, ...(plant ? [PLANT] : [])].map((file) => `--import=${file}`).join(' ');
  hub = await startHub(home, { NODE_OPTIONS: imports, AC4216_REPORT: join(tmp, 'report.sock') }, say);
  const socket = join(root, 'hub.sock');
  const control = await hubLine(socket, 'cli', readFileSync(join(root, 'control.token'), 'utf8').trim());
  lines.push(control);
  const world = { cores, home, socket, say, held, close, hub };

  world.planted = () => hub.planted;
  world.app = async () => {
    const app = await hubLine(socket, 'app', readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim());
    lines.push(app);
    return app;
  };
  world.session = async (id, { line = true } = {}) => {
    const cwd = join(home, `work-${id.slice(-4)}`);
    mkdirSync(cwd, { recursive: true });
    const session = new Session(world, id, realpathSync(cwd));
    sessions.push(session);
    held.sessions.add(id);
    await session.begin(line);
    return session;
  };
  world.end = async (session) => {
    held.sessions.delete(session.id);
    await session.hook('SessionEnd');
  };
  world.showAsYou = (doc, title) => {
    held.docs.add(doc);
    return control.call('canvas.show', { doc, document: JSON.stringify(figure(title)) }).then((answer) => ({ ...answer, title }));
  };
  world.arm = async (hold) => {
    const from = cores.events.length;
    if (!cores.order({ hold })) throw blocked('no canvas core has started, so none can hold an answer');
    if (!came(await bounded(cores.seen((event) => event.event === 'armed' && event.hold === hold, from)))) throw blocked(`the test core never said it would hold ${hold}`);
    return from;
  };
  world.release = () => cores.order({ release: true });
  return world;
}

export function shown(answer) {
  if (!came(answer)) return { received: `no answer in ${boundText}` };
  if (answer.closed) return { ...answer, received: 'no answer: the connection closed' };
  if (answer.error) return { ...answer, received: `the refusal ${JSON.stringify(answer.error).slice(0, 600)}` };
  const madeFor = answer.result?.made_for;
  return { ...answer, received: madeFor === answer.title ? 'its own reply' : `the reply ${JSON.stringify(answer.result).slice(0, 600)}` };
}
export const isOwnShow = (answer) => came(answer) && answer.result?.made_for === answer.title && typeof answer.result?.core === 'number';

export const worldsOf = (events) => events.filter((event) => event.event === 'world');
export const readsOf = (events) => events.filter((event) => event.event === 'read');
export const sameWorld = (one, other) => JSON.stringify([[...one.docs].sort(), [...one.sessions].sort()]) === JSON.stringify([[...other.docs].sort(), [...other.sessions].sort()]);

export function transcript(events, names) {
  const name = (id) => names[id] ?? id;
  const out = [];
  for (const event of events) {
    if (event.event === 'world') out.push(`world: documents [${event.docs.map(name).join(', ')}], sessions [${event.sessions.map(name).join(', ')}]`);
    if (event.event === 'read') out.push(`call:  ${event.label} (${event.call} of document ${name(event.doc)}, lane ${name(event.lane) || 'the app'})`);
  }
  return out.join('\n');
}

export function drops(events, names = {}) {
  const name = (id) => names[id] ?? id;
  const last = { docs: new Map(), sessions: new Map() };
  const found = [];
  events.forEach((event, at) => {
    if (event.event !== 'world') return;
    const next = events.slice(at + 1).find((later) => later.event === 'read' || later.event === 'world');
    const call = next?.event === 'read' ? next : null;
    const lost = [];
    for (const kind of ['docs', 'sessions']) {
      const still = new Set(event.at[kind]);
      for (const [id, before] of last[kind]) if (!event[kind].includes(id) && still.has(id)) lost.push({ kind, id, before });
    }
    if (lost.length) {
      const what = lost.map(({ kind, id, before }) => `${kind === 'docs' ? 'document' : 'session'} ${name(id)}, which the world sent before ${before ? `call ${before.n}, ${before.label}` : 'no call'} held`).join('; ');
      found.push({ call, lost, text: `the world the hub sent the canvas core before ${call ? `call ${call.n}, ${call.label} (lane ${name(call.lane) || 'the app'})` : 'no call'} dropped ${what}, though the hub still held it` });
    }
    for (const kind of ['docs', 'sessions']) for (const id of event[kind]) last[kind].set(id, call);
  });
  return found;
}
