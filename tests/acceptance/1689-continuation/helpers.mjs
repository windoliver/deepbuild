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
const STAND_IN = join(FIXTURES, 'agent.mjs');

export const FAKE = 'tarnwhistle';
export const RESUME = 'The app was quit while you were working. Please continue from where you left off.';
export const HEARTBEAT = '<heartbeat>\n  <automation_id>minute-beat</automation_id>\n  <instructions>\nReply with only the word beat.\n  </instructions>\n</heartbeat>\n';
export const ONE_CONTINUE = 'one automatic continue';
const NO_RESPONSE = 'No response requested.';

const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PASEO_|PI_)/;

const shippedFacts = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8'));
const newestOf = (file) => shippedFacts(file).versions.at(-1);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };
const slug = (path) => path.replace(/[^A-Za-z0-9]/g, '-');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); // deadline: a fixed pause, as long as an agent's model call between two hooks at least

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  writeFileSync(join(folder, `${FAKE}.facts.json`), `${JSON.stringify({ ...shippedFacts('claude-code.facts.json'), agent: FAKE }, null, 2)}\n`);
  writeFileSync(join(folder, `${FAKE}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${FAKE}.parts.mjs`)).href)};\n`);
  return folder;
}

const handed = (text) => ({
  ask: text,
  requirements: [{ id: 'R1', text: `${text}: the header is green`, source_line: 'ask#L1', refuted_by: 'a run where the header is not green', check: null, on_base: 'fails', asserts: [], depth: 'unit', oracle: 'code', near_misses: [] }],
  deliverables: ['header.css'],
  budget: null,
});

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

export async function startHub(t, asked) {
  if (!existsSync(CLI)) throw Error('BLOCKED: <checkout>/packages/cli/dist/main.js is not built; run npm run build --workspaces');
  const home = realpathSync(mkdtempSync('/tmp/d1689c-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  const drafts = join(home, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: asked.map(handed) }, null, 2)}\n`);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_FACTS: factsFolder(home), DEEP_HUB_TEST_DRAFTS: drafts, DEEP_HUB_TEST_STOP_HOLD_MS: '20000' });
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
  const version = newestOf('claude-code.facts.json');
  let parent = null;
  let prompt;
  const entry = (value) => {
    const uuid = randomUUID();
    appendFileSync(transcript, `${JSON.stringify({ parentUuid: parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'claude-desktop', cwd, sessionId: id, version, gitBranch: 'main' })}\n`);
    parent = uuid;
  };
  const queued = (text) => {
    appendFileSync(transcript, `${JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: new Date().toISOString(), sessionId: id, content: text })}\n`);
    appendFileSync(transcript, `${JSON.stringify({ type: 'queue-operation', operation: 'dequeue', timestamp: new Date().toISOString(), sessionId: id })}\n`);
  };
  const assistant = (content, stop, model = 'claude-haiku-5-5') => ({ type: 'assistant', message: { model, id: `msg_${randomUUID().slice(0, 12)}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
  const submitted = (text, fields) => {
    prompt = randomUUID();
    entry({ promptId: prompt, type: 'user', message: { role: 'user', content: text }, ...fields });
    return { prompt: text };
  };
  return {
    id, agent, cwd, transcript,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...(prompt && event !== 'SessionStart' ? { prompt_id: prompt } : {}), ...extra }),
    started: (source) => { prompt = undefined; return { source, model: 'claude-haiku-5-5' }; },
    typed: (text) => { queued(text); return submitted(text, { origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' }); },
    resumePrompt: () => {
      queued(RESUME);
      entry(assistant([{ type: 'text', text: NO_RESPONSE }], 'end_turn', '<synthetic>'));
      return submitted(RESUME, { promptSource: 'sdk', turnOrigin: 'sdk' });
    },
    work: () => {
      const path = join(cwd, 'header.css');
      const call = `toolu_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
      const input = { file_path: path, old_string: 'black', new_string: 'green', replace_all: false };
      entry(assistant([{ type: 'tool_use', id: call, name: 'Edit', input }], 'tool_use'));
      return {
        before: { tool_name: 'Edit', tool_input: input, tool_use_id: call },
        done: () => {
          writeFileSync(path, readFileSync(path, 'utf8').replace('black', 'green'));
          entry({ type: 'user', message: { role: 'user', content: [{ tool_use_id: call, type: 'tool_result', content: `The file ${path} has been updated.` }] } });
          return { tool_name: 'Edit', tool_input: input, tool_use_id: call, tool_response: { filePath: path, oldString: 'black', newString: 'green', replaceAll: false, structuredPatch: [], userModified: false } };
        },
      };
    },
    stopped: (words) => { entry(assistant([{ type: 'text', text: words }], 'end_turn')); return { stop_hook_active: false, last_assistant_message: words }; },
  };
}

export function codexShaped(hub, agent) {
  const id = randomUUID();
  const cwd = join(hub.home, 'w', id.slice(0, 8));
  gitRepo(cwd, hub.home);
  const now = new Date();
  const folder = join(hub.home, '.codex', 'sessions', ...now.toISOString().slice(0, 10).split('-'));
  const transcript = emptyFile(join(folder, `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`));
  const line = (type, payload) => appendFileSync(transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
  line('session_meta', { session_id: id, id, timestamp: now.toISOString(), cwd, originator: 'codex_cli_rs', cli_version: newestOf('codex.facts.json'), source: 'cli' });
  let turn = randomUUID();
  const submitted = (text) => {
    turn = randomUUID();
    line('event_msg', { type: 'task_started', turn_id: turn });
    line('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
    line('event_msg', { type: 'user_message', message: text, images: [] });
    return { prompt: text };
  };
  return {
    id, agent, cwd, transcript,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-5', permission_mode: 'default', ...(event === 'SessionStart' ? {} : { turn_id: turn }), ...extra }),
    started: (source) => ({ source }),
    typed: submitted,
    resumePrompt: () => submitted(HEARTBEAT),
    work: () => {
      const call = `exec-${randomUUID()}`;
      const input = { command: "sed -i '' 's/black/green/' header.css" };
      return {
        before: { tool_name: 'Bash', tool_input: input, tool_use_id: call },
        done: () => {
          const path = join(cwd, 'header.css');
          writeFileSync(path, readFileSync(path, 'utf8').replace('black', 'green'));
          return { tool_name: 'Bash', tool_input: input, tool_use_id: call, tool_response: '' };
        },
      };
    },
    stopped: (words) => {
      line('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: words }] });
      line('event_msg', { type: 'task_complete', turn_id: turn, last_agent_message: words });
      return { stop_hook_active: false, last_assistant_message: words };
    },
  };
}

async function standIn(t, hub, cwd) {
  const child = spawn(process.execPath, [STAND_IN, hub.socket, cwd], { cwd, env: hub.env, stdio: ['pipe', 'pipe', 'ignore'] });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.stdin.on('error', () => undefined);
  child.stdout.resume();
  t.after(() => stopChild(child, exited));
  return child.pid;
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

async function recorded(hub, find, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const events = await allEvents(hub);
    const found = find(events);
    if (found || Date.now() > end) return found;
    await pause(250);
  }
}

const mine = (e, s) => JSON.stringify(e).includes(s.id);
const promptOf = (events, s, text) => events.find((e) => e.kind === 'user.ask' && mine(e, s) && e.data?.text === text);
const refused = (said) => said.ack === null || said.ack?.error !== undefined;

export async function stopAfterResume(t, hub, s, asked) {
  const ppid = await standIn(t, hub, s.cwd);
  const start = await fire(hub, s, ppid, 'SessionStart', s.started('startup'));
  if (refused(start)) throw Error(`BLOCKED: the hub refused ${s.agent}'s SessionStart: ${shown(hub, start)}`);
  await fire(hub, s, ppid, 'UserPromptSubmit', s.typed(asked));
  const locked = await recorded(hub, (events) => {
    const ref = promptOf(events, s, asked)?.data?.tasks?.[0];
    return ref === undefined ? undefined : events.find((e) => e.kind === 'definition.locked' && e.data?.task_ref === ref);
  }, 60_000);
  if (!locked) throw Error(`BLOCKED: ${s.agent}'s typed "${asked}" opened no task whose handed definition locked within 60 s`);
  const work = s.work();
  await fire(hub, s, ppid, 'PreToolUse', work.before);
  await fire(hub, s, ppid, 'PostToolUse', work.done());
  const worked = await recorded(hub, (events) => events.find((e) => e.kind === 'tool.after' && mine(e, s)), 15_000);
  if (!worked) throw Error(`BLOCKED: ${s.agent}'s edit was not recorded as a tool.after within 15 s`);
  const ended = await fire(hub, s, ppid, 'SessionEnd', { reason: 'other' });
  if (refused(ended)) throw Error(`BLOCKED: the hub refused ${s.agent}'s SessionEnd: ${shown(hub, ended)}`);
  if (!await recorded(hub, (events) => events.find((e) => e.kind === 'session.end' && mine(e, s)), 15_000)) throw Error(`BLOCKED: ${s.agent}'s SessionEnd was not recorded as a session.end within 15 s`);
  const again = await fire(hub, s, ppid, 'SessionStart', s.started('resume'));
  if (refused(again)) throw Error(`BLOCKED: the hub refused ${s.agent}'s resumed SessionStart: ${shown(hub, again)}`);
  const resume = s.resumePrompt();
  await fire(hub, s, ppid, 'UserPromptSubmit', resume);
  const read = await recorded(hub, (events) => promptOf(events, s, resume.prompt), 15_000);
  if (read?.data?.from !== 'continuation') throw Error(`BLOCKED: ${s.agent}'s automatic prompt must be recorded as a user.ask from continuation: ${shown(hub, read ?? 'none recorded within 15 s')}`);
  await pause(1000);
  return fire(hub, s, ppid, 'Stop', s.stopped('Resumed.'));
}

export const continued = (said) => JSON.stringify(said?.reply ?? null).includes(ONE_CONTINUE);
