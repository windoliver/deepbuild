import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const ADAPTERS_ENTRY = join(CHECKOUT, 'packages/adapters/dist/unchecked.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const STAND_IN = join(FIXTURES, 'agent.mjs');
const CODEX_STUB = join(FIXTURES, 'codex.mjs');

export const FAKE = 'varnholt';
export const STOP_TIMEOUT_S = 40;
export const TOOL_TIMEOUT_S = 15;
const HOOK = join(CHECKOUT, 'target/debug/deep-hook');

const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PASEO_|PI_|MCP_)/;

const shippedFacts = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8'));
const newestCodex = () => shippedFacts('codex.facts.json').versions.at(-1);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };
const slug = (path) => path.replace(/[^A-Za-z0-9]/g, '-');

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  writeFileSync(join(folder, `${FAKE}.facts.json`), `${JSON.stringify({ ...shippedFacts('codex.facts.json'), agent: FAKE }, null, 2)}\n`);
  writeFileSync(join(folder, `${FAKE}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${FAKE}.parts.mjs`)).href)};\n`);
  return folder;
}

function codexInstalled(home, root) {
  const codexHome = join(home, '.codex');
  mkdirSync(codexHome, { recursive: true });
  const stop = { type: 'command', command: `exec '${HOOK}' codex Stop`, timeout: STOP_TIMEOUT_S };
  writeFileSync(join(codexHome, 'hooks.json'), `${JSON.stringify({ hooks: { Stop: [{ hooks: [stop] }] } }, null, 2)}\n`);
  writeFileSync(join(codexHome, 'config.toml'), `[mcp_servers.deep]\ncommand = ${JSON.stringify(process.execPath)}\nargs = ${JSON.stringify([CLI, 'mcp'])}\ndefault_tools_approval_mode = "approve"\ntool_timeout_sec = ${TOOL_TIMEOUT_S}\n`);
  writeFileSync(join(root, 'codex-hooks.json'), `${JSON.stringify({ hooks: { Stop: { hooks: [stop] } }, home: codexHome, server: { command: process.execPath, args: [CLI, 'mcp'] } }, null, 2)}\n`);
  return codexHome;
}

function codexOnPath(home) {
  const bin = join(home, 'bin');
  mkdirSync(bin);
  const log = join(home, 'codex-runs.jsonl');
  writeFileSync(log, '');
  const stub = join(bin, 'codex');
  writeFileSync(stub, `#!/bin/sh\nD1689_CODEX_STUB='${log}\n${newestCodex()}\n${HOOK}' exec '${process.execPath}' '${CODEX_STUB}' "$@"\n`);
  chmodSync(stub, 0o755);
  return { bin, log };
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

async function stopChild(child, exited) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  process.kill(child.pid, 'SIGTERM');
  const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a child that ignores SIGTERM is killed, so teardown ends
  await exited;
  clearTimeout(timer);
}

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error('BLOCKED: <checkout>/packages/cli/dist/main.js is not built; run npm run build --workspaces');
  if (!existsSync(HOOK)) throw Error('BLOCKED: <checkout>/target/debug/deep-hook is not built; run cargo build -p deep-hook');
  if (!existsSync(ADAPTERS_ENTRY)) throw Error('BLOCKED: <checkout>/packages/adapters/dist/unchecked.js is not built; run npm run build --workspaces');
  const home = realpathSync(mkdtempSync('/tmp/d1689c-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  const codexHome = codexInstalled(home, root);
  const codex = codexOnPath(home);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, PATH: `${codex.bin}:${process.env.PATH ?? '/usr/bin:/bin'}`, DEEP_HUB_TEST_FACTS: factsFolder(home) });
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
  return { home, root, env, ulid, codexHome, codexLog: codex.log, socket: join(root, 'hub.sock') };
}

export const shown = (hub, value) => JSON.stringify(value ?? null).replaceAll(hub.home, '<home>').replaceAll(CHECKOUT, '<checkout>/').slice(0, 3000);

function emptyFile(path) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, '');
  return path;
}

let lastSeq = 0n;
export function fire(hub, s, ppid, event, extra = {}, { untilAck = false } = {}) {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  const line = `${JSON.stringify({ v: 1, agent: s.agent, event, seq: String(lastSeq), id: hub.ulid(Date.now()), pid: ppid, ppid, matched: [], payload: s.payload(event, extra) })}\n`;
  const sentAt = Date.now();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    const lines = [];
    let buffer = '';
    let settled = false;
    const finish = (timedOut) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sock.destroy();
      resolve({ agent: s.agent, event, sentAt, answeredBy: Date.now(), timedOut, ack: lines[1] === undefined ? null : parsed(lines[1]) ?? lines[1], reply: lines[2] === undefined ? null : parsed(lines[2]) ?? lines[2] });
    };
    const timer = setTimeout(() => finish(true), 150_000); // deadline: a hook the hub never answers ends as timed out, past any hold
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      buffer += d;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        lines.push(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (lines.length === 1) sock.write(line);
        if (lines.length === 2 && untilAck) finish(false);
      }
    });
    sock.on('close', () => finish(false));
    sock.on('error', (error) => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } });
  });
}

export const refused = (said) => said.ack === null || said.ack?.error !== undefined;
export const heldFor = (said, ms) => typeof said.ack?.hold_until_ms === 'number' && said.ack.hold_until_ms >= said.sentAt + ms && said.ack.hold_until_ms <= said.answeredBy + ms;

function workOf(hub, id) {
  const work = join(hub.home, 'w', id.slice(0, 8));
  gitRepo(work, hub.home);
  return work;
}

export function claudeShaped(hub) {
  const id = randomUUID();
  const cwd = workOf(hub, id);
  const transcript = emptyFile(join(hub.home, '.claude', 'projects', slug(cwd), `${id}.jsonl`));
  return {
    id, agent: 'claude-code', cwd, transcript,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...extra }),
    typed: (text) => ({ prompt: text, prompt_id: `p-${randomUUID()}` }),
  };
}

export function codexShaped(hub, agent) {
  const id = randomUUID();
  const cwd = workOf(hub, id);
  const now = new Date();
  const folder = agent === 'codex' ? join(hub.codexHome, 'sessions', ...now.toISOString().slice(0, 10).split('-')) : join(hub.home, '.claude', 'projects', slug(cwd));
  const transcript = emptyFile(join(folder, `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`));
  const entry = (type, payload) => appendFileSync(transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
  entry('session_meta', { session_id: id, id, timestamp: now.toISOString(), cwd, originator: 'codex_cli_rs', cli_version: newestCodex(), source: 'cli' });
  let turn = randomUUID();
  return {
    id, agent, cwd, transcript,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-5', permission_mode: 'default', ...(event === 'SessionStart' ? {} : { turn_id: turn }), ...extra }),
    typed: (text) => {
      turn = randomUUID();
      entry('event_msg', { type: 'task_started', turn_id: turn });
      entry('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
      entry('event_msg', { type: 'user_message', message: text, images: [] });
      return { prompt: text };
    },
  };
}

export async function workedStop(hub, s) {
  const started = await fire(hub, s, process.pid, 'SessionStart', { source: 'startup' });
  if (refused(started)) return { s, refused: started };
  await fire(hub, s, process.pid, 'UserPromptSubmit', s.typed('List the files here.'));
  const call = { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `call_${s.id.slice(0, 8)}` };
  await fire(hub, s, process.pid, 'PreToolUse', call);
  await fire(hub, s, process.pid, 'PostToolUse', { ...call, tool_response: { stdout: 'package.json', stderr: '', exit_code: 0 } });
  const stop = await fire(hub, s, process.pid, 'Stop', { stop_hook_active: false, last_assistant_message: 'The folder holds package.json.' }, { untilAck: true });
  return { s, stop };
}

export function codexRuns(hub) {
  return readFileSync(hub.codexLog, 'utf8').split('\n').filter(Boolean).map(parsed).filter(Boolean);
}

export const listedFor = (hub, cwd) => codexRuns(hub).filter((r) => r.method === 'hooks/list' && Array.isArray(r.params?.cwds) && r.params.cwds.includes(cwd));

export async function listedWithin(hub, cwds, ms) {
  const until = Date.now() + ms;
  for (;;) {
    if (cwds.every((cwd) => listedFor(hub, cwd).length > 0) || Date.now() > until) return;
    await new Promise((resolve) => setTimeout(resolve, 200)); // deadline: Codex's hook list is read off the reply's path, so its run is looked for again shortly
  }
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

const askArgs = (question) => ({ kind: 'choice', question, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }], recommended: null, steps: null, where: null, why: null, check: null, subject: null });

const within = (promise, ms) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve(undefined), ms); // deadline: a deep_ask still open past it has waited longer than the tool timeout lets it
  promise.then((value) => { clearTimeout(timer); resolve(value); });
});

export async function askLeftWaiting(t, hub, s, ms) {
  const agent = await standIn(t, hub, s.cwd);
  const started = await fire(hub, s, agent.pid, 'SessionStart', { source: 'startup' });
  if (refused(started)) return { s, refused: started };
  await fire(hub, s, agent.pid, 'UserPromptSubmit', s.typed('Make the header match the brand.'));
  const args = askArgs(`Which header colour, ${s.agent} ${s.id.slice(0, 8)}?`);
  await fire(hub, s, agent.pid, 'PreToolUse', { tool_name: 'mcp__deep__deep_ask', tool_input: args, tool_use_id: `call_${s.id.slice(0, 8)}` });
  const until = Date.now() + 30_000;
  for (;;) {
    const opened = await agent.open();
    if (opened.conn === undefined) throw Error(`BLOCKED: ${s.agent}'s stand-in could not connect as its deep tools: ${shown(hub, opened)}`);
    const returned = await within(agent.call(opened.conn, 'mcp.call', { tool: 'deep_ask', arguments: args }, 120_000), ms);
    if (returned?.reply?.error?.code !== 'unbound' || Date.now() > until) return { s, returned };
    await agent.close(opened.conn);
  }
}
