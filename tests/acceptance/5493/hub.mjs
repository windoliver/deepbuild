import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './boundary.mjs';

export const CLI = join(ROOT, 'packages/cli/dist/main.js');
const SETTLE_MS = 5_000;
const READY_MS = 300_000;

function childEnv(home, preloads) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|OTEL_|ANTHROPIC|OPENAI|AWS_|GH_|GITHUB_|AI_AGENT|NODE_OPTIONS|NODE_TEST|NODE_EXTRA_CA_CERTS|VITEST|TMPDIR)/.test(key)) continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: [dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
    NO_COLOR: '1', LC_ALL: 'C', NODE_OPTIONS: preloads.map((file) => `--import=${pathToFileURL(file).href}`).join(' ') };
}

export function freshHome(claudeEnv) {
  const tmp = realpathSync(mkdtempSync('/tmp/d5493-'));
  const home = join(tmp, 'home');
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  mkdirSync(join(home, '.claude'), { recursive: true });
  if (claudeEnv) writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify({ env: claudeEnv }));
  return { tmp, home, remove: () => rmSync(tmp, { recursive: true, force: true }) };
}

export function loadLogger(at) {
  const log = join(at.tmp, 'loads.log');
  const file = join(at.tmp, 'loads.mjs');
  writeFileSync(file, `import { registerHooks } from 'node:module';\nimport { appendFileSync } from 'node:fs';\nregisterHooks({ load(url, context, next) { appendFileSync(${JSON.stringify(log)}, url + '\\n'); return next(url, context); } });\n`);
  return { file, loaded: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []) };
}

export function preloadOf(at, name, text) {
  const file = join(at.tmp, `${name}.mjs`);
  writeFileSync(file, text);
  return file;
}

export async function startHub(at, preloads = []) {
  if (!existsSync(CLI)) throw Error('BLOCKED: packages/cli/dist/main.js is missing; build the CLI, the hub and their packages first');
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: at.tmp, env: childEnv(at.home, preloads), stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { errors = (errors + d).slice(-4000); });
  const exited = new Promise((done) => child.once('exit', done));
  const ready = await new Promise((done, fail) => {
    let out = '';
    const timer = setTimeout(() => fail(Error(`BLOCKED: the hub was not ready within ${READY_MS} ms: ${errors}`)), READY_MS);
    child.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      for (const line of out.split('\n')) { try { const v = JSON.parse(line); if (v.ready === true) { clearTimeout(timer); done(v); return; } } catch { } }
    });
    child.once('exit', (code, signal) => { clearTimeout(timer); fail(Error(`BLOCKED: the hub exited before it was ready (${code ?? signal}): ${errors}`)); });
  });
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await Promise.race([exited, new Promise((done) => setTimeout(done, 60_000).unref())]);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  };
  return { child, socket: String(ready.socket), root: join(at.home, '.deepbuild'), stop, errors: () => errors };
}

export const settle = () => new Promise((done) => setTimeout(done, SETTLE_MS));

export function control(hub, method, params = {}, ms = 60_000) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const sock = net.connect(hub.socket);
    let buffer = '', step = 0;
    const timer = setTimeout(() => { sock.destroy(); fail(Error(`no reply to ${method} within ${ms} ms`)); }, ms);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); fail(error); });
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line;
        try { line = JSON.parse(buffer.slice(0, i)); } catch { line = undefined; }
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
        else if (step === 1 && line?.role !== undefined) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (step === 2 && line?.id === 1) { clearTimeout(timer); sock.end(); if (line.error) fail(Error(`${method}: ${JSON.stringify(line.error)}`)); else done(line.result); }
      }
    });
  });
}
