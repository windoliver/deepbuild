import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const BOUNDARY = fileURLToPath(new URL('./canvas-boundary.mjs', import.meta.url));
const AGENT = fileURLToPath(new URL('./agent.mjs', import.meta.url));
const ANSWER_BOUND_MS = 15_000;
const HUB_READY_BOUND_MS = 120_000;
const NEVER_CAME = Symbol('never came');
export const DEADLINE_ENV = 'DEEP_HUB_TEST_CANVAS_DEADLINE_MS';
export const TEST_LIMIT = { timeout: 5 * 60_000 };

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
  #plans;
  #server;
  constructor(plans) {
    this.#plans = [...plans];
    this.#server = net.createServer((socket) => {
      const core = { pid: null, plan: null, socket, events: [], ended: new Promise((resolve) => socket.once('close', resolve)) };
      this.#sockets.add(socket);
      socket.on('error', () => undefined);
      createInterface({ input: socket }).on('line', (text) => {
        const event = JSON.parse(text);
        if (event.event === 'started') {
          core.pid = event.core;
          core.plan = this.#plans.shift() ?? { fault: 'none' };
          this.started.push(core);
          socket.write(`${JSON.stringify(core.plan)}\n`);
        }
        core.events.push(event);
        this.events.push(event);
        this.#waiters = this.#waiters.filter(({ match, resolve }) => !(match(event) && (resolve(event), true)));
      });
    });
  }
  listen(path) {
    return new Promise((resolve, reject) => this.#server.once('error', reject).listen(path, resolve));
  }
  seen(match) {
    const past = this.events.find(match);
    return past ? Promise.resolve(past) : new Promise((resolve) => this.#waiters.push({ match, resolve }));
  }
  core(pid) {
    return this.started.find((core) => core.pid === pid);
  }
  release(pid) {
    this.core(pid)?.socket.write(`${JSON.stringify({ release: true })}\n`);
  }
  reads() {
    return this.events.filter((event) => event.event === 'read');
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

export function inProcessTable(pid) {
  const state = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
  return state !== '' && !state.startsWith('Z');
}

async function startHub(home, env, say) {
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: CHECKOUT, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'] });
  process.once('exit', () => { if (!hasEnded(child)) killByPid(child.pid, 'SIGKILL'); });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (text) => { said = (said + text).slice(-4000); });
  const ready = new Promise((resolve) => {
    let first = '';
    child.stdout.setEncoding('utf8').on('data', (text) => {
      said = (said + text).slice(-4000);
      first += text;
      if (!first.includes('\n')) return;
      try { resolve(JSON.parse(first.split('\n')[0]).ready === true); } catch { resolve(false); }
    });
    child.once('exit', () => resolve(false));
    child.once('error', () => resolve(false));
  });
  if (await bounded(ready, HUB_READY_BOUND_MS) !== true) {
    await stopByPid(child);
    throw blocked(`the hub didn't start (it needs packages/*/dist and a deep-hook under <checkout>/target): ${say(said).slice(0, 2000)}`);
  }
  return child;
}

async function controlLine(root) {
  const token = readFileSync(join(root, 'control.token'), 'utf8').trim();
  const socket = net.connect(join(root, 'hub.sock'));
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
  socket.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
  if (await bounded(admitted) !== 'cli') throw blocked('the hub refused the control token of its own root');
  let ids = 0;
  const call = (method, params) => new Promise((resolve) => {
    if (socket.destroyed) return resolve({ closed: true });
    const id = `ac3927#${++ids}`;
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
    const roled = new Promise((resolve) => { this.#role = resolve; });
    this.roled = roled;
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
    const request = { v: 1, agent: 'claude-code', event, seq: String(this.#seq += 1000n), id: ulid(), matched: [], payload };
    const answer = await bounded(this.#tell({ op: 'hook', socket: this.world.socket, request, cwd: this.cwd }));
    if (!came(answer) || !(answer.lines ?? []).some((line) => /"ack"/.test(line))) throw blocked(`the hub didn't acknowledge ${event} for session ${this.id}: ${this.world.say(JSON.stringify(came(answer) ? answer : `no answer in ${boundText}`)).slice(0, 600)} ${this.world.say(this.stderr)}`);
  }
  async begin() {
    await this.hook('SessionStart');
    await this.hook('UserPromptSubmit');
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
    const document = { format: 1, profile: 'figure', title, description: `revision ${title} of a test figure` };
    return this.call('mcp.call', { tool: 'deep_show', arguments: { doc, document: JSON.stringify(document) } }).then((answer) => ({ ...answer, title }));
  }
  async stop() {
    if (hasEnded(this.child)) return;
    const exit = new Promise((resolve) => this.child.once('exit', resolve));
    this.child.stdin.end();
    if (!came(await bounded(exit))) await stopByPid(this.child, 'SIGKILL');
  }
}

export async function openWorld(t, { plans = [], env = {} } = {}) {
  const tmp = realpathSync(mkdtempSync('/tmp/dh3927-'));
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  const say = (text) => [[home, '~'], [tmp, '<tmp>'], [CHECKOUT, '<checkout>'], [homedir(), '~']].reduce((out, [folder, name]) => out.split(folder).join(name), String(text));
  mkdirSync(home);
  const cores = new CoreReports(plans);
  const sessions = [];
  let hub;
  let line;
  t.after(async () => {
    line?.close();
    for (const session of sessions) await session.stop();
    if (hub) await stopByPid(hub);
    for (const core of cores.started) if (inProcessTable(core.pid)) killByPid(core.pid, 'SIGKILL');
    cores.close();
    rmSync(tmp, { recursive: true, force: true });
  });
  await cores.listen(join(tmp, 'report.sock'));
  hub = await startHub(home, { NODE_OPTIONS: `--import=${BOUNDARY}`, AC3927_REPORT: join(tmp, 'report.sock'), ...env }, say);
  line = await controlLine(root);
  const world = { cores, home, socket: join(root, 'hub.sock'), say };

  world.ask = (doc) => {
    const from = performance.now();
    return line.call('canvas.revisions', { doc }).then((answer) => ({ ...answer, ms: performance.now() - from }));
  };
  world.answerTo = async (doc, asked = world.ask(doc)) => {
    const answer = await bounded(asked);
    if (!came(answer) || answer.closed) return { doc, received: came(answer) ? 'no answer: the hub closed its socket' : `no answer in ${boundText}` };
    if (answer.error) return { doc, refusal: answer.error, ms: answer.ms, received: `the refusal ${say(JSON.stringify(answer.error))}` };
    const madeFor = answer.result?.made_for;
    return { doc, reply: answer.result, ms: answer.ms, received: madeFor === doc ? 'its own reply' : `the reply made for call ${madeFor}` };
  };
  world.ownReplies = async (docs) => {
    for (const doc of docs) {
      const answer = await world.answerTo(doc);
      assert.ok(isOwnReply(answer), `call ${doc}, made alone on a core with no fault so far, must get its own reply; it received ${answer.received}`);
    }
  };
  world.session = async (id) => {
    const cwd = join(home, `work-${id.slice(-1)}`);
    mkdirSync(cwd, { recursive: true });
    const session = new Session(world, id, realpathSync(cwd));
    sessions.push(session);
    await session.begin();
    return session;
  };
  return world;
}

export const isOwnReply = (answer) => answer.reply !== undefined && answer.reply.made_for === answer.doc;

export function shown(answer) {
  if (!came(answer)) return { ...answer, received: `no answer in ${boundText}` };
  if (answer.closed) return { ...answer, received: 'no answer: the connection closed' };
  if (answer.error) return { ...answer, received: `the refusal ${JSON.stringify(answer.error).slice(0, 600)}` };
  const madeFor = answer.result?.made_for;
  return { ...answer, received: madeFor === answer.title ? 'its own reply' : `the reply ${JSON.stringify(answer.result).slice(0, 600)}` };
}
export const isOwnShow = (answer) => answer.result?.made_for === answer.title && typeof answer.result?.core === 'number';
export const namesSuperseded = (answer) => /"superseded_by"/.test(JSON.stringify(answer.result ?? answer.error ?? null));
export const namesHelperTimeout = (answer) => /(?<![0-9A-Za-z_])helper_timeout(?![0-9A-Za-z_])/.test(JSON.stringify(answer.refusal ?? answer.reply ?? null));

export function faultOf(world, event, what) {
  const fault = world.cores.events.find((seen) => seen.event === event);
  assert.ok(fault, `no test core ${what}, so its fault never ran and this test proves nothing: the test cores reported ${JSON.stringify(world.cores.events.map((seen) => `${seen.core} ${seen.event}${seen.title ? ` ${seen.title}` : ''}`))}`);
  return fault;
}
