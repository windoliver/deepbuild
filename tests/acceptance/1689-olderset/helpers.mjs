import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
export const OLDER_SET = 'Runs the older set:';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const STAND_IN = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));

const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PASEO_|PI_)/;
const SHIPPED = ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json'];

export const shippedFacts = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8'));
const newestOf = (file) => shippedFacts(file).versions.at(-1);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };
const slug = (path) => path.replace(/[^A-Za-z0-9]/g, '-');
const bare = (handle) => String(handle).replace(/^[a-z]+:/, '');

export function withDaemonOnClaudeCodeOnly() {
  const { daemon } = shippedFacts('codex.facts.json');
  const { daemon: _dropped, ...codex } = shippedFacts('codex.facts.json');
  return { 'claude-code.facts.json': { ...shippedFacts('claude-code.facts.json'), daemon }, 'codex.facts.json': codex };
}

function factsFolder(home, changed) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of SHIPPED) {
    if (changed[file]) writeFileSync(join(folder, file), `${JSON.stringify(changed[file], null, 2)}\n`);
    else copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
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

export async function startHub(t, changed = {}) {
  if (!existsSync(CLI)) throw Error('BLOCKED: <checkout>/packages/cli/dist/main.js is not built; run npm run build --workspaces');
  const home = realpathSync(mkdtempSync('/tmp/d1689o-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_FACTS: factsFolder(home, changed) });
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
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(lastSeq), id, pid: ppid, ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let got = '';
    let sent = false;
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, reply: null, timedOut: true }); }, 150_000); // deadline: a hook the hub never answers ends as timed out, past any hold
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

const fire = (hub, s, ppid, event, extra = {}) => hook(hub, s.agent, ppid, event, s.payload(event, extra));

export function claudeShaped(hub, agent) {
  const id = randomUUID();
  const cwd = join(hub.home, 'w', id.slice(0, 8));
  gitRepo(cwd, hub.home);
  const transcript = emptyFile(join(hub.home, '.claude', 'projects', slug(cwd), `${id}.jsonl`));
  return { id, agent, cwd, payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...extra }) };
}

export function codexShaped(hub) {
  const id = randomUUID();
  const cwd = join(hub.home, 'w', id.slice(0, 8));
  gitRepo(cwd, hub.home);
  const now = new Date();
  const transcript = emptyFile(join(hub.home, '.codex', 'sessions', ...now.toISOString().slice(0, 10).split('-'), `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`));
  appendFileSync(transcript, `${JSON.stringify({ timestamp: now.toISOString(), type: 'session_meta', payload: { session_id: id, id, timestamp: now.toISOString(), cwd, originator: 'codex_cli_rs', cli_version: newestOf('codex.facts.json'), source: 'cli' } })}\n`);
  return { id, agent: 'codex', cwd, payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-5', permission_mode: 'default', ...extra }) };
}

function standIn(t, hub, cwd) {
  const child = spawn(process.execPath, [STAND_IN, hub.socket, cwd], { cwd, env: hub.env, stdio: ['pipe', 'pipe', 'ignore'] });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.stdin.on('error', () => undefined);
  child.stdout.resume();
  t.after(() => stopChild(child, exited));
  return child.pid;
}

export async function started(t, hub, s) {
  const ppid = standIn(t, hub, s.cwd);
  const said = await fire(hub, s, ppid, 'SessionStart', { source: 'startup' });
  const refused = said.ack === null || said.ack?.error !== undefined ? said : undefined;
  return { s, ppid, refused };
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

export async function allEvents(hub) {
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

async function recorded(hub, find, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const found = (await allEvents(hub)).find(find);
    if (found || Date.now() > end) return found;
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: one poll interval; the loop ends at its own deadline
  }
}

export async function syncLanded(hub, agents) {
  const name = `olderset-${randomUUID().slice(0, 8)}`;
  const proposed = await control(hub, 'agents.propose', { via: 'app', server: { name, transport: 'stdio', command: process.execPath, args: ['-e', 'process.exit(0)'] }, agents });
  const plan = proposed.result;
  if (typeof plan?.sync !== 'string' || typeof plan?.ask !== 'string') throw Error(`BLOCKED: agents.propose planned no sync for ${agents.join(', ')}: ${shown(hub, proposed)}`);
  const said = spawnSync(process.execPath, [CLI, 'inbox', 'answer', `ask:${bare(plan.ask)}`, 'apply'], { cwd: hub.home, env: hub.env, encoding: 'utf8', timeout: 120_000 });
  if (said.status !== 0) throw Error(`BLOCKED: deep inbox answer ask:${bare(plan.ask)} apply exited ${said.status}: ${shown(hub, said.stderr)}`);
  const sync = `sync:${bare(plan.sync)}`;
  const synced = await recorded(hub, (e) => e.kind === 'agents.synced' && e.data?.sync === sync, 60_000);
  if (!synced) {
    const page = await control(hub, 'agents.read', {});
    const entry = (Array.isArray(page.result?.syncs) ? page.result.syncs : []).find((s) => bare(String(s.id)) === bare(sync));
    throw Error(`BLOCKED: your apply of ${sync} was not recorded as agents.synced within 60 s; agents.read shows it as ${shown(hub, entry ?? page)}`);
  }
  return sync;
}

export const olderSetOf = (record, s) => record.filter((e) => e.kind === 'session.reading' && e.data?.code === 'older_set' && JSON.stringify(e).includes(s.id)).map((e) => e.data.reading);

export async function olderSetReading(hub, s, ms) {
  const found = await recorded(hub, (e) => olderSetOf([e], s).length > 0, ms);
  return found?.data?.reading;
}

export const plainText = (sync) => `${OLDER_SET} it started before ${sync} landed, and loads the new MCP servers and skills only once it starts again.`;
export const daemonText = (name, sync) => new RegExp(`^${OLDER_SET} ${name}'s daemon \\(pid \\d+(?:, started [^)]+)?\\) started before ${sync} landed, so this session loads the new MCP servers and skills only once it starts from a daemon started since\\.$`);
