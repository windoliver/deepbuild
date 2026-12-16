import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export { assert };
export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const CLI = join(CHECKOUT, 'packages', 'cli', 'dist', 'main.js');
const HUB = fileURLToPath(new URL('./fixtures/hub.mjs', import.meta.url));
export const CLI_MS = 30_000;
export const now = () => performance.timeOrigin + performance.now();

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

const lines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);

export function sandbox(t) {
  assert.ok(existsSync(CLI), `BLOCKED: build first (npm ci && npm run build --workspaces --if-present); needs ${CLI}`);
  const dir = realpathSync(mkdtempSync('/tmp/d2330-'));
  const home = join(dir, 'h');
  const temp = join(dir, 't');
  for (const folder of [home, temp]) mkdirSync(folder, { recursive: true });
  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (/^(DEEP_|NODE_|T2330_|XDG_|CLAUDE|CODEX_)/.test(name)) continue;
    env[name] = value;
  }
  Object.assign(env, { HOME: home, TMPDIR: temp, NODE_OPTIONS: `--import=${pathToFileURL(HUB).href}` });
  const box = { dir, env, roots: [], children: [] };
  t.after(() => cleanup(box));
  return box;
}

export function newRoot(box, mode) {
  const n = box.roots.length + 1;
  const dir = join(box.dir, `r${n}`);
  const root = { dir, mode, socket: join(dir, 'hub.sock'), log: join(dir, 'logs', 'hub.log'), events: join(box.dir, `e${n}.jsonl`) };
  box.roots.push(root);
  return root;
}

export const events = (root) => lines(root.events);
export const first = (root, event) => events(root).find((e) => e.event === event);

const kill = (pid) => {
  try {
    process.kill(pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
};

export function stopStandIn(root) {
  for (const e of events(root)) if (e.event === 'start' && alive(e.pid)) kill(e.pid);
}

function cleanup(box) {
  for (const child of box.children) if (child.exitCode === null && child.signalCode === null && child.pid) kill(-child.pid);
  for (const root of box.roots) stopStandIn(root);
  rmSync(box.dir, { recursive: true, force: true });
}

export function deep(box, root, command) {
  const child = spawn(process.execPath, [CLI, 'hub', command, '--root', root.dir], { cwd: box.dir, env: { ...box.env, T2330_EVENTS: root.events, T2330_MODE: root.mode }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  box.children.push(child);
  let stdout = '';
  let stderr = '';
  let at = Number.NaN;
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.on('exit', () => { at = now(); });
  const done = new Promise((resolve) => {
    child.on('error', (error) => { stderr += String(error); });
    child.on('close', (status, signal) => resolve({ status, signal, stdout, stderr, at, stopped: child.stoppedByTest === true }));
  });
  return { child, done, command };
}

export function within(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve) => {
      // deadline: how long a test waits for a command before it reads the command as still running
      timer = setTimeout(() => resolve(undefined), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export async function ended(run, ms) {
  const got = await within(run.done, ms);
  if (got) return got;
  run.child.stoppedByTest = true;
  kill(-run.child.pid);
  return run.done;
}

export const shown = (run) => (run ? `exit ${run.status}${run.signal ? ` (${run.signal})` : ''}${run.stopped ? ', stopped by the test' : ''}\nstdout: ${run.stdout.slice(-2000)}\nstderr: ${run.stderr.slice(-2000)}` : 'still running');

export function connect(path, ms = 2_000) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(path);
    const got = [];
    const waiting = [];
    let buffer = '';
    let failed;
    const fail = (error) => {
      failed ??= error;
      sock.destroy();
      for (const w of waiting.splice(0)) w.reject(failed);
      reject(failed);
    };
    // deadline: a socket that gives no hello within the wait reads as not answering
    const timer = setTimeout(() => fail(Error(`no answer within ${ms} ms`)), ms);
    sock.setEncoding('utf8');
    sock.on('error', fail);
    sock.on('close', () => fail(Error('the connection closed')));
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const o = JSON.parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        const w = waiting.shift();
        if (w) w.resolve(o);
        else got.push(o);
      }
    });
    const next = (wait) => within(new Promise((res, rej) => {
      if (got.length) res(got.shift());
      else if (failed) rej(failed);
      else waiting.push({ resolve: res, reject: rej });
    }), wait);
    next(ms).then((hello) => {
      clearTimeout(timer);
      resolve({ hello, next, send: (o) => sock.write(`${JSON.stringify({ v: hello?.v, ...o })}\n`), close: () => sock.destroy() });
    }, fail);
  });
}

export const answers = (path) => connect(path).then((c) => {
  c.close();
  return c.hello?.hello === 'deep-hub';
}, () => false);
