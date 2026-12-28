import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PASEO_|PI_)/;

export const FAKES = {
  codexCopy: { name: 'tessoravin', facts: 'codex.facts.json' },
  claudeCopy: { name: 'morrowlane', facts: 'claude-code.facts.json' },
};

const shippedFacts = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8'));
const newestOf = (file) => shippedFacts(file).versions.at(-1);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };
const slug = (path) => path.replace(/[^A-Za-z0-9]/g, '-');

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

const HEADER = 'header.css';
const BLACK = '.header { color: black; }\n';
const GREEN = '.header { color: green; }\n';

function gitRepo(dir, home) {
  mkdirSync(dir, { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, HEADER), BLACK);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error('BLOCKED: <checkout>/packages/cli/dist/main.js is not built; run npm run build --workspaces');
  const home = realpathSync(mkdtempSync('/tmp/d1689t-'));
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
  return { home, root, env, ulid, socket: join(root, 'hub.sock'), stderr: () => stderr.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '<home>').slice(-1500) };
}

export const shown = (hub, value) => JSON.stringify(value ?? null).replaceAll(hub.home, '<home>').replaceAll(CHECKOUT, '<checkout>/').slice(0, 3000);

function emptyFile(path) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, '');
  return path;
}

let lastSeq = 0n;
function hook(hub, agent, event, payload) {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(lastSeq), id, pid: process.pid, ppid: process.ppid, matched: [], payload })}\n`;
  return new Promise((resolve) => {
    const sock = net.connect(hub.socket);
    let got = '';
    let sent = false;
    const timer = setTimeout(() => { sock.destroy(); resolve({ id, ack: null, reply: null, timedOut: true }); }, 150_000); // deadline: a hook the hub never answers ends as timed out, past any stop hold
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      if (!sent && got.includes('\n')) { sent = true; sock.write(line); }
    });
    sock.on('close', () => {
      clearTimeout(timer);
      const lines = got.split('\n').filter(Boolean);
      resolve({ id, ack: lines[1] === undefined ? null : parsed(lines[1]) ?? lines[1], reply: lines[2] === undefined ? null : parsed(lines[2]) ?? lines[2] });
    });
    sock.on('error', (error) => { clearTimeout(timer); resolve({ id, ack: null, reply: null, error: error.code ?? error.message }); });
  });
}

const fire = (hub, s, event, extra = {}) => hook(hub, s.agent, event, s.payload(event, extra));

export function claudeShaped(hub, agent) {
  const id = randomUUID();
  const cwd = join(hub.home, 'w', id.slice(0, 8));
  gitRepo(cwd, hub.home);
  const transcript = emptyFile(join(hub.home, '.claude', 'projects', slug(cwd), `${id}.jsonl`));
  const entry = (value) => appendFileSync(transcript, `${JSON.stringify({ sessionId: id, cwd, timestamp: new Date().toISOString(), uuid: randomUUID(), ...value })}\n`);
  return {
    id, agent, cwd, transcript,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...extra }),
    typed: (text) => {
      const prompt = randomUUID();
      entry({ type: 'user', promptId: prompt, promptSource: 'typed', turnOrigin: 'human', message: { role: 'user', content: text } });
      return { prompt: text, prompt_id: prompt };
    },
    listed: (steps) => entry({ type: 'assistant', message: { id: `msg_${randomUUID().slice(0, 12)}`, type: 'message', role: 'assistant', model: 'claude-sonnet-4-5', content: [{ type: 'tool_use', id: `toolu_${randomUUID().slice(0, 8)}`, name: 'TodoWrite', input: { todos: steps.map(({ text, status }) => ({ content: text, status, activeForm: text })) } }], stop_reason: 'tool_use' } }),
    edit: () => ({ tool_name: 'Edit', tool_input: { file_path: join(cwd, HEADER), old_string: BLACK, new_string: GREEN }, tool_response: { filePath: join(cwd, HEADER) }, tool_use_id: `toolu_${randomUUID().slice(0, 8)}` }),
  };
}

export function codexShaped(hub, agent) {
  const id = randomUUID();
  const cwd = join(hub.home, 'w', id.slice(0, 8));
  gitRepo(cwd, hub.home);
  const now = new Date();
  const folder = agent === 'codex' || agent === FAKES.codexCopy.name ? join(hub.home, '.codex', 'sessions', ...now.toISOString().slice(0, 10).split('-')) : join(hub.home, '.claude', 'projects', slug(cwd));
  const transcript = emptyFile(join(folder, `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`));
  const entry = (type, payload) => appendFileSync(transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
  entry('session_meta', { session_id: id, id, timestamp: now.toISOString(), cwd, originator: 'codex_cli_rs', cli_version: newestOf('codex.facts.json'), source: 'cli' });
  let turn = randomUUID();
  return {
    id, agent, cwd, transcript,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-5', permission_mode: 'default', ...(event === 'SessionStart' ? {} : { turn_id: turn }), ...extra }),
    typed: (text) => {
      turn = randomUUID();
      entry('event_msg', { type: 'task_started', turn_id: turn });
      entry('turn_context', { turn_id: turn, cwd, model: 'gpt-5', approval_policy: 'on-request' });
      entry('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
      entry('event_msg', { type: 'user_message', message: text, images: [] });
      if (agent === 'codex') return { prompt: text };
      const prompt = randomUUID();
      appendFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: prompt, promptSource: 'typed', turnOrigin: 'human', sessionId: id, cwd, uuid: randomUUID(), timestamp: new Date().toISOString(), message: { role: 'user', content: text } })}\n`);
      return { prompt: text, prompt_id: prompt };
    },
    listed: (steps) => entry('response_item', { type: 'function_call', name: 'update_plan', arguments: JSON.stringify({ plan: steps.map(({ text, status }) => ({ step: text, status })) }), call_id: `call_${randomUUID().slice(0, 8)}` }),
    edit: () => ({ tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Update File: ${HEADER}\n-${BLACK}+${GREEN}*** End Patch\n` }, tool_response: 'Success. Updated the following files:\nM header.css', tool_use_id: `call_${randomUUID().slice(0, 8)}` }),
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

const ofSession = (e, s) => e.session === s.id || e.session_id === s.id;

async function recordedAll(hub, find, enough, ms) {
  const until = Date.now() + ms;
  for (;;) {
    const found = (await allEvents(hub)).filter(find);
    if (enough(found) || Date.now() > until) return found;
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: the record is read again every 250 ms until the caller's own limit
  }
}

const refused = (said) => said.ack === null || said.ack?.error !== undefined;

export async function claimedWithList(hub, s, steps) {
  const opened = await fire(hub, s, 'SessionStart', { source: 'startup' });
  if (refused(opened)) throw Error(`BLOCKED: the hub refused ${s.agent}'s SessionStart: ${shown(hub, opened)}`);
  const prompted = await fire(hub, s, 'UserPromptSubmit', s.typed('Make the header green.'));
  if (refused(prompted)) throw Error(`BLOCKED: the hub refused ${s.agent}'s UserPromptSubmit: ${shown(hub, prompted)}`);
  s.listed(steps);
  writeFileSync(join(s.cwd, HEADER), GREEN);
  const edited = await fire(hub, s, 'PostToolUse', s.edit());
  if (refused(edited)) throw Error(`BLOCKED: the hub refused ${s.agent}'s PostToolUse: ${shown(hub, edited)}`);
  const next = `Check the header on a phone for ${s.agent} ${s.id.slice(0, 8)}`;
  const stopping = fire(hub, s, 'Stop', { stop_hook_active: false, last_assistant_message: `The header is green now.\n\nNext steps:\n- ${next}` });
  const opens = (e) => e.kind === 'open_item.opened' && ofSession(e, s);
  const witnessed = (found) => found.some((e) => e.data?.from === 'section' && String(e.data?.text).includes(next));
  const first = await recordedAll(hub, opens, witnessed, 90_000);
  const open = steps.filter((step) => step.status !== 'completed').map((step) => step.text);
  const settled = witnessed(first) ? await recordedAll(hub, opens, (found) => open.every((text) => found.some((e) => e.data?.from === 'task' && String(e.data?.text).includes(text))), 5_000) : first;
  const stop = await stopping;
  const events = (await allEvents(hub)).filter((e) => ofSession(e, s));
  return {
    read: witnessed(settled),
    tasks: settled.filter((e) => e.data?.from === 'task').map((e) => String(e.data.text)),
    world: shown(hub, { prompt: events.filter((e) => e.kind === 'user.ask').map((e) => e.data?.from), kinds: events.map((e) => e.kind), opened: settled.map((e) => e.data?.text), hub: hub.stderr() }),
    stop,
  };
}

export const planOf = (s) => {
  const tag = `${s.agent} ${s.id.slice(0, 8)}`;
  return [
    { text: `Read the header styles of ${tag}`, status: 'completed' },
    { text: `Turn the header green for ${tag}`, status: 'in_progress' },
    { text: `Add a contrast check for ${tag}`, status: 'pending' },
  ];
};
