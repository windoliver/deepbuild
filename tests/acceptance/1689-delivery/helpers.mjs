import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const STAND_IN = join(FIXTURES, 'agent.mjs');

export const FAKES = { replyUnseen: 'kestrovane', places: 'pellimond', capped: 'thrandisk' };
export const FAKE_CAP = 2;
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

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  const claude = shippedFacts('claude-code.facts.json');
  const fakes = {
    [FAKES.replyUnseen]: { ...shippedFacts('codex.facts.json'), agent: FAKES.replyUnseen },
    [FAKES.places]: { ...shippedFacts('pi.facts.json'), agent: FAKES.places },
    [FAKES.capped]: { ...claude, agent: FAKES.capped, continuation: { ...claude.continuation, cap: FAKE_CAP } },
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
  const home = realpathSync(mkdtempSync('/tmp/d1689d-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const work = join(home, 'work');
  gitRepo(work, home);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_SEND_BACK: '1', DEEP_HUB_TEST_FACTS: factsFolder(home) });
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
  return { home, root, work, env, ulid, socket: join(root, 'hub.sock') };
}

export const shown = (hub, value) => JSON.stringify(value ?? null).replaceAll(hub.home, '<home>').replaceAll(CHECKOUT, '<checkout>/').slice(0, 3000);

let lastSeq = 0n;
export function hook(hub, agent, ppid, event, payload) {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(lastSeq), id, pid: ppid, ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let got = '';
    let sent = false;
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, reply: null, timedOut: true }); }, 150_000); // deadline: a hook the hub never answers ends as timed out, past any stop hold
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

export function claudeShaped(hub, agent) {
  const id = randomUUID();
  const transcript = join(hub.home, `${id}.jsonl`);
  writeFileSync(transcript, '');
  return { id, agent, transcript, tool: 'mcp__deepbuild__deep_ask', payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, ...extra }) };
}

export function codexShaped(hub, agent) {
  const id = randomUUID();
  const now = new Date();
  const dir = join(hub.home, '.codex', 'sessions', ...now.toISOString().slice(0, 10).split('-'));
  mkdirSync(dir, { recursive: true });
  const transcript = join(dir, `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`);
  writeFileSync(transcript, `${JSON.stringify({ timestamp: now.toISOString(), type: 'session_meta', payload: { id, timestamp: now.toISOString(), cwd: hub.work, originator: 'codex_cli_rs', cli_version: newestOf('codex.facts.json'), source: 'cli' } })}\n`);
  const turn = randomUUID();
  return { id, agent, transcript, tool: 'mcp__deep__deep_ask', payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, model: 'gpt-5', permission_mode: 'default', ...(event === 'SessionStart' ? {} : { turn_id: turn }), ...extra }) };
}

export function piShaped(hub, agent) {
  const id = randomUUID();
  return { id, agent, payload: (event, extra = {}) => ({ hook_event_name: event, session_id: id, cwd: hub.work, agent_version: newestOf('pi.facts.json'), ...extra }) };
}

export async function standIn(t, hub) {
  const child = spawn(process.execPath, [STAND_IN, hub.socket, hub.work], { cwd: hub.work, env: hub.env, stdio: ['pipe', 'pipe', 'ignore'] });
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
  child.once('exit', () => { for (const done of pending.values()) done({ failed: 'the agent stand-in exited' }); pending.clear(); });
  t.after(() => stopChild(child, exited));
  const send = (command, ms) => new Promise((resolve) => {
    const k = ++n;
    const timer = setTimeout(() => { pending.delete(k); resolve({ failed: `no reply within ${ms} ms` }); }, ms); // deadline: a call the hub never answers ends the wait for it
    pending.set(k, (line) => { clearTimeout(timer); resolve(line); });
    child.stdin.write(`${JSON.stringify({ n: k, ...command })}\n`);
  });
  return { pid: child.pid, open: () => send({ op: 'open' }, 30_000), call: (conn, method, params, ms = 60_000) => send({ op: 'call', conn, method, params }, ms) };
}

export const within = (promise, ms) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve(undefined), ms); // deadline: how long a route has to hand the answer over before it counts as not handed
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

export function control(hub, method, params) {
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

function askRaised(hub, question, ms) {
  return new Promise((resolve) => {
    let finished = false;
    let checking = false;
    let again = false;
    const finish = (id) => { if (finished) return; finished = true; clearTimeout(timer); sock.destroy(); resolve(id); };
    const check = async () => {
      if (checking) { again = true; return; }
      checking = true;
      do {
        again = false;
        const found = (await allEvents(hub)).find((e) => e.kind === 'ask.created' && e.data?.question === question);
        if (found) return finish(found.id);
      } while (again && !finished);
      checking = false;
    };
    const sock = cliSocket(hub, 'stream.subscribe', { after: 0 }, (line) => { if (line !== undefined) void check(); });
    const timer = setTimeout(() => finish(undefined), ms); // deadline: an ask the record never shows stops the test BLOCKED
  });
}

export function deep(hub, args) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: hub.work, env: hub.env, encoding: 'utf8', timeout: 120_000 });
}

const askArgs = (question) => ({ kind: 'choice', question, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: GREEN }], recommended: null, steps: null, where: null, why: null, check: null, subject: null });

const questionOf = (s) => `Which header colour, ${s.agent} ${s.id.slice(0, 8)}?`;

async function raiseAndAnswer(hub, s, agent, conn) {
  const question = questionOf(s);
  const args = askArgs(question);
  const raised = askRaised(hub, question, 60_000);
  const asking = agent.call(conn, 'mcp.call', { tool: 'deep_ask', arguments: args }, 120_000);
  const ask = await raised;
  if (!ask) throw Error(`BLOCKED: ${s.agent}'s deep_ask "${question}" was never filed as an ask: ${shown(hub, await within(asking, 1000))}`);
  const said = deep(hub, ['inbox', 'answer', `ask:${ask}`, 'green']);
  if (said.status !== 0) throw Error(`BLOCKED: deep inbox answer ask:${ask} green exited ${said.status}: ${shown(hub, said.stderr)}`);
  const returned = await asking;
  if (returned.reply?.result?.status !== 'answered') throw Error(`BLOCKED: ${s.agent}'s running deep_ask did not return your answer: ${shown(hub, returned)}`);
  return ask;
}

export async function askedAnsweredAndShown(t, hub, s) {
  const agent = await standIn(t, hub);
  const started = await fire(hub, s, agent.pid, 'SessionStart', { source: 'startup' });
  if (started.ack?.error !== undefined || started.ack === null) return { s, refused: started };
  await fire(hub, s, agent.pid, 'UserPromptSubmit', { prompt: 'Make the header match the brand.' });
  await fire(hub, s, agent.pid, 'PreToolUse', { tool_name: s.tool, tool_input: askArgs(questionOf(s)), tool_use_id: `call_${s.id.slice(0, 8)}` });
  const opened = await agent.open();
  if (opened.conn === undefined) throw Error(`BLOCKED: ${s.agent}'s stand-in could not connect as its deep mcp: ${shown(hub, opened)}`);
  const ask = await raiseAndAnswer(hub, s, agent, opened.conn);
  appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', message: { role: 'user', content: `DeepBuild: answer to ask:${ask}: ${GREEN}` } })}\n`);
  return { s, ask, ppid: agent.pid };
}

export const carries = (said, ask) => typeof said?.reply?.stdout === 'string' && said.reply.stdout.includes(`ask:${ask}`) && said.reply.stdout.includes(GREEN);

async function boundTo(hub, agent, s) {
  const until = Date.now() + 20_000;
  for (;;) {
    const opened = await agent.open();
    if (opened.role === `mcp:${s.id}`) return opened;
    if (Date.now() > until) throw Error(`BLOCKED: ${s.agent}'s stand-in, the process its hooks name, did not bind to session ${s.id} as its deep tools within 20 s: ${shown(hub, opened)}`);
  }
}

export async function abortedAfterAnswer(t, hub, s) {
  const agent = await standIn(t, hub);
  const started = await fire(hub, s, agent.pid, 'session_start', { source: 'startup' });
  if (started.ack?.error !== undefined || started.ack === null) return { s, refused: started };
  const waits = await boundTo(hub, agent, s);
  const asks = await boundTo(hub, agent, s);
  const waiter = agent.call(waits.conn, 'session.wait', { session: s.id, cwd: hub.work, push: true }, 300_000);
  const ask = await raiseAndAnswer(hub, s, agent, asks.conn);
  const early = await within(waiter, 0);
  const stopped = await agent.call(asks.conn, 'session.stop_waiting', { session: s.id }, 30_000);
  if (stopped.reply?.error !== undefined || stopped.failed) throw Error(`BLOCKED: session.stop_waiting for ${s.agent}'s session was refused: ${shown(hub, stopped)}`);
  const placed = early ?? await within(waiter, 15_000);
  return { s, ask, early, placed };
}

export const placedAnswer = (placed, ask) => {
  const result = placed?.reply?.result;
  return Array.isArray(result?.asks) && result.asks.some((a) => String(a).replace(/^ask:/, '') === ask) && typeof result.text === 'string' && result.text.includes(GREEN);
};

export async function sentBackInARow(hub, s, stops) {
  const ppid = process.pid;
  const started = await fire(hub, s, ppid, 'SessionStart', { source: 'startup' });
  if (started.ack?.error !== undefined || started.ack === null) return { s, refused: started };
  const promptId = `p-${s.id.slice(0, 8)}`;
  const call = { tool_name: 'Bash', tool_input: { command: 'npm test', description: 'Run the tests' }, prompt_id: promptId };
  await fire(hub, s, ppid, 'UserPromptSubmit', { prompt: 'Make the header test pass.', prompt_id: promptId });
  await fire(hub, s, ppid, 'PreToolUse', { ...call, tool_use_id: `toolu_${s.id.slice(0, 8)}1` });
  const ran = { ...call, tool_response: { stdout: '1 failing', stderr: '', interrupted: false } };
  const out = [];
  for (let k = 1; k <= stops; k++) {
    await fire(hub, s, ppid, 'PostToolUse', { ...ran, tool_use_id: `toolu_${s.id.slice(0, 8)}${k}` });
    const reason = `Send-back ${k} of ${s.agent}'s turn: the header test still fails (${s.id.slice(0, 8)}).`;
    const planted = await control(hub, 'test.send_back', { session: s.id, reason });
    if (planted.result?.planted !== true) throw Error(`BLOCKED: test.send_back for ${s.agent}'s session was refused: ${shown(hub, planted)}`);
    const stop = await fire(hub, s, ppid, 'Stop', { stop_hook_active: k > 1, last_assistant_message: `Stop ${k}.`, prompt_id: promptId });
    out.push({ reason, stop });
  }
  const next = await fire(hub, s, ppid, 'UserPromptSubmit', { prompt: 'Next, the footer.', prompt_id: `q-${s.id.slice(0, 8)}` });
  return { s, stops: out, next };
}

export const sentBack = (stop, reason) => typeof stop?.reply?.stdout === 'string' && stop.reply.stdout.includes(reason);
