import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const ADAPTERS_ENTRY = join(CHECKOUT, 'packages/adapters/dist/unchecked.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_)/;

export const FAKES = {
  paseo: { name: 'quillmere', facts: 'paseo.facts.json' },
  codex: { name: 'dorvanth', facts: 'codex.facts.json' },
  claude: { name: 'tessavoy', facts: 'claude-code.facts.json' },
};
const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

const shippedFacts = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8'));
const newestOf = (file) => shippedFacts(file).versions.at(-1);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };
const slug = (path) => path.replace(/[^A-Za-z0-9]/g, '-');
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }); // deadline: one poll's wait before the record is read again

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  for (const { name, facts } of Object.values(FAKES)) {
    writeFileSync(join(folder, `${name}.facts.json`), `${JSON.stringify({ ...shippedFacts(facts), agent: name }, null, 2)}\n`);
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
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0' }, null, 2)}\n`);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error('BLOCKED: <checkout>/packages/cli/dist/main.js is not built; run npm run build --workspaces');
  if (!existsSync(ADAPTERS_ENTRY)) throw Error('BLOCKED: <checkout>/packages/adapters/dist/unchecked.js is not built; run npm run build --workspaces');
  const home = realpathSync(mkdtempSync('/tmp/d1689p-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  const work = join(home, 'work');
  gitRepo(work, home);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_FACTS: factsFolder(home) });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const open = new Set();
  t.after(async () => {
    for (const sock of open) sock.destroy();
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(child.pid, 'SIGTERM');
      const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a hub that ignores SIGTERM for 30 s is killed so the lane ends
      await exited;
      clearTimeout(timer);
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 60_000).unref()), // deadline: a hub not ready in 60 s is BLOCKED, not waited on
  ]);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${stderr.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '<home>').slice(-1500)}`);
  child.stdout.resume();
  const { ulid } = await import(pathToFileURL(join(CHECKOUT, 'packages/hub/dist/wire.js')).href);
  return { home, root, work, env, ulid, open, socket: join(root, 'hub.sock') };
}

export const shown = (hub, value) => JSON.stringify(value ?? null).replaceAll(hub.home, '<home>').replaceAll(CHECKOUT, '<checkout>/').slice(0, 3000);

let lastSeq = 0n;
function hook(hub, agent, event, payload, { ackOnly = false } = {}) {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(lastSeq), id, pid: process.pid, ppid: process.ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    hub.open.add(sock);
    let got = '';
    let sent = false;
    let done = false;
    const finish = (value) => { if (done) return; done = true; clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => { sock.destroy(); finish({ ack: null, reply: null, timedOut: true }); }, 60_000); // deadline: a hook the hub never answers is read as no reply after 60 s
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      if (!sent && got.includes('\n')) { sent = true; sock.write(line); }
      const lines = got.split('\n').filter(Boolean);
      if (ackOnly && lines.length >= 2) { sock.destroy(); finish({ ack: parsed(lines[1]) ?? lines[1], reply: null }); }
    });
    sock.on('close', () => {
      hub.open.delete(sock);
      const lines = got.split('\n').filter(Boolean);
      finish({ ack: lines[1] === undefined ? null : parsed(lines[1]) ?? lines[1], reply: lines[2] === undefined ? null : parsed(lines[2]) ?? lines[2] });
    });
    sock.on('error', (error) => { clearTimeout(timer); if (!done) { done = true; reject(error); } });
  });
}

function emptyFile(path) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, '');
  return path;
}

export function paseoShaped(hub, agent, bind = `bind-${randomUUID().slice(0, 8)}`) {
  const id = randomUUID();
  const transcript = agent === 'paseo' ? undefined : emptyFile(join(hub.home, '.claude', 'projects', slug(hub.work), `${id}.jsonl`));
  const base = { session_id: id, cwd: hub.work, provider: 'copilot', paseo_agent: `agent-${id.slice(0, 8)}`, bind, ...(transcript ? { transcript_path: transcript } : {}) };
  const send = (event, extra = {}, options = {}) => hook(hub, agent, event, { hook_event_name: event, ...base, ...extra }, options);
  return {
    id, agent, bind,
    turnStarts: () => send('agent.turn.before', { turn_id: `turn-${id.slice(0, 8)}`, mode: 'https://agentclientprotocol.com/protocol/session-modes#agent' }),
    asksPermission: (options) => send('agent.permission.before', { turn_id: `turn-${id.slice(0, 8)}`, request_id: `perm-${id.slice(0, 8)}`, permission_kind: 'tool', tool_name: 'read', tool_input: { path: 'package.json' }, title: 'Read package.json' }, options),
  };
}

export function claudeShaped(hub, agent) {
  const id = randomUUID();
  const transcript = emptyFile(join(hub.home, '.claude', 'projects', slug(hub.work), `${id}.jsonl`));
  const send = (event, extra = {}) => hook(hub, agent, event, { session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, permission_mode: 'default', ...extra });
  return {
    id, agent,
    starts: () => send('SessionStart', { source: 'startup' }),
    prompts: (text, extra = {}) => send('UserPromptSubmit', { prompt: text, ...extra }),
    asksPermission: () => send('PermissionRequest', { tool_name: 'Read', tool_input: { file_path: join(hub.work, 'package.json') }, permission_suggestions: [] }),
  };
}

export function codexShaped(hub, agent) {
  const id = randomUUID();
  const now = new Date();
  const folder = agent === 'codex' ? join(hub.home, '.codex', 'sessions', ...now.toISOString().slice(0, 10).split('-')) : join(hub.home, '.claude', 'projects', slug(hub.work));
  const transcript = emptyFile(join(folder, `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`));
  const entry = (type, payload) => appendFileSync(transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
  entry('session_meta', { session_id: id, id, timestamp: now.toISOString(), cwd: hub.work, originator: 'codex_cli_rs', cli_version: newestOf('codex.facts.json'), source: 'cli' });
  const send = (event, extra = {}) => hook(hub, agent, event, { session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, model: 'gpt-5', permission_mode: 'default', ...extra });
  return {
    id, agent,
    starts: () => send('SessionStart', { source: 'startup' }),
    prompts: (text, extra = {}) => {
      const turn = randomUUID();
      entry('event_msg', { type: 'task_started', turn_id: turn });
      entry('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
      entry('event_msg', { type: 'user_message', message: text, images: [] });
      return send('UserPromptSubmit', { prompt: text, turn_id: turn, ...extra });
    },
  };
}

function control(hub, method, params) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    let finished = false;
    const finish = (value) => { if (finished) return; finished = true; clearTimeout(timer); sock.destroy(); resolve(value); };
    const timer = setTimeout(() => finish({ error: `no reply to ${method} within 30 s` }), 30_000); // deadline: a control call the hub never answers ends the wait for it
    sock.setEncoding('utf8');
    sock.on('error', () => finish({ error: `the hub refused the connection for ${method}` }));
    sock.on('close', () => finish({ error: `the hub closed the connection before it answered ${method}` }));
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parsed(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
        else if (step === 1 && typeof line.role === 'string') { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (line.id === 1 || 'error' in line) finish(line);
      }
    });
  });
}

export async function allEvents(hub) {
  const out = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    if (read.error !== undefined && !read.result) throw Error(`BLOCKED: events.read was refused: ${shown(hub, read)}`);
    const events = read.result?.events ?? [];
    if (!events.length) return out;
    out.push(...events);
    after = events.at(-1).log_pos;
  }
}

export async function untilRecorded(hub, find, ms) {
  const until = Date.now() + ms;
  for (;;) {
    const found = (await allEvents(hub)).find(find);
    if (found || Date.now() > until) return found;
    await pause(500);
  }
}

export const ofSession = (e, id) => e.session === id || e.session_id === id;
export const askFor = (id) => (e) => e.kind === 'ask.created' && ofSession(e, id);
export const tokenReading = (id, holder) => (e) => e.kind === 'session.reading' && ofSession(e, id) && String(e.data?.reading ?? '').includes(`named the bind token session ${holder} holds`);
export const anyTokenReading = (id) => (e) => e.kind === 'session.reading' && ofSession(e, id) && String(e.data?.reading ?? '').includes('named the bind token');
export const promptOf = (text) => (e) => e.kind === 'user.ask' && e.data?.text === text;
