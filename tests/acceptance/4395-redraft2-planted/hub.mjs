import { spawn } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, realpathSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const CHECKOUT = resolve(HERE, '../../..');
const BUILT = ['packages/cli/dist/main.js', 'packages/hub/dist/index.js', 'packages/record/dist/index.js', 'packages/asks/dist/index.js', 'packages/contracts/dist/index.js', 'target/debug/deep-hook'];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function unbuilt() {
  const missing = BUILT.filter((file) => !existsSync(join(CHECKOUT, file)));
  return missing.length ? `BLOCKED: this checkout is not built (${missing.join(', ')} missing); run npm ci && npm run build --workspaces and cargo build -p deep-hook` : null;
}

export const tempHome = () => realpathSync(mkdtempSync('/tmp/dh4395-'));
export const remove = (dir) => rmSync(dir, { recursive: true, force: true });

export function sqlite(file, readonly = true) {
  const Database = createRequire(import.meta.url)('better-sqlite3');
  return new Database(file, { readonly, fileMustExist: true });
}

export function seedMonth(home, now) {
  const ledger = join(home, '.deepbuild', 'ledger.db');
  const input = { ledger, now, sessions: 500, claims: 5000, asks: 2000 };
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [join(HERE, 'seed.mjs'), CHECKOUT, JSON.stringify(input)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8').on('data', (text) => (stdout += text));
    child.stderr.setEncoding('utf8').on('data', (text) => (stderr = (stderr + text).slice(-4000)));
    child.on('close', (code) => {
      try {
        if (code !== 0) throw Error(`exit ${code}`);
        done({ ledger, ...JSON.parse(stdout.trim().split('\n').at(-1)) });
      } catch (error) {
        fail(Error(`BLOCKED: seeding the 30-day record failed (${error.message}): ${stderr.slice(-1500)}`));
      }
    });
  });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];
function hubEnv(home, extra) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('TMUX') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C', ...extra };
}

export async function startHub(home, env) {
  mkdirSync(join(home, 'work'), { recursive: true });
  const child = spawn(process.execPath, [join(CHECKOUT, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: CHECKOUT, env: hubEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stderr.setEncoding('utf8').on('data', (text) => (output = (output + text).slice(-20_000)));
  const ready = await new Promise((done) => {
    let first = '';
    const timer = setTimeout(() => done(null), 300_000);
    child.stdout.setEncoding('utf8').on('data', (text) => {
      first += text;
      if (!first.includes('\n')) return;
      clearTimeout(timer);
      try {
        done(JSON.parse(first.split('\n')[0]));
      } catch {
        done(null);
      }
    });
    child.on('error', () => { clearTimeout(timer); done(null); });
    child.on('exit', () => { clearTimeout(timer); done(null); });
  });
  const hub = { child, pid: ready?.pid ?? child.pid, root: join(home, '.deepbuild'), socket: ready?.socket ?? join(home, '.deepbuild', 'hub.sock') };
  if (ready?.ready !== true) {
    await stopHub(hub);
    throw Error(`BLOCKED: the hub didn't start: ${output.slice(-1500) || 'it printed no ready line'}`);
  }
  return hub;
}

export async function stopHub(hub) {
  const gone = hub.child.exitCode !== null || hub.child.signalCode !== null ? Promise.resolve() : new Promise((done) => hub.child.once('exit', done));
  for (const pid of new Set([hub.child.pid, hub.pid])) {
    try {
      if (pid) process.kill(pid, 'SIGTERM');
    } catch {}
  }
  await Promise.race([gone, sleep(20_000)]);
  if (hub.child.exitCode === null && hub.child.signalCode === null) hub.child.kill('SIGKILL');
}

function connect(socket) {
  const sock = net.connect(socket);
  const got = [], wakers = new Set();
  let buffer = '', read = 0, ended = null;
  const wake = () => { for (const waker of [...wakers]) waker(); };
  sock.setEncoding('utf8');
  sock.on('data', (chunk) => {
    buffer += chunk;
    for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
      const text = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      try {
        got.push(JSON.parse(text));
      } catch {}
    }
    wake();
  });
  sock.on('error', (error) => { ended ??= error.message; wake(); });
  sock.on('close', () => { ended ??= 'the hub closed the connection'; wake(); });
  return {
    write: (line) => sock.write(`${JSON.stringify(line)}\n`),
    close: () => sock.destroy(),
    next: (match, ms, what) => new Promise((done, fail) => {
      const settle = (act, value) => { clearTimeout(timer); wakers.delete(check); act(value); };
      const check = () => {
        for (; read < got.length; read++) if (match(got[read])) return settle(done, got[read++]);
        if (ended) settle(fail, Error(`BLOCKED: no ${what}: ${ended}`));
      };
      const timer = setTimeout(() => settle(fail, Error(`BLOCKED: no ${what} within ${ms / 1000} s`)), ms);
      wakers.add(check);
      check();
    }),
  };
}

export async function control(hub, use) {
  const conn = connect(hub.socket);
  try {
    await conn.next(() => true, 30_000, 'hello from the hub');
    conn.write({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() });
    const role = await conn.next((line) => 'role' in line || 'error' in line, 30_000, 'reply to the cli hello');
    if (role.role !== 'cli') throw Error(`BLOCKED: the hub refused the cli hello: ${JSON.stringify(role)}`);
    let calls = 0;
    return await use(async (method, params = {}) => {
      const id = `${method}#${++calls}`;
      conn.write({ v: 1, id, method, params });
      const reply = await conn.next((line) => line.id === id && ('result' in line || 'error' in line), 300_000, `reply to ${method}`);
      if ('error' in reply) throw Error(`BLOCKED: the hub refused ${method}: ${JSON.stringify(reply.error)}`);
      return reply.result;
    });
  } finally {
    conn.close();
  }
}

export function follow(file) {
  let offset = 0, rest = '';
  return () => {
    if (!existsSync(file)) return [];
    const size = statSync(file).size;
    if (size <= offset) return [];
    const buffer = Buffer.alloc(size - offset), fd = openSync(file, 'r');
    try {
      readSync(fd, buffer, 0, buffer.length, offset);
    } finally {
      closeSync(fd);
    }
    offset = size;
    const lines = (rest + buffer.toString('utf8')).split('\n');
    rest = lines.pop();
    return lines.filter(Boolean).map((line) => JSON.parse(line));
  };
}

export function rawOf(entry) {
  const text = String(entry.query), at = text.lastIndexOf(' -- [');
  if (at >= 0) {
    try {
      const params = JSON.parse(text.slice(at + 4));
      if (Array.isArray(params)) return { sql: text.slice(0, at), params };
    } catch {}
  }
  return { sql: text, params: [] };
}

export function copyLedger(ledger, into) {
  mkdirSync(into, { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) if (existsSync(ledger + suffix)) copyFileSync(ledger + suffix, join(into, `ledger.db${suffix}`));
  return join(into, 'ledger.db');
}
