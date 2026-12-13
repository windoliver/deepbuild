import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
const NODE = process.execPath;
const STAND_IN = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const CRITERION = 'Each moved family keeps its tests green, and a fake adapter that declares the same caps and facts gets the same behavior through the real hub';

export const ID = `#1689.${createHash('sha256').update(CRITERION.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;

const factsOf = (file) => JSON.parse(readFileSync(join(REPO, 'adapters', file), 'utf8'));
const newestOf = (file) => factsOf(file).versions.at(-1);

const TERMINAL_ONLY = { terminal: ['startTurn', 'steer', 'followUp', 'interrupt', 'respond', 'history'] };
const CODEX_CAPS = { holdStop: true, wakeIdle: false, steer: false, followUp: false, answerPermission: true, nativeTools: true, mcp: true, rewrite: false, editInput: false, errorTurnHook: false, startTurn: false, versionFromProcess: true, replyUnseen: true, promptUnheld: false, stopNotifies: false };
const CLAUDE_CODE_CAPS = { holdStop: true, wakeIdle: true, steer: false, followUp: false, answerPermission: true, nativeTools: true, mcp: true, rewrite: true, editInput: true, errorTurnHook: true, startTurn: false, versionFromProcess: false, replyUnseen: false, promptUnheld: false, stopNotifies: false };
const CONTEXT_REPLY = `(event, text, facts) => {
    const out = facts?.contextOutput?.events?.[event];
    if (out === null || typeof out !== 'object') return undefined;
    if (out.additionalContext === 'model') return { exit: 0, stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } }), stderr: '' };
    return out.stdout === 'model' ? { exit: 0, stdout: text, stderr: '' } : undefined;
  }`;

export const CODEX = { agent: 'codex', name: 'Codex', shape: 'rollout', facts: 'codex.facts.json', server: 'deep', client: 'codex-mcp-client' };
export const KESTREL = { agent: 'kestrel', name: "kestrel, the fake declaring Codex's facts and caps", shape: 'rollout', facts: 'codex.facts.json', server: 'deep', client: 'kestrel-mcp-client', caps: CODEX_CAPS };
export const CLAUDE_CODE = { agent: 'claude-code', name: 'Claude Code', shape: 'projects', facts: 'claude-code.facts.json', server: 'deepbuild', client: 'claude-code' };
export const HERON = { agent: 'heron', name: "heron, the fake declaring Claude Code's facts and caps", shape: 'projects', facts: 'claude-code.facts.json', server: 'deepbuild', client: 'heron', caps: CLAUDE_CODE_CAPS, contextReply: CONTEXT_REPLY };

const partsSource = (fake) => `export default {
  caps: ${JSON.stringify(fake.caps)},
  unsupported: ${JSON.stringify(TERMINAL_ONLY)},
  doctor: () => [{ code: 'not_checked', level: 'skip', evidence: 'not checked: no ${fake.agent} binary was looked for in this process', fix: 'Run deep doctor.' }],${fake.contextReply ? `\n  contextReply: ${fake.contextReply},` : ''}
};
`;

const ASKS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

// deadline: bounds a wait for the hub, a process or an event, so a hang ends that wait instead of the test
export const deadline = (ms) => new Promise((resolve) => { setTimeout(resolve, ms).unref(); });
const tag = (n = 4) => randomBytes(n).toString('hex');
const parseObject = (raw) => {
  try {
    const value = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
};
export const stands = (condition, why) => { if (!condition) throw Error(`BLOCKED: ${why}`); };

const made = [];
const owned = new Set();
const exits = [];
function own(pid, exit = Promise.resolve()) {
  if (!pid) return;
  owned.add(pid);
  exits.push(exit);
}
function alive(pid) {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return error.code === 'EPERM';
  }
  try {
    return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}
export async function cleanup() {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { }
  await Promise.race([Promise.all(exits.splice(0)), deadline(5000)]);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function childEnv(home, extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|OPENAI_|ANTHROPIC_|MCP_|NODE_TEST)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

function factsFolder(dir) {
  mkdirSync(dir);
  for (const file of readdirSync(join(REPO, 'adapters')).filter((f) => f.endsWith('.facts.json'))) writeFileSync(join(dir, file), readFileSync(join(REPO, 'adapters', file)));
  for (const fake of [KESTREL, HERON]) {
    writeFileSync(join(dir, `${fake.agent}.facts.json`), `${JSON.stringify({ ...factsOf(fake.facts), agent: fake.agent }, null, 2)}\n`);
    writeFileSync(join(dir, `${fake.agent}.parts.mjs`), partsSource(fake));
  }
}

export function makeWorld() {
  stands(existsSync(CLI), 'packages/cli/dist/main.js is missing: run npm run build --workspaces first');
  stands(existsSync(DEEP_HOOK), 'target/debug/deep-hook is missing: run cargo build --locked -p deep-hook first');
  const tmp = realpathSync(mkdtempSync('/tmp/dh1689d-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude', 'projects'), { recursive: true });
  mkdirSync(join(home, '.codex', 'sessions'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASKS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const facts = join(tmp, 'facts');
  factsFolder(facts);
  const repo = join(tmp, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, 'src', 'header.css'), '.header { color: black; }\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
  return { tmp, home, root, repo: realpathSync(repo), confirm, facts };
}

function connect(socket, root, method, params, onLine) {
  const token = readFileSync(join(root, 'control.token'), 'utf8').trim();
  const sock = net.connect(socket);
  let buffer = '';
  let step = 0;
  sock.setEncoding('utf8');
  sock.on('data', (chunk) => {
    buffer += chunk;
    let i;
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = parseObject(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      if (step === 0) {
        step = 1;
        sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
      } else if (step === 1 && line?.role !== undefined) {
        step = 2;
        sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
      } else if (step === 2) onLine(line);
    }
  });
  return sock;
}
function control(hub, method, params, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const sock = connect(hub.socket, hub.root, method, params, (line) => {
      if (line?.id !== 1) return;
      sock.destroy();
      if (line.error) reject(Error(`${method} refused: ${JSON.stringify(line.error)}`));
      else resolve(line.result);
    });
    sock.on('error', reject);
    void deadline(timeoutMs).then(() => { sock.destroy(); reject(Error(`no reply to ${method} within ${timeoutMs} ms`)); });
  });
}
function follow(socket, root) {
  let count = 0;
  let waiting = [];
  const sock = connect(socket, root, 'stream.subscribe', { after: 0 }, (line) => {
    if (line?.event === undefined) return;
    count++;
    const due = waiting.filter((w) => count > w.n);
    waiting = waiting.filter((w) => count <= w.n);
    for (const w of due) w.wake();
  });
  sock.on('error', () => undefined);
  return {
    seen: () => count,
    past: (n) => (count > n ? Promise.resolve() : new Promise((resolve) => { waiting.push({ n, wake: resolve }); })),
  };
}

export async function startHub(w) {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_FACTS: w.facts }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const exit = new Promise((resolve) => child.on('exit', () => resolve()));
  own(child.pid, exit);
  let out = '';
  let err = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
  const ready = await Promise.race([
    new Promise((resolve) => {
      child.stdout.setEncoding('utf8').on('data', (d) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]));
      });
    }),
    exit.then(() => undefined),
    deadline(120_000).then(() => undefined),
  ]);
  stands(ready?.ready === true, `the hub did not start with the fakes' facts and parts in DEEP_HUB_TEST_FACTS: ${err.slice(-1500)}`);
  const socket = String(ready.socket);
  return { socket, root: w.root, stderr: () => err, ...follow(socket, w.root) };
}

async function waitFor(hub, ms, look) {
  const end = deadline(ms).then(() => false);
  for (;;) {
    const seen = hub.seen();
    const found = await look();
    if (found !== undefined) return found;
    const woke = await Promise.race([hub.past(seen).then(() => true), end]);
    if (!woke) return look();
  }
}
async function allEvents(hub) {
  const out = [];
  let after = 0;
  for (;;) {
    const { events } = await control(hub, 'events.read', { after, limit: 1000 });
    if (!events.length) return out;
    out.push(...events);
    after = events[events.length - 1].log_pos;
  }
}
async function lastPos(hub) {
  const events = await allEvents(hub);
  return events.length ? events[events.length - 1].log_pos : 0;
}
const outcomesOf = (events, ask) => events.filter((e) => e.kind === 'delivery.outcome' && e.data?.delivery === `ask:${ask.id}`);

function run(command, args, env, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
    void deadline(60_000).then(() => resolve({ code: null, signal: null, stdout, stderr: `${stderr}(no exit within 60 s)` }));
  });
}

export const shown = (r) => `exit ${r?.code}${r?.signal ? ` (${r.signal})` : ''}${r?.failed ? `, failed: ${r.failed}` : ''}, stdout ${JSON.stringify(String(r?.stdout ?? '').slice(0, 900))}, stderr ${JSON.stringify(String(r?.stderr ?? '').slice(0, 600))}`;
export const shownOutcomes = (events) => JSON.stringify(events.map((e) => ({ log_pos: e.log_pos, via: e.data.via, outcome: e.data.outcome })));
export const names = (r, ask) => String(r?.stdout ?? '').includes(`ask:${ask.id}`);
export const carries = (r, ask) => names(r, ask) && String(r?.stdout ?? '').includes('Green header');

class Session {
  constructor(w, a) {
    this.w = w;
    this.a = a;
    this.id = randomUUID();
    this.turn = randomUUID();
    this.promptId = randomUUID();
    this.version = newestOf(a.facts);
    this.n = 0;
    this.ids = 0;
    this.buffer = '';
    this.pending = new Map();
    const now = new Date();
    if (a.shape === 'rollout') {
      const day = now.toISOString().slice(0, 10).replace(/-/g, '/');
      const stamp = now.toISOString().slice(0, 19).replace(/:/g, '-');
      this.transcript = join(w.home, '.codex', 'sessions', day, `rollout-${stamp}-${this.id}.jsonl`);
      mkdirSync(dirname(this.transcript), { recursive: true });
      this.write({ timestamp: now.toISOString(), type: 'session_meta', payload: { session_id: this.id, id: this.id, timestamp: now.toISOString(), cwd: w.repo, originator: 'codex_cli_rs', cli_version: this.version, source: 'cli' } });
    } else {
      this.transcript = join(w.home, '.claude', 'projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
      mkdirSync(dirname(this.transcript), { recursive: true });
    }
    const child = spawn(NODE, [STAND_IN], { cwd: w.repo, env: childEnv(w.home), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid, new Promise((resolve) => child.on('exit', () => resolve())));
    child.stdin.on('error', () => undefined);
    child.stdout.setEncoding('utf8').on('data', (d) => {
      this.buffer += d;
      let i;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ failed: `the ${a.name} stand-in exited` });
      }
    });
    this.child = child;
  }
  write(entry) { appendFileSync(this.transcript, `${JSON.stringify(entry)}\n`); }
  send(command) {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
  payload(event, extra) {
    const base = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, permission_mode: 'default' };
    if (this.a.shape === 'rollout') Object.assign(base, { model: 'gpt-5.5' }, event === 'SessionStart' ? { source: 'startup' } : { turn_id: this.turn });
    else Object.assign(base, event === 'SessionStart' ? { source: 'startup', model: 'claude-opus-4-5' } : { prompt_id: this.promptId });
    return { ...base, ...extra };
  }
  fire(event, extra = {}) {
    return this.send({ op: 'hook', argv: [DEEP_HOOK, this.a.agent, event], payload: this.payload(event, extra), cwd: this.w.repo });
  }
  prompt(text) {
    const at = new Date().toISOString();
    if (this.a.shape === 'rollout') {
      this.turn = randomUUID();
      this.write({ timestamp: at, type: 'event_msg', payload: { type: 'task_started', turn_id: this.turn } });
      this.write({ timestamp: at, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
      this.write({ timestamp: at, type: 'event_msg', payload: { type: 'user_message', message: text, images: [] } });
    } else {
      this.promptId = randomUUID();
      this.write({ type: 'user', message: { role: 'user', content: text }, uuid: randomUUID(), parentUuid: null, isSidechain: false, userType: 'external', promptId: this.promptId, sessionId: this.id, cwd: this.w.repo, version: this.version, timestamp: at });
    }
    return this.fire('UserPromptSubmit', { prompt: text });
  }
  namesAnswer(text) {
    this.write({ type: 'attachment', attachment: { type: 'hook_additional_context', content: [text], hookName: 'UserPromptSubmit', hookEvent: 'UserPromptSubmit', toolUseID: `hook-${randomUUID()}` }, uuid: randomUUID(), sessionId: this.id, cwd: this.w.repo, version: this.version, timestamp: new Date().toISOString() });
  }
  async mcp(method, params) {
    const line = params === undefined ? { jsonrpc: '2.0', method } : { jsonrpc: '2.0', id: ++this.ids, method, params };
    const r = await this.send({ op: 'mcp', argv: [NODE, CLI, 'mcp'], line, timeoutMs: 120_000 });
    stands(!r.failed, `${this.a.name}'s deep mcp: ${r.failed}`);
    return r.reply ?? null;
  }
  async ask(question) {
    const init = await this.mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: this.a.client, version: this.version } });
    stands(init?.result, `deep mcp must take ${this.a.name}'s initialize: ${JSON.stringify(init)}`);
    await this.mcp('notifications/initialized');
    const args = { kind: 'choice', question, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }], recommended: 'blue' };
    await this.fire('PreToolUse', { tool_name: `mcp__${this.a.server}__deep_ask`, tool_input: args, tool_use_id: `call_${tag(8)}` });
    return (await this.mcp('tools/call', { name: 'deep_ask', arguments: args })) ?? {};
  }
}

export async function journey(hub, w, a) {
  const s = new Session(w, a);
  await s.fire('SessionStart');
  await s.prompt('Make the header match the brand.');
  const question = `Which header colour, ${tag()}?`;
  const asked = await s.ask(question);
  const ask = await waitFor(hub, 10_000, async () => (await allEvents(hub)).find((e) => e.kind === 'ask.created' && e.data?.question === question));
  if (!ask) return { asked };
  const said = await run(NODE, [CLI, 'inbox', 'answer', `ask:${ask.id}`, 'green'], childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm }), w.tmp);
  stands(said.code === 0, `deep inbox answer ask:${ask.id} green must exit 0 for ${a.name}'s ask: ${shown(said)}`);
  const answered = await waitFor(hub, 30_000, async () => (await allEvents(hub)).find((e) => e.kind === 'ask.answered' && e.subject === `ask:${ask.id}`));
  stands(answered, `your answer green must be recorded as ask:${ask.id}'s ask.answered`);
  const early = outcomesOf(await allEvents(hub), ask).filter((e) => e.data.outcome === 'delivered' || e.data.outcome === 'stalled');
  s.namesAnswer(`"${question}" Green header (green); answer to ask:${ask.id}`);
  const before = await lastPos(hub);
  const next = await s.prompt('Go on with the header.');
  const delivered = await waitFor(hub, 30_000, async () => outcomesOf(await allEvents(hub), ask).find((e) => e.log_pos > before && e.data.outcome === 'delivered'));
  return { asked, ask, early, next, delivered, outcomes: outcomesOf(await allEvents(hub), ask) };
}
