import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { accessSync, constants, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const NODE = process.execPath;
export const BUILD_MS = 3_600_000;
export const AC1 = '#1846.49ce8d84';
export const AC2 = '#1846.3379c357';
export const NAMED = ['ask.answer', 'ask.confirm', 'device.pair', 'views.installed', 'command.run', 'agents.read'];

export type Line = Record<string, unknown>;
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};

export const blocked = (why: string) => Error(`BLOCKED: ${why}`);

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; timedOut: boolean }
export const shown = (r: Ran) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''}\nstdout: ${JSON.stringify(r.stdout.slice(0, 2000))}\nstderr: ${JSON.stringify(r.stderr.slice(-2000))}`;

export function run(command: string, args: readonly string[], o: { env: NodeJS.ProcessEnv; cwd: string; timeoutMs: number }): Promise<Ran> {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs); // deadline: bounds one child's run at timeoutMs
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('error', (error) => { stderr += `\n[spawn failed: ${error.message}]`; });
    child.on('close', (code, signal) => { clearTimeout(timer); done({ code, signal, stdout, stderr, timedOut }); });
  });
}

const made: string[] = [];
export function tempDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/${prefix}`));
  made.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

let app: Promise<string> | undefined;
export function appBinary(): Promise<string> {
  app ??= (async () => {
    if (process.platform !== 'darwin') throw blocked(`the app runs on macOS only; this is ${process.platform}`);
    const supplied = process.env.DEEP_BIN_DIR;
    const path = supplied === undefined ? join(REPO, 'target', 'debug', 'deep-app') : join(resolve(supplied), 'deep-app');
    if (supplied === undefined) {
      const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${dirname(NODE)}:${process.env.PATH ?? ''}` };
      delete env.CARGO_TARGET_DIR;
      const built = await run(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-q', '-p', 'deep-app', '--bin', 'deep-app'], { cwd: REPO, env, timeoutMs: BUILD_MS });
      if (built.code !== 0) throw blocked(`cargo build -p deep-app --bin deep-app failed: ${shown(built)}`);
    }
    try {
      accessSync(path, constants.X_OK);
    } catch {
      throw blocked(`deep-app is missing or not executable at ${path}`);
    }
    return path;
  })();
  return app;
}

export interface Home { tmp: string; home: string; root: string }
export function setUpHome(): Home {
  const tmp = tempDir('da1846-');
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'control.token'), `${randomBytes(16).toString('hex')}\n`, { mode: 0o600 });
  return { tmp, home, root };
}

export function childEnv(h: Home): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|GIT_|npm_|ANTHROPIC|OPENAI)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  env.HOME = h.home;
  env.XDG_CONFIG_HOME = join(h.home, '.config');
  env.XDG_CACHE_HOME = join(h.home, '.cache');
  env.PATH = `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`;
  env.LC_ALL = 'C';
  env.DEEP_APP_APPEARANCE = 'light';
  return env;
}

export interface Hello { contract: string; features: string[] }
export interface StandInHub { lines: Line[]; calls: () => string[]; hello: Hello; close: () => Promise<void> }
export function standInHub(socket: string, hello: Hello): Promise<StandInHub> {
  mkdirSync(dirname(socket), { recursive: true });
  const lines: Line[] = [];
  const sockets = new Set<net.Socket>();
  const server = net.createServer((s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
    s.on('error', () => undefined);
    s.write(`${JSON.stringify({ v: 1, hello: 'deep-hub', hub: 'stand-in-hub-1846', start: 'stand-in-hub-start', contract: hello.contract, features: hello.features })}\n`);
    let buffer = '';
    s.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const raw = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        const line = parseObject(raw) ?? { unparsed: raw };
        lines.push(line);
        if (line.hello === 'app') s.write(`${JSON.stringify({ v: 1, role: 'app' })}\n`);
        else if (typeof line.method === 'string') {
          const reply = hello.features.includes(line.method)
            ? { v: 1, id: line.id, result: { events: [], asks: [], log_pos: 0 } }
            : { v: 1, id: line.id, error: { code: 'unknown_method', retryable: false, remediation: `this hub has no method ${line.method}`, path: 'method', actual: line.method, evidence: [] } };
          s.write(`${JSON.stringify(reply)}\n`);
        }
      }
    });
  });
  const close = () => new Promise<void>((done) => {
    for (const s of sockets) s.destroy();
    server.close(() => done());
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(socket, () => done({ lines, hello, close, calls: () => lines.filter((l) => typeof l.method === 'string').map((l) => l.method as string) }));
  });
}

export interface Needs { contract: string; features: string[] }
export async function hubNeeds(app: string): Promise<{ needs?: Needs; ran: Ran }> {
  const h = setUpHome();
  const ran = await run(app, ['--hub-needs'], { env: childEnv(h), cwd: h.tmp, timeoutMs: 60_000 });
  const line = parseObject(ran.stdout.trim().split('\n').at(-1) ?? '');
  if (ran.code !== 0 || !line || typeof line.contract !== 'string' || !Array.isArray(line.features) || !line.features.every((f) => typeof f === 'string')) return { ran };
  return { needs: { contract: line.contract, features: line.features as string[] }, ran };
}

export async function hubCheck(app: string, hello: Hello): Promise<{ ran: Ran; hub: StandInHub }> {
  const h = setUpHome();
  const hub = await standInHub(join(h.root, 'hub.sock'), hello);
  const ran = await run(app, ['--hub-check'], { env: childEnv(h), cwd: h.tmp, timeoutMs: 120_000 });
  await hub.close();
  return { ran, hub };
}
