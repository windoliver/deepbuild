import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const WIRE = join(CHECKOUT, 'packages/hub/dist/wire.js');
export const DEEP_HOOK = join(CHECKOUT, 'target/debug/deep-hook');
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_)/;

function passedEnv(home) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  return { ...env, HOME: home };
}

function gitRepo(dir, home) {
  mkdirSync(dir, { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'price.txt'), '17.00\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

export function hidingHome(text, home) {
  return String(text).replaceAll(home, '~').replaceAll(CHECKOUT, '<checkout>/');
}

export async function startPlantedHub(t, plant) {
  if (!existsSync(CLI)) throw Error('BLOCKED: <checkout>/packages/cli/dist/main.js is not built; run npm run build --workspaces');
  if (!existsSync(DEEP_HOOK)) throw Error('BLOCKED: <checkout>/target/debug/deep-hook is not built; run cargo build --locked -p deep-hook');
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'd1334c-')));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  copyFileSync(join(CHECKOUT, 'crates/deep-hook/default-rules.json'), join(root, 'rules.json'));
  const work = join(home, 'work');
  gitRepo(work, home);
  const env = passedEnv(home);
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env: { ...env, DEEP_HUB_PLANT: plant }, stdio: ['ignore', 'pipe', 'pipe'] });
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
  if (!ready) throw Error(`BLOCKED: the hub with DEEP_HUB_PLANT=${plant} did not start: ${hidingHome(stderr.slice(-1500), home)}`);
  child.stdout.resume();
  const { ulid } = await import(WIRE);
  return { home, root, work, env, ulid, socket: join(root, 'hub.sock') };
}

export function hubHello(hub) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let got = '';
    const timer = setTimeout(() => { sock.destroy(); resolve(undefined); }, 30_000); // deadline: a hub that says no hello in 30 s is read as none
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      const end = got.indexOf('\n');
      if (end < 0) return;
      clearTimeout(timer);
      sock.destroy();
      resolve(JSON.parse(got.slice(0, end)));
    });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

export function deepHookContract() {
  return execFileSync(DEEP_HOOK, ['--contract'], { encoding: 'utf8' }).trim();
}

export function runDeepHook(hub, event, payload) {
  return new Promise((resolve) => {
    const child = spawn(DEEP_HOOK, ['claude-code', event], { cwd: hub.work, env: hub.env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => { timedOut = true; process.kill(child.pid, 'SIGKILL'); }, 60_000); // deadline: a deep-hook still running after 60 s is stopped and read as timed out
    child.once('close', (code) => { clearTimeout(timer); resolve({ event, code, stdout, stderr, timedOut }); });
    child.stdin.end(JSON.stringify(payload));
  });
}

export function sessionPayloads(hub, session) {
  const transcript = join(hub.home, `${session}.jsonl`);
  writeFileSync(transcript, '');
  const base = (event) => ({ session_id: session, transcript_path: transcript, cwd: hub.work, hook_event_name: event, permission_mode: 'default' });
  const call = { tool_name: 'Bash', tool_input: { command: 'cat price.txt', description: 'Read the price' }, tool_use_id: `toolu_${session.slice(0, 8)}` };
  return [
    ['SessionStart', { ...base('SessionStart'), source: 'startup' }],
    ['UserPromptSubmit', { ...base('UserPromptSubmit'), prompt: 'Set the price to 17.00 and check it.' }],
    ['PreToolUse', { ...base('PreToolUse'), ...call }],
    ['PostToolUse', { ...base('PostToolUse'), ...call, tool_response: { stdout: '17.00\n', stderr: '', interrupted: false } }],
    ['Stop', { ...base('Stop'), stop_hook_active: false, last_assistant_message: 'The price is 17.00 and its check passes.' }],
  ];
}

export function sendHookLine(hub, event, payload) {
  const line = `${JSON.stringify({ v: 1, agent: 'claude-code', event, seq: String(BigInt(Date.now()) * 1_000_000n), id: hub.ulid(Date.now()), pid: process.pid, ppid: process.ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let got = '';
    const timer = setTimeout(() => { sock.destroy(); resolve(got); }, 30_000); // deadline: a hook line the hub never acknowledges is read as unacknowledged after 30 s
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      const lines = got.split('\n');
      if (lines.length === 2) sock.write(line);
      if (lines.length >= 3) { clearTimeout(timer); sock.destroy(); resolve(got); }
    });
    sock.on('close', () => { clearTimeout(timer); resolve(got); });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

function control(hub, method, params) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    const finish = (value) => { clearTimeout(timer); sock.destroy(); resolve(value); };
    const timer = setTimeout(() => finish({ error: `no reply to ${method} within 30 s` }), 30_000); // deadline: a control call the hub never answers ends the wait for it
    sock.setEncoding('utf8');
    sock.on('error', () => finish({ error: `the hub closed the connection before it answered ${method}` }));
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && typeof line.role === 'string') {
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (line.id === 1 || 'error' in line) finish(line);
      }
    });
  });
}

export async function recordedEvents(hub) {
  const out = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    if (read.error) throw Error(`BLOCKED: events.read was refused: ${JSON.stringify(read.error).slice(0, 600)}`);
    const events = read.result.events;
    if (!events.length) return out;
    out.push(...events);
    after = events.at(-1).log_pos;
  }
}

export const namesSession = (event, session) => JSON.stringify(event).includes(session);

export async function untilRecorded(hub, session) {
  const until = Date.now() + 60_000;
  for (;;) {
    const events = await recordedEvents(hub);
    if (events.some((e) => namesSession(e, session)) || Date.now() > until) return events;
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: the record is read again every 250 ms until 60 s have passed
  }
}

export function readsPass(event) {
  return event.kind === 'verdict.made' && event.data?.outcome === 'PASS';
}
