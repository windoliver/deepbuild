import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const STAND_IN = join(FIXTURES, 'agent.mjs');

export const FAKES = { pi: 'orvendale', claude: 'brenlowick' };
const MODEL_FACTS = { [FAKES.pi]: 'pi.facts.json', [FAKES.claude]: 'claude-code.facts.json' };

const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PASEO_|PI_)/;

const shippedFacts = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8'));
const newestOf = (file) => shippedFacts(file).versions.at(-1);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };
const slug = (path) => path.replace(/[^A-Za-z0-9]/g, '-');

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  for (const [name, file] of Object.entries(MODEL_FACTS)) {
    writeFileSync(join(folder, `${name}.facts.json`), `${JSON.stringify({ ...shippedFacts(file), agent: name }, null, 2)}\n`);
    writeFileSync(join(folder, `${name}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${name}.parts.mjs`)).href)};\n`);
  }
  return folder;
}

function gitRepo(dir, home) {
  mkdirSync(dir, { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'header.css'), '.header { color: black; }\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

async function stopChild(child, exited) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  process.kill(child.pid, 'SIGTERM');
  const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a child that ignores SIGTERM is killed, so teardown ends
  await exited;
  clearTimeout(timer);
}

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error('BLOCKED: <checkout>/packages/cli/dist/main.js is not built; run npm run build --workspaces');
  const home = realpathSync(mkdtempSync('/tmp/d1689r-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_FACTS: factsFolder(home) });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  t.after(async () => {
    await stopChild(child, exited);
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 60_000).unref()), // deadline: a hub that never says it is ready stops the test BLOCKED
  ]);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${stderr.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '<home>').slice(-1500)}`);
  child.stdout.resume();
  const { ulid } = await import(pathToFileURL(join(CHECKOUT, 'packages/hub/dist/wire.js')).href);
  return { home, root, env, ulid, socket: join(root, 'hub.sock') };
}

export const shown = (hub, value) => JSON.stringify(value ?? null).replaceAll(hub.home, '<home>').replaceAll(CHECKOUT, '<checkout>/').slice(0, 3000);

function emptyFile(path) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, '');
  return path;
}

let lastSeq = 0n;
function hook(hub, agent, ppid, event, payload) {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(lastSeq), id: hub.ulid(Date.now()), pid: ppid, ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let got = '';
    let sent = false;
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, reply: null, timedOut: true }); }, 60_000); // deadline: a hook the hub never answers ends as timed out
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      if (!sent && got.includes('\n')) { sent = true; sock.write(line); }
    });
    sock.on('close', () => {
      clearTimeout(timer);
      const lines = got.split('\n').filter(Boolean);
      resolve({ ack: lines[1] === undefined ? null : parsed(lines[1]) ?? lines[1], reply: lines[2] === undefined ? null : parsed(lines[2]) ?? lines[2] });
    });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

function workOf(hub, id) {
  const work = join(hub.home, 'w', id.slice(0, 8));
  gitRepo(work, hub.home);
  return work;
}

export function piShaped(hub, agent) {
  const id = randomUUID();
  const cwd = workOf(hub, id);
  const folder = agent === 'pi' ? join(hub.home, '.pi', 'agent', 'sessions', slug(cwd)) : join(hub.home, '.claude', 'projects', slug(cwd));
  const transcript = emptyFile(join(folder, `${new Date().toISOString().replace(/[:.]/g, '-')}_${id}.jsonl`));
  return {
    id, agent, cwd, start: 'session_start', end: 'session_shutdown',
    payload: (event, extra = {}) => ({ hook_event_name: event, session_id: id, cwd, transcript_path: transcript, agent_version: newestOf('pi.facts.json'), ...extra }),
  };
}

export function claudeShaped(hub, agent) {
  const id = randomUUID();
  const cwd = workOf(hub, id);
  const transcript = emptyFile(join(hub.home, '.claude', 'projects', slug(cwd), `${id}.jsonl`));
  return {
    id, agent, cwd, start: 'SessionStart', end: 'SessionEnd',
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...extra }),
  };
}

async function standIn(t, hub, cwd) {
  const child = spawn(process.execPath, [STAND_IN, hub.socket, cwd], { cwd, env: hub.env, stdio: ['pipe', 'pipe', 'ignore'] });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const pending = new Map();
  let n = 0;
  let buffer = '';
  child.stdin.on('error', () => undefined);
  child.stdout.setEncoding('utf8').on('data', (d) => {
    buffer += d;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = parsed(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      if (typeof line?.n !== 'number') continue;
      const done = pending.get(line.n);
      pending.delete(line.n);
      done?.(line);
    }
  });
  child.once('exit', () => { for (const done of [...pending.values()]) done({ failed: 'the agent stand-in exited' }); pending.clear(); });
  t.after(() => stopChild(child, exited));
  const send = (command, ms) => new Promise((resolve) => {
    const k = ++n;
    const timer = setTimeout(() => { pending.delete(k); resolve({ failed: `no reply within ${ms} ms` }); }, ms); // deadline: a call the hub never answers ends the wait for it
    pending.set(k, (line) => { clearTimeout(timer); resolve(line); });
    child.stdin.write(`${JSON.stringify({ n: k, ...command })}\n`);
  });
  return {
    pid: child.pid,
    open: () => send({ op: 'open' }, 30_000),
    close: (conn) => send({ op: 'close', conn }, 30_000),
  };
}

function cliSocket(hub, method, params, onLine) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  const sock = net.connect(hub.socket);
  let buffer = '';
  let step = 0;
  sock.setEncoding('utf8');
  sock.on('error', () => onLine(undefined));
  sock.on('close', () => onLine(undefined));
  sock.on('data', (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = parsed(buffer.slice(0, i)) ?? {};
      buffer = buffer.slice(i + 1);
      if (step === 0) {
        step = 1;
        sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
      } else if (step === 1 && typeof line.role === 'string') {
        step = 2;
        sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
      } else onLine(line);
    }
  });
  return sock;
}

function control(hub, method, params) {
  return new Promise((resolve) => {
    let finished = false;
    const finish = (value) => { if (finished) return; finished = true; clearTimeout(timer); sock.destroy(); resolve(value); };
    const sock = cliSocket(hub, method, params, (line) => {
      if (line === undefined) finish({ error: `the hub closed the connection before it answered ${method}` });
      else if (line.id === 1 || 'error' in line) finish(line);
    });
    const timer = setTimeout(() => finish({ error: `no reply to ${method} within 30 s` }), 30_000); // deadline: a control call the hub never answers ends the wait for it
  });
}

async function allEvents(hub) {
  const out = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    if (!Array.isArray(read.result?.events)) throw Error(`BLOCKED: the hub did not answer events.read: ${shown(hub, read)}`);
    const events = read.result.events;
    if (!events.length) return out;
    out.push(...events);
    after = events.at(-1).log_pos;
  }
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); // deadline: one poll interval; each loop ends at its own deadline

async function recorded(hub, find, ms, atLeast = 1) {
  const end = Date.now() + ms;
  for (;;) {
    const found = (await allEvents(hub)).filter(find);
    if (found.length >= atLeast || Date.now() > end) return found;
    await pause(250);
  }
}

async function bindsWithin(agent, s, ms, want) {
  const until = Date.now() + ms;
  const roles = [];
  for (;;) {
    const opened = await agent.open();
    roles.push(opened.role ?? opened.failed);
    if (opened.conn !== undefined) await agent.close(opened.conn);
    const bound = opened.role === `mcp:${s.id}`;
    if (bound === want || Date.now() > until) return { bound, roles: roles.slice(-3) };
    await pause(250);
  }
}

const refusedBy = (said) => (said.ack === null || said.ack?.error !== undefined ? said : undefined);
const ofSession = (s, kind) => (e) => e.kind === kind && JSON.stringify(e).includes(s.id);

export async function endedThenStartedAgain(t, hub, s) {
  const agent = await standIn(t, hub, s.cwd);
  const first = await hook(hub, s.agent, agent.pid, s.start, s.payload(s.start, { source: 'startup' }));
  if (refusedBy(first)) throw Error(`BLOCKED: the hub refused ${s.agent}'s ${s.start}: ${shown(hub, first)}`);
  const before = await bindsWithin(agent, s, 30_000, true);
  if (!before.bound) throw Error(`BLOCKED: ${s.agent}'s stand-in, the process its hooks name, never bound to session ${s.id} as its deep tools within 30 s of its start: ${shown(hub, before)}`);
  const ended = await hook(hub, s.agent, agent.pid, s.end, s.payload(s.end, { reason: 'other' }));
  if (refusedBy(ended)) throw Error(`BLOCKED: the hub refused ${s.agent}'s ${s.end}: ${shown(hub, ended)}`);
  if (!(await recorded(hub, ofSession(s, 'session.end'), 15_000)).length) throw Error(`BLOCKED: ${s.agent}'s ${s.end} was not recorded as a session.end within 15 s`);
  const afterEnd = await bindsWithin(agent, s, 15_000, false);
  if (afterEnd.bound) throw Error(`BLOCKED: ${s.agent}'s session ${s.id} still bound its process's deep tools 15 s after its session.end, so the hub never ended it: ${shown(hub, afterEnd)}`);
  const again = await hook(hub, s.agent, agent.pid, s.start, s.payload(s.start, { source: 'resume' }));
  if (refusedBy(again)) throw Error(`BLOCKED: the hub refused ${s.agent}'s second ${s.start}: ${shown(hub, again)}`);
  const starts = await recorded(hub, ofSession(s, 'session.start'), 15_000, 2);
  const afterStart = await bindsWithin(agent, s, 15_000, true);
  return { agent: s.agent, session: s.id, starts: starts.length, reopened: afterStart.bound, roles: afterStart.roles };
}
