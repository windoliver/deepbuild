import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));

export const FAKES = { velmorrow: 'codex.facts.json', tarnquill: 'claude-code.facts.json', brisvane: 'pi.facts.json' };
export const HEAVY = 'cargo test --workspace';
const HEAVY_ENTRY = { name: 'cargo test', kinds: [], form: `deep lease -- ${HEAVY}` };

const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PASEO_|PI_|GROK_)/;

const shippedFacts = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8'));
const newestOf = (file) => shippedFacts(file).versions.at(-1);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };
const slug = (path) => path.replace(/[^A-Za-z0-9]/g, '-');

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  for (const [fake, file] of Object.entries(FAKES)) {
    writeFileSync(join(folder, `${fake}.facts.json`), `${JSON.stringify({ ...shippedFacts(file), agent: fake }, null, 2)}\n`);
    writeFileSync(join(folder, `${fake}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${fake}.parts.mjs`)).href)};\n`);
  }
  return folder;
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
  const home = realpathSync(mkdtempSync('/tmp/d1689l-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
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
  return { home, root, env, ulid, socket: join(root, 'hub.sock'), spool: join(root, 'spool') };
}

export const shown = (hub, value) => JSON.stringify(value ?? null).replaceAll(hub.home, '<home>').replaceAll(CHECKOUT, '<checkout>/').slice(0, 3000);

function emptyFile(path) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, '');
  return path;
}

let lastSeq = 0n;
function requestLine(hub, s, event, payload, extra = {}) {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  return { v: 1, agent: s.agent, event, seq: String(lastSeq), id: hub.ulid(Date.now()), pid: process.pid, ppid: process.pid, matched: [], payload, ...extra };
}

function sent(hub, request) {
  const line = `${JSON.stringify(request)}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let got = '';
    let wrote = false;
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, reply: null, timedOut: true }); }, 60_000); // deadline: a hook the hub never answers ends as timed out
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      if (!wrote && got.includes('\n')) { wrote = true; sock.write(line); }
    });
    sock.on('close', () => {
      clearTimeout(timer);
      const lines = got.split('\n').filter(Boolean);
      resolve({ ack: lines[1] === undefined ? null : parsed(lines[1]) ?? lines[1], reply: lines[2] === undefined ? null : parsed(lines[2]) ?? lines[2] });
    });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

const refusedBy = (said) => (said.ack === null || said.ack?.error !== undefined ? said : undefined);

export async function startedLive(hub, s) {
  const said = await sent(hub, requestLine(hub, s, s.start, s.payload(s.start, { source: 'startup' })));
  return refusedBy(said);
}

export function lateHeavyLine(hub, s) {
  const call = s.call();
  const request = requestLine(hub, s, s.tool, s.payload(s.tool, { tool_name: s.shell, tool_input: { command: HEAVY }, tool_use_id: call }), { late: true, heavy: HEAVY_ENTRY });
  return { call, line: `${JSON.stringify(request)}\n` };
}

export function spooled(hub, lines) {
  mkdirSync(hub.spool, { recursive: true, mode: 0o700 });
  const staged = join(hub.home, `spool-${randomUUID()}.jsonl`);
  writeFileSync(staged, lines.join(''));
  renameSync(staged, join(hub.spool, 'spool.jsonl'));
}

function gitless(hub, id) {
  const cwd = join(hub.home, 'w', id.slice(0, 8));
  mkdirSync(cwd, { recursive: true });
  return cwd;
}

export function claudeShaped(hub, agent) {
  const id = randomUUID();
  const cwd = gitless(hub, id);
  const transcript = emptyFile(join(hub.home, '.claude', 'projects', slug(cwd), `${id}.jsonl`));
  return {
    id, agent, cwd, start: 'SessionStart', tool: 'PreToolUse', shell: 'Bash', call: () => `toolu_${randomUUID().slice(0, 8)}`,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...extra }),
  };
}

export function codexShaped(hub, agent) {
  const id = randomUUID();
  const cwd = gitless(hub, id);
  const now = new Date();
  const folder = agent === 'codex' ? join(hub.home, '.codex', 'sessions', ...now.toISOString().slice(0, 10).split('-')) : join(hub.home, '.claude', 'projects', slug(cwd));
  const transcript = emptyFile(join(folder, `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`));
  appendFileSync(transcript, `${JSON.stringify({ timestamp: now.toISOString(), type: 'session_meta', payload: { session_id: id, id, timestamp: now.toISOString(), cwd, originator: 'codex_cli_rs', cli_version: newestOf('codex.facts.json'), source: 'cli' } })}\n`);
  const turn = randomUUID();
  return {
    id, agent, cwd, start: 'SessionStart', tool: 'PreToolUse', shell: 'Bash', call: () => `call_${randomUUID().slice(0, 8)}`,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-5', permission_mode: 'default', ...(event === 'SessionStart' ? {} : { turn_id: turn }), ...extra }),
  };
}

export function piShaped(hub, agent) {
  const id = randomUUID();
  const cwd = gitless(hub, id);
  const transcript = emptyFile(join(hub.home, '.claude', 'projects', slug(cwd), `${id}.jsonl`));
  return {
    id, agent, cwd, start: 'session_start', tool: 'tool_call', shell: 'bash', call: () => `call_${randomUUID().slice(0, 8)}`,
    payload: (event, extra = {}) => ({ hook_event_name: event, session_id: id, cwd, transcript_path: transcript, agent_version: newestOf('pi.facts.json'), ...extra }),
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

export async function recorded(hub, find, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const found = (await allEvents(hub)).find(find);
    if (found || Date.now() > end) return found;
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: one poll interval; the loop ends at its own deadline
  }
}

export const unleasedOf = (s) => (e) => e.kind === 'session.reading' && e.data?.code === 'ran_unleased' && JSON.stringify(e).includes(s.id);
export const callOf = (call) => (e) => e.kind === 'tool.before' && e.data?.call === call;
