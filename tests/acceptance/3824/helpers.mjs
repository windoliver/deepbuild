import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, homedir, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const BOUNDARY = fileURLToPath(new URL('./canvas-boundary.mjs', import.meta.url));
const PRESENTATION_LIMIT_MS = 2000;
const ANSWER_BOUND_MS = 15_000;
const HUB_READY_BOUND_MS = 120_000;
const NEVER_CAME = Symbol('never came');
export const TEST_LIMIT = { timeout: 5 * 60_000 };

const blocked = (text) => Error(`BLOCKED: ${text}`);
export const inconclusive = (text) => Error(`INCONCLUSIVE: ${text}; this is not a pass`);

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
      const core = { pid: null, plan: null, events: [], ended: new Promise((resolve) => socket.once('close', resolve)) };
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
  close() {
    for (const socket of this.#sockets) socket.destroy();
    this.#server.close();
  }
}

function hubEnv(home, extra) {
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

async function startHub(home, env, say) {
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: CHECKOUT, env: hubEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'] });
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
  const readings = [];
  let reached = [];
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
      if (line.event.kind === 'reading.recorded') readings.push(line.event);
      reached = reached.filter(({ count, resolve }) => !(readings.length >= count && (resolve(readings.length), true)));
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
    const id = `ac3824#${++ids}`;
    waiting.set(id, resolve);
    return socket.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
  });
  const readingsReach = (count) => (readings.length >= count ? Promise.resolve(readings.length) : new Promise((resolve) => reached.push({ count, resolve })));
  return { call, readingsReach, close: () => socket.destroy() };
}

export async function openWorld(t, plans) {
  const tmp = realpathSync(mkdtempSync('/tmp/dh3824-'));
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  const say = (text) => [[home, '~'], [tmp, '<tmp>'], [CHECKOUT, '<checkout>'], [homedir(), '~']].reduce((out, [folder, name]) => out.split(folder).join(name), String(text));
  mkdirSync(home);
  const cores = new CoreReports(plans);
  let hub;
  let line;
  t.after(async () => {
    line?.close();
    if (hub) await stopByPid(hub);
    for (const core of cores.started) if (inProcessTable(core.pid)) killByPid(core.pid, 'SIGKILL');
    cores.close();
    rmSync(tmp, { recursive: true, force: true });
  });
  await cores.listen(join(tmp, 'report.sock'));
  hub = await startHub(home, { NODE_OPTIONS: `--import=${BOUNDARY}`, AC3824_REPORT: join(tmp, 'report.sock') }, say);
  line = await controlLine(root);
  const subscribed = await bounded(line.call('stream.subscribe', { after: 0 }));
  if (!came(subscribed) || subscribed.result?.subscribed !== true) throw blocked(`the hub gave no stream of its record: ${say(JSON.stringify(subscribed))}`);

  const ask = (doc) => {
    const load = loadavg()[0];
    const from = performance.now();
    return line.call('canvas.revisions', { doc }).then((answer) => ({ ...answer, ms: performance.now() - from, loads: [load, loadavg()[0]] }));
  };
  const answerTo = async (doc, asked = ask(doc)) => {
    const answer = await bounded(asked);
    if (!came(answer) || answer.closed) return { doc, received: came(answer) ? 'no answer: the hub closed its socket' : `no answer in ${boundText}` };
    if (answer.error) return { doc, refusal: answer.error, ms: answer.ms, loads: answer.loads, received: `the refusal ${say(JSON.stringify(answer.error))}` };
    const madeFor = answer.result?.made_for;
    return { doc, reply: answer.result, ms: answer.ms, loads: answer.loads, received: madeFor === doc ? 'its own reply' : `the reply made for call ${madeFor}` };
  };
  const ownReplies = async (docs) => {
    const answers = [];
    for (const doc of docs) {
      const answer = await answerTo(doc);
      assert.ok(isOwnReply(answer), `call ${doc}, made alone on a core with no fault so far, must get its own reply; it received ${answer.received}`);
      answers.push(answer);
    }
    return answers;
  };
  const readingsInRecord = async () => {
    const held = [];
    for (let after = 0; ;) {
      const page = await bounded(line.call('events.read', { after, limit: 1000 }));
      if (!came(page) || !Array.isArray(page.result?.events)) throw blocked(`the hub gave no page of its record: ${say(JSON.stringify(came(page) ? page : null))}`);
      held.push(...page.result.events.filter((event) => event.kind === 'reading.recorded'));
      if (!page.result.events.length) return held;
      after = page.result.events.at(-1).log_pos;
    }
  };
  return { cores, ask, answerTo, ownReplies, readingsInRecord, readingsReach: line.readingsReach, say };
}

export const isOwnReply = (answer) => answer.reply !== undefined && answer.reply.made_for === answer.doc;
export const isExitedAsRetryable = (answer) => answer.refusal?.retryable === true && JSON.stringify(answer.refusal).includes('canvas_core_exited');

export function faultOf(world, event, what) {
  const fault = world.cores.events.find((seen) => seen.event === event);
  assert.ok(fault, `no test core ${what}, so its fault never ran and this test proves nothing: the test cores reported ${JSON.stringify(world.cores.events.map((seen) => `${seen.core} ${seen.event}${seen.doc ? ` ${seen.doc}` : ''}`))}`);
  return fault;
}

export function idsThatDiffer(carried, due) {
  return Object.entries(carried).filter(([name, value]) => JSON.stringify(value) !== JSON.stringify(due[name])).map(([, value]) => value);
}

function wordsOf(value) {
  if (Array.isArray(value)) return value.flatMap(wordsOf);
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(wordsOf);
  return value === null || value === undefined ? [] : [String(value)];
}

export function names(event, ids) {
  const text = wordsOf({ subject: event.subject, data: event.data }).join('\n');
  return ids.some((id) => new RegExp(`(?<![0-9A-Za-z])${(typeof id === 'object' ? JSON.stringify(id) : String(id)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9A-Za-z])`).test(text));
}

export function judgePresentationLimit(answer) {
  const cores = availableParallelism();
  const took = `${Math.round(answer.ms)} ms after it was made, at a one-minute load of ${answer.loads[0].toFixed(1)} at its start and ${answer.loads[1].toFixed(1)} at its end on ${cores} cores`;
  if (answer.ms <= PRESENTATION_LIMIT_MS) return { state: 'PASS', text: `the swallowed call was answered ${took}, within the ${PRESENTATION_LIMIT_MS / 1000} s presentation limit` };
  if (answer.loads.some((load) => load > cores)) return { state: 'INCONCLUSIVE', text: `the swallowed call was answered ${took}: over the ${PRESENTATION_LIMIT_MS / 1000} s presentation limit, on a machine whose load alone can miss it` };
  return { state: 'FAIL', text: `the swallowed call was answered ${took}: over the ${PRESENTATION_LIMIT_MS / 1000} s presentation limit` };
}
