import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, homedir, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const TEST_CORE = fileURLToPath(new URL('./test-core.mjs', import.meta.url));
export const EVENT_KIND = 'helper.crashed';
export const DEADLINE_ENV = 'DEEP_HUB_TEST_CANVAS_DEADLINE_MS';
export const DECODE_ENV = 'DEEP_HUB_TEST_DECODE';
export const TEST_LIMIT = { timeout: 10 * 60_000 };
const BOUNDARY = fileURLToPath(new URL('./canvas-boundary.mjs', import.meta.url));
const AGENT = fileURLToPath(new URL('./agent.mjs', import.meta.url));
const ANSWER_BOUND_MS = 60_000;
const EVENT_BOUND_MS = 15_000;
const HUB_READY_BOUND_MS = 120_000;
const NEVER_CAME = Symbol('never came');

export const blocked = (text) => Error(`BLOCKED: ${text}`);
export const inconclusive = (text) => Error(`INCONCLUSIVE: ${text}; this is not a pass`);
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function bounded(promise, ms = ANSWER_BOUND_MS) {
  let timer;
  // deadline: turns an answer or an event that never comes into a result the test judges.
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(NEVER_CAME), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
export const came = (value) => value !== NEVER_CAME;

const DOCS = { boom: '01JB1803B00000000000000001', stall: '01JB1803S00000000000000001', secret: '01JB1803T00000000000000001', flood: '01JB1803F00000000000000001', plain: '01JB1803P00000000000000001' };
const KINDS = { boom: 'test.crash@1', stall: 'test.crash@1' };
export function figure(name) {
  const drawn = KINDS[name] ? { kind: KINDS[name], params: {} } : { kind: 'rect@1', params: { box: [0, 0, 60, 30], paint: { fill: { role: 'ink' } } } };
  return {
    doc: DOCS[name],
    document: { format: 1, profile: 'board', title: `${name} board`, description: `A fixture board holding one item named ${name}.`, size: [640, 360], items: { [name]: { id: name, name, order: 'a0', ...drawn, at: { pos: [40, 40, 0] } } } },
  };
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

async function stopByPid(child) {
  if (hasEnded(child) || !child.pid) return;
  const exit = new Promise((resolve) => child.once('exit', resolve));
  killByPid(child.pid, 'SIGTERM');
  // deadline: a hub that ignores SIGTERM for 15 s is killed, so no test leaves one behind.
  const timer = setTimeout(() => killByPid(child.pid, 'SIGKILL'), 15_000);
  await exit;
  clearTimeout(timer);
}

export function inProcessTable(pid) {
  const state = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
  return state !== '' && !state.startsWith('Z');
}

async function startHub(checkout, env, say) {
  const child = spawn(process.execPath, [join(checkout, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: checkout, env, stdio: ['ignore', 'pipe', 'pipe'] });
  process.once('exit', () => { if (!hasEnded(child)) killByPid(child.pid, 'SIGKILL'); });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (text) => { said = (said + text).slice(-4000); });
  const ready = new Promise((resolve) => {
    let first = '';
    child.stdout.setEncoding('utf8').on('data', (text) => {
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
  const seen = [];
  let watchers = [];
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
    if ('event' in line) {
      seen.push(line.event);
      watchers = watchers.filter(({ match, count, resolve }) => !(seen.filter(match).length >= count && (resolve(), true)));
      return undefined;
    }
    waiting.get(line.id)?.(line);
    return waiting.delete(line.id);
  });
  if (!came(await bounded(greeted))) throw blocked('the hub said no hello on its socket');
  socket.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
  if (await bounded(admitted) !== 'cli') throw blocked('the hub refused the control token of its own root');
  let ids = 0;
  const call = (method, params) => new Promise((resolve) => {
    if (socket.destroyed) return resolve({ closed: true });
    const id = `ac1803#${++ids}`;
    waiting.set(id, resolve);
    return socket.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
  });
  const reach = (match, count) => (seen.filter(match).length >= count ? Promise.resolve() : new Promise((resolve) => watchers.push({ match, count, resolve })));
  if ((await bounded(call('stream.subscribe', { after: 0 }))).result?.subscribed !== true) throw blocked('the hub gave no stream of its record');
  return { call, reach, close: () => socket.destroy() };
}

let hooksSent = 0;
class Session {
  #n = 0;
  #ids = 0;
  #told = new Map();
  #calls = new Map();
  #role;
  #seq = BigInt(Date.now()) * 1_000_000n;
  constructor(world, id, cwd) {
    Object.assign(this, { world, id, cwd, transcript: join(world.home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`) });
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, `${JSON.stringify({ type: 'user', sessionId: id, cwd, message: { role: 'user', content: 'start' } })}\n`);
    this.roled = new Promise((resolve) => { this.#role = resolve; });
    this.child = spawn(process.execPath, [AGENT], { cwd, env: childEnv(world.home, {}), stdio: ['pipe', 'pipe', 'inherit'] });
    this.child.stdin.on('error', () => undefined);
    this.child.on('exit', () => {
      for (const done of [...this.#told.values(), ...this.#calls.values()]) done({ closed: true });
      this.#role(null);
    });
    createInterface({ input: this.child.stdout }).on('line', (text) => {
      const said = JSON.parse(text);
      if (said.from === 'agent') { this.#told.get(said.n)?.(said); this.#told.delete(said.n); return; }
      if ('role' in said.line) { this.#role(said.line.role); return; }
      this.#calls.get(said.line.id)?.(said.line);
      this.#calls.delete(said.line.id);
    });
  }
  #tell(command) {
    const n = ++this.#n;
    return new Promise((resolve) => {
      this.#told.set(n, resolve);
      this.child.stdin.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
  async #hook(event, given) {
    const payload = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...given };
    const id = `01JB1803H${String(++hooksSent).padStart(17, '0')}`;
    const request = { v: 1, agent: 'claude-code', event, seq: String(this.#seq += 1000n), id, matched: [], payload };
    const answer = await bounded(this.#tell({ op: 'hook', socket: this.world.socket, request, cwd: this.cwd }));
    if (!came(answer) || !(answer.lines ?? []).some((line) => /"ack"/.test(line))) throw blocked(`the hub didn't acknowledge ${event} for session ${this.id}: ${this.world.say(JSON.stringify(came(answer) ? answer : null)).slice(0, 600)}`);
  }
  async begin() {
    await this.#hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    await this.#hook('UserPromptSubmit', { prompt: 'draw the board', prompt_id: `prompt-${this.id}` });
    await this.#hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `toolu_${this.id}` });
    await this.#tell({ op: 'line', socket: this.world.socket, cwd: this.cwd });
    const role = await bounded(this.roled);
    if (role !== `mcp:${this.id}`) throw blocked(`session ${this.id}'s own mcp connection was bound as ${came(role) ? JSON.stringify(role) : 'nothing'}, not as that session`);
  }
  show(name) {
    const { doc, document } = figure(name);
    const id = `${this.id}#${++this.#ids}`;
    const asked = new Promise((resolve) => {
      this.#calls.set(id, resolve);
      void this.#tell({ op: 'send', line: { v: 1, id, method: 'mcp.call', params: { tool: 'deep_show', arguments: { doc, document: JSON.stringify(document) } } } });
    });
    return judged(this.world, name, asked);
  }
  async stop() {
    if (hasEnded(this.child)) return;
    const exit = new Promise((resolve) => this.child.once('exit', resolve));
    this.child.stdin.end();
    if (!came(await bounded(exit, EVENT_BOUND_MS))) await stopByPid(this.child);
  }
}

async function judged(world, name, asked) {
  const from = performance.now();
  const loadAtStart = loadavg()[0];
  const answer = await bounded(asked);
  const ms = performance.now() - from;
  const loads = [loadAtStart, loadavg()[0]];
  if (!came(answer) || answer.closed) return { name, ms, loads, received: came(answer) ? 'no answer: the hub closed its socket' : `no answer in ${ANSWER_BOUND_MS / 1000} s` };
  const refusedReply = answer.result?.outcome === 'refused' || typeof answer.result?.code === 'string';
  const refusal = answer.error ?? (refusedReply ? answer.result : undefined);
  return { name, ms, loads, refusal, reply: refusal ? undefined : answer.result, received: world.say(JSON.stringify(refusal ?? answer.result)).slice(0, 1200) };
}

export async function openWorld(t, { program = TEST_CORE, checkout = CHECKOUT, env = {} } = {}) {
  const tmp = realpathSync(mkdtempSync('/tmp/dh1803-'));
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  const starts = join(tmp, 'starts');
  mkdirSync(home);
  const say = (text) => [[home, '~'], [tmp, '<tmp>'], [checkout, '<checkout>'], [homedir(), '~']].reduce((out, [folder, name]) => out.split(folder).join(name), String(text));
  const world = { tmp, home, socket: join(root, 'hub.sock'), say };
  const sessions = [];
  let hub;
  let line;
  world.start = async (running = program) => {
    hub = await startHub(checkout, childEnv(home, { NODE_OPTIONS: `--import=${BOUNDARY}`, AC1803_CHECKOUT: checkout, AC1803_PROGRAM: running, AC1803_STARTS: starts, ...env }), say);
    line = await controlLine(root);
  };
  world.stop = async () => {
    line?.close();
    if (hub) await stopByPid(hub);
  };
  world.hubRuns = () => !hasEnded(hub);
  world.call = (method, params) => line.call(method, params);
  world.started = (helper) => (existsSync(starts) ? readFileSync(starts, 'utf8').trim().split('\n').map((text) => JSON.parse(text)).filter((start) => start.helper === helper) : []);
  t.after(async () => {
    for (const session of sessions) await session.stop();
    await world.stop();
    for (const { pid } of [...world.started('canvas'), ...world.started('decode-worker')]) if (inProcessTable(pid)) killByPid(pid, 'SIGKILL');
    rmSync(tmp, { recursive: true, force: true });
  });
  await world.start();

  world.show = (name) => judged(world, name, line.call('canvas.show', figure(name)));
  world.revisions = (doc) => judged(world, doc, line.call('canvas.revisions', { doc }));
  world.decode = (path) => judged(world, path, line.call('test.decode', { path, out: join(tmp, 'frames') }));
  world.session = async (id) => {
    const cwd = join(home, `work-${id}`);
    mkdirSync(cwd);
    const session = new Session(world, id, cwd);
    sessions.push(session);
    await session.begin();
    return session;
  };
  world.events = async (match, count) => {
    await bounded(line.reach(match, count), EVENT_BOUND_MS);
    const held = [];
    for (let after = 0; ;) {
      const page = await bounded(line.call('events.read', { after, limit: 1000 }));
      if (!Array.isArray(page.result?.events)) throw blocked('the hub gave no page of its record');
      held.push(...page.result.events.filter(match));
      if (!page.result.events.length) return held;
      after = page.result.events.at(-1).log_pos;
    }
  };
  world.crashes = (count) => world.events((event) => event.kind === EVENT_KIND, count);
  world.evidence = (hash) => {
    const path = join(root, 'evidence', String(hash).slice(0, 2), String(hash).slice(2));
    assert.ok(existsSync(path), `the evidence store holds no file named by ${hash}`);
    return readFileSync(path);
  };
  return world;
}

export async function onlyCrash(world, call) {
  const events = await world.crashes(1);
  assert.equal(events.length, 1, `the record must hold one ${EVENT_KIND} event for ${call}; it holds ${events.length}${events.length ? `: ${events.map((event) => event.id).join(' and ')}` : `, so the ${EVENT_KIND} event is missing`}`);
  return events[0];
}

export function assertCanvasReproducer(world, event, item) {
  const bytes = world.evidence(event.data.call);
  assert.equal(sha256(bytes), event.data.call, 'the reproducer in the evidence store must be named by its own SHA-256');
  const reproducer = JSON.parse(bytes.toString('utf8'));
  assert.ok(reproducer.call?.document?.items?.[item], `the reproducer's call must hold the document with the item ${item}: ${world.say(bytes.toString('utf8')).slice(0, 600)}`);
  assert.ok(typeof reproducer.world === 'object' && reproducer.world !== null, `the reproducer must hold the world its call ran against: ${world.say(bytes.toString('utf8')).slice(0, 600)}`);
}

export function assertRefused(answer, code, ...named) {
  assert.ok(answer.refusal, `the show of ${answer.name} must be refused with ${code}; it received ${answer.received}`);
  assert.equal(answer.refusal.code, code, `the field code of the answer to the show of ${answer.name} must read ${code}; it received ${answer.received}`);
  for (const name of named) assert.ok(JSON.stringify(answer.refusal).includes(name), `the ${code} answer to the show of ${answer.name} must name ${name}; it received ${answer.received}`);
}

export const assertAnswered = (answer) => assert.ok(answer.reply, `the show of ${answer.name} must be answered by a fresh helper, not refused; it received ${answer.received}`);

export function assertStarts(world, count, because) {
  const pids = world.started('canvas').map((start) => start.pid);
  assert.equal(pids.length, count, `the hub must have started ${count} canvas core(s) ${because}; it started ${pids.length}: ${pids.join(', ')}`);
}

export function assertWithin(t, limitMs, answer) {
  const cores = availableParallelism();
  const text = `the show of ${answer.name} was answered in ${Math.round(answer.ms)} ms against ${limitMs} ms, at a one-minute load of ${answer.loads.map((load) => load.toFixed(1)).join(' to ')} on ${cores} cores`;
  t.diagnostic(text);
  if (answer.ms > limitMs && answer.loads.some((load) => load > cores)) throw inconclusive(text);
  assert.ok(answer.ms <= limitMs, text);
}
