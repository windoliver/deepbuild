import { execFileSync, spawn, spawnSync } from 'node:child_process';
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

export const FAKES = { replyUnseen: 'kestrovane', places: 'pellimond' };
export const GREEN = 'Green header';

const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_)/;

const shippedFacts = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8'));
const newestOf = (file) => shippedFacts(file).versions.at(-1);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };
const slug = (path) => path.replace(/[^A-Za-z0-9]/g, '-');

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  const fakes = {
    [FAKES.replyUnseen]: { ...shippedFacts('codex.facts.json'), agent: FAKES.replyUnseen },
    [FAKES.places]: { ...shippedFacts('pi.facts.json'), agent: FAKES.places },
  };
  for (const [name, facts] of Object.entries(fakes)) {
    writeFileSync(join(folder, `${name}.facts.json`), `${JSON.stringify(facts, null, 2)}\n`);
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
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_FACTS: factsFolder(home) });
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

function workOf(hub, id) {
  const work = join(hub.home, 'w', id.slice(0, 8));
  gitRepo(work, hub.home);
  return work;
}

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

export const fire = (hub, s, ppid, event, extra = {}) => hook(hub, s.agent, ppid, event, s.payload(event, extra));

const answerShown = (ask) => `${JSON.stringify({ type: 'user', message: { role: 'user', content: `DeepBuild: answer to ask:${ask}: ${GREEN}` } })}\n`;

export function claudeShaped(hub, agent) {
  const id = randomUUID();
  const cwd = workOf(hub, id);
  const transcript = emptyFile(join(hub.home, '.claude', 'projects', slug(cwd), `${id}.jsonl`));
  return {
    id, agent, cwd, transcript, tool: 'mcp__deepbuild__deep_ask', call: `toolu_${id.slice(0, 8)}`,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...extra }),
    typed: (text) => ({ prompt: text }),
    showsAnswer: (ask) => appendFileSync(transcript, answerShown(ask)),
  };
}

export function codexShaped(hub, agent) {
  const id = randomUUID();
  const cwd = workOf(hub, id);
  const now = new Date();
  const folder = agent === 'codex' || agent === FAKES.replyUnseen ? join(hub.home, '.codex', 'sessions', ...now.toISOString().slice(0, 10).split('-')) : join(hub.home, '.claude', 'projects', slug(cwd));
  const transcript = emptyFile(join(folder, `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`));
  const entry = (type, payload) => appendFileSync(transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
  entry('session_meta', { session_id: id, id, timestamp: now.toISOString(), cwd, originator: 'codex_cli_rs', cli_version: newestOf('codex.facts.json'), source: 'cli' });
  let turn = randomUUID();
  return {
    id, agent, cwd, transcript, tool: 'mcp__deep__deep_ask', call: `call_${id.slice(0, 8)}`,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-5', permission_mode: 'default', ...(event === 'SessionStart' ? {} : { turn_id: turn }), ...extra }),
    typed: (text) => {
      turn = randomUUID();
      entry('event_msg', { type: 'task_started', turn_id: turn });
      entry('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
      entry('event_msg', { type: 'user_message', message: text, images: [] });
      return { prompt: text };
    },
    showsAnswer: (ask) => appendFileSync(transcript, answerShown(ask)),
  };
}

export function piShaped(hub, agent) {
  const id = randomUUID();
  const cwd = workOf(hub, id);
  const folder = agent === 'pi' ? join(hub.home, '.pi', 'agent', 'sessions', slug(cwd)) : join(hub.home, '.claude', 'projects', slug(cwd));
  const transcript = emptyFile(join(folder, `${new Date().toISOString().replace(/[:.]/g, '-')}_${id}.jsonl`));
  return { id, agent, cwd, transcript, payload: (event, extra = {}) => ({ hook_event_name: event, session_id: id, cwd, transcript_path: transcript, agent_version: newestOf('pi.facts.json'), ...extra }) };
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
    call: (conn, method, params, ms = 60_000) => send({ op: 'call', conn, method, params }, ms),
  };
}

const within = (promise, ms) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve(undefined), ms); // deadline: how long a reply has to come before it counts as not come
  promise.then((value) => { clearTimeout(timer); resolve(value); });
});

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
    const events = read.result?.events ?? [];
    if (!events.length) return out;
    out.push(...events);
    after = events.at(-1).log_pos;
  }
}

function recorded(hub, find, ms) {
  return new Promise((resolve) => {
    let finished = false;
    let checking = false;
    let again = false;
    const finish = (found) => { if (finished) return; finished = true; clearTimeout(timer); sock.destroy(); resolve(found); };
    const check = async () => {
      if (checking) { again = true; return; }
      checking = true;
      do {
        again = false;
        const found = (await allEvents(hub)).find(find);
        if (found) return finish(found);
      } while (again && !finished);
      checking = false;
    };
    const sock = cliSocket(hub, 'stream.subscribe', { after: 0 }, (line) => { if (line !== undefined) void check(); });
    const timer = setTimeout(() => finish(undefined), ms); // deadline: an event the record never shows stops the test BLOCKED
    void check();
  });
}

const askArgs = (question, recommended) => ({ kind: 'choice', question, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: GREEN }], recommended, steps: null, where: null, why: null, check: null, subject: null });
const questionOf = (s) => `Which header colour, ${s.agent} ${s.id.slice(0, 8)}?`;
const refusedBy = (said) => (said.ack === null || said.ack?.error !== undefined ? said : undefined);

async function answerGreen(hub, s, ask) {
  const said = spawnSync(process.execPath, [CLI, 'inbox', 'answer', `ask:${ask}`, 'green'], { cwd: s.cwd, env: hub.env, encoding: 'utf8', timeout: 120_000 });
  if (said.status !== 0) throw Error(`BLOCKED: deep inbox answer ask:${ask} green exited ${said.status}: ${shown(hub, said.stderr)}`);
  const answered = await recorded(hub, (e) => e.kind === 'ask.answered' && e.subject === `ask:${ask}`, 30_000);
  if (!answered) throw Error(`BLOCKED: your answer green was not recorded as ask:${ask}'s ask.answered within 30 s`);
}

async function askedThroughAStamp(hub, s, agent, args) {
  const until = Date.now() + 30_000;
  for (;;) {
    const opened = await agent.open();
    if (opened.conn === undefined) throw Error(`BLOCKED: ${s.agent}'s stand-in could not connect as its deep tools: ${shown(hub, opened)}`);
    const returned = await agent.call(opened.conn, 'mcp.call', { tool: 'deep_ask', arguments: args }, 120_000);
    if (returned.reply?.error?.code !== 'unbound' || Date.now() > until) return returned;
    await agent.close(opened.conn);
  }
}

export async function askedAnsweredAndShown(t, hub, s) {
  const agent = await standIn(t, hub, s.cwd);
  const started = await fire(hub, s, agent.pid, 'SessionStart', { source: 'startup' });
  if (refusedBy(started)) return { s, refused: started };
  await fire(hub, s, agent.pid, 'UserPromptSubmit', s.typed('Make the header match the brand.'));
  const args = askArgs(questionOf(s), 'blue');
  await fire(hub, s, agent.pid, 'PreToolUse', { tool_name: s.tool, tool_input: args, tool_use_id: s.call });
  const returned = await askedThroughAStamp(hub, s, agent, args);
  const handle = returned.reply?.result?.ask;
  if (typeof handle !== 'string' || !handle.startsWith('ask:')) throw Error(`BLOCKED: ${s.agent}'s deep_ask, called by the process its hooks name after its PreToolUse, filed no ask: ${shown(hub, returned)}`);
  const ask = handle.slice(4);
  await answerGreen(hub, s, ask);
  const early = (await allEvents(hub)).filter((e) => e.kind === 'delivery.outcome' && String(e.data?.delivery ?? '').replace(/^ask:/, '') === ask && ['delivered', 'stalled'].includes(e.data?.outcome));
  if (early.length) throw Error(`BLOCKED: ask:${ask}'s answer was to wait for ${s.agent}'s next prompt, yet the record already says ${shown(hub, early.map((e) => ({ via: e.data.via, outcome: e.data.outcome })))}`);
  s.showsAnswer(ask);
  return { s, ask, ppid: agent.pid };
}

export const carries = (said, ask) => typeof said?.reply?.stdout === 'string' && said.reply.stdout.includes(`ask:${ask}`) && said.reply.stdout.includes(GREEN);

async function boundTo(hub, agent, s) {
  const until = Date.now() + 30_000;
  for (;;) {
    const opened = await agent.open();
    if (opened.role === `mcp:${s.id}`) return opened.conn;
    if (opened.conn === undefined || Date.now() > until) throw Error(`BLOCKED: ${s.agent}'s stand-in, the process its hooks name, did not bind to session ${s.id} as its deep tools within 30 s: ${shown(hub, opened)}`);
    await agent.close(opened.conn);
  }
}

export async function abortedAfterAnswer(t, hub, s) {
  const agent = await standIn(t, hub, s.cwd);
  const started = await fire(hub, s, agent.pid, 'session_start', { source: 'startup' });
  if (refusedBy(started)) return { s, refused: started };
  const conn = await boundTo(hub, agent, s);
  const waiter = agent.call(conn, 'session.wait', { session: s.id, cwd: s.cwd, push: true }, 300_000);
  const question = questionOf(s);
  const raised = recorded(hub, (e) => e.kind === 'ask.created' && e.data?.question === question, 60_000);
  const asking = agent.call(conn, 'mcp.call', { tool: 'deep_ask', arguments: askArgs(question, null) }, 120_000);
  const created = await raised;
  if (!created) throw Error(`BLOCKED: ${s.agent}'s deep_ask "${question}" was never filed as an ask: ${shown(hub, await within(asking, 1000))}`);
  const ask = created.id;
  await answerGreen(hub, s, ask);
  const returned = await asking;
  if (returned.reply?.result?.status !== 'answered') throw Error(`BLOCKED: ${s.agent}'s running deep_ask did not return your answer, so no answered call was there to stop: ${shown(hub, returned)}`);
  const early = await within(waiter, 0);
  if (early !== undefined) throw Error(`BLOCKED: ${s.agent}'s waiter was answered before its deep_ask was stopped, so session.stop_waiting handed it nothing: ${shown(hub, early)}`);
  const stopped = await agent.call(conn, 'session.stop_waiting', { session: s.id }, 30_000);
  if (stopped.failed !== undefined || stopped.reply?.error !== undefined) throw Error(`BLOCKED: session.stop_waiting for ${s.agent}'s session was refused: ${shown(hub, stopped)}`);
  const placed = await within(waiter, 15_000);
  return { s, ask, placed };
}

export const placedAnswer = (placed, ask) => {
  const result = placed?.reply?.result;
  return Array.isArray(result?.asks) && result.asks.some((a) => String(a).replace(/^ask:/, '') === ask) && typeof result.text === 'string' && result.text.includes(GREEN);
};
