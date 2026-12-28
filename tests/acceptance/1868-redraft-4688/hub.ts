import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, statSync, utimesSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const BUILT = ['packages/cli/dist/main.js', 'packages/hub/dist/index.js', 'packages/record/dist/index.js', 'packages/asks/dist/index.js'];
const BUILDS = [
  ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'],
  ['build', '--locked', '--release', '-p', 'deep-hook', '--bin', 'deep-hook'],
];
const START_MS = 600_000;
const STOP_MS = 30_000;
const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];

export const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const short = (v: unknown, n = 600): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let counter = 0n;
export function ulidAt(ms: number): string {
  let text = '';
  let value = (BigInt(ms) << 80n) | counter++;
  for (let i = 0; i < 26; i++) {
    text = CROCKFORD[Number(value & 31n)]! + text;
    value >>= 5n;
  }
  return text;
}

export const folder = (): string => realpathSync(mkdtempSync('/tmp/d1868-'));

function buildEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('GIT_')) env[key] = value;
  return { ...env, RUSTC_WRAPPER: '' };
}

function cargo(args: string[]): Promise<string> {
  return new Promise((done) => {
    const child = spawn('cargo', args, { cwd: REPO, env: buildEnv(), stdio: ['ignore', 'ignore', 'pipe'] });
    let told = '';
    child.stderr.setEncoding('utf8').on('data', (text: string) => { told = (told + text).slice(-8000); });
    child.on('error', (error) => done(`cargo could not run: ${error.message}`));
    child.on('close', (code) => done(code === 0 ? '' : `cargo ${args.join(' ')} exited ${String(code)}: ${told.split('\n').filter((l) => !/Compiling|Blocking waiting|Downloaded|Downloading/.test(l)).join('\n').slice(-3000)}`));
  });
}

async function build(): Promise<void> {
  const missing = BUILT.filter((file) => !existsSync(join(REPO, file)));
  if (missing.length) throw Error(`BLOCKED: this checkout isn't built (${missing.join(', ')} missing): run npm ci and npm run build --workspaces first`);
  const target = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
  if (target !== resolve(REPO, 'target')) {
    throw Error(`BLOCKED: the hub runs the canvas core and deep-hook from ${join(REPO, 'target')} (packages/hub/src/canvas.ts, paths.ts), and CARGO_TARGET_DIR puts cargo's builds at ${target}; run without it`);
  }
  if (existsSync(join(REPO, 'packages', 'hub', 'dist', 'deep-show'))) {
    throw Error('BLOCKED: packages/hub/dist/deep-show is an installed canvas core, which the hub runs in place of this checkout\'s release build');
  }
  for (const args of BUILDS) {
    const error = await cargo(args);
    if (error) throw Error(`BLOCKED: ${error}`);
  }
  const release = join(REPO, 'target', 'release', 'deep-show');
  const debug = join(REPO, 'target', 'debug', 'deep-show');
  if (!existsSync(release)) throw Error(`BLOCKED: cargo built no ${release}`);
  if (existsSync(debug) && statSync(debug).mtimeMs >= statSync(release).mtimeMs) {
    const now = new Date();
    utimesSync(release, now, now);
    console.log(`the hub runs the newer of target/release/deep-show and target/debug/deep-show: the release build is marked newer, so the timed canvas core is the release build`);
  }
  console.log(`the timed canvas core: ${release}, built by cargo ${BUILDS[0]!.join(' ')}`);
}

let building: Promise<void> | undefined;
export const built = (): Promise<void> => (building ??= build());

function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|GIT_|OTEL_|TMUX)/.test(key) || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: `${dirname(process.execPath)}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, LC_ALL: 'C' };
}

export interface Hub { home: string; root: string; socket: string; stop(): Promise<void>; output(): string }

export async function startHub(home: string, cwd: string): Promise<Hub> {
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stderr.setEncoding('utf8').on('data', (text: string) => { output = (output + text).slice(-20_000); });
  const exited = new Promise<void>((done) => child.once('exit', () => done()));
  const first = await new Promise<string>((done) => {
    let text = '';
    // deadline: a hub that never prints its ready line fails the test as BLOCKED instead of hanging it
    const timer = setTimeout(() => done(''), START_MS);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      if (text.includes('\n')) return;
      text += chunk;
      if (!text.includes('\n')) return;
      clearTimeout(timer);
      done(text.split('\n')[0]!);
    });
    void exited.then(() => { clearTimeout(timer); done(''); });
  });
  const stop = async (): Promise<void> => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<'late'>((done) => {
      // deadline: a hub that doesn't end on SIGTERM is killed by the PID this test started it with
      timer = setTimeout(() => done('late'), STOP_MS);
    });
    const ended = await Promise.race([exited.then(() => 'ended' as const), late]);
    clearTimeout(timer);
    if (ended === 'late') child.kill('SIGKILL');
    await exited;
  };
  let ready: Json = null;
  try { ready = JSON.parse(first) as Json; } catch { ready = null; }
  if (!isObject(ready) || ready['ready'] !== true) {
    await stop();
    throw Error(`BLOCKED: the hub didn't start: ${output.slice(-1500) || 'it printed no ready line'}`);
  }
  const socket = typeof ready['socket'] === 'string' ? ready['socket'] : join(home, '.deepbuild', 'hub.sock');
  return { home, root: join(home, '.deepbuild'), socket, stop, output: () => output };
}

function lines(input: Readable, each: (line: JsonObject) => void): void {
  let buffer = '';
  input.setEncoding('utf8');
  input.on('data', (chunk: string) => {
    buffer += chunk;
    for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
      const text = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      let line: Json = null;
      try { line = JSON.parse(text) as Json; } catch { line = null; }
      each(isObject(line) ? line : {});
    }
  });
}

export interface Client { role: string; call(method: string, params: JsonObject): Promise<JsonObject>; close(): void }

function speak(input: Readable, output: Writable, hello: JsonObject, what: string, close: () => void): Promise<Client> {
  return new Promise((done, fail) => {
    const waiting = new Map<string, (line: JsonObject) => void>();
    let calls = 0;
    let role = '';
    const call = (method: string, params: JsonObject): Promise<JsonObject> => new Promise((answered) => {
      const id = `t1868-${++calls}`;
      waiting.set(id, answered);
      output.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    });
    lines(input, (line) => {
      const id = line['id'];
      if (typeof line['hello'] === 'string' && !role) output.write(`${JSON.stringify({ v: 1, ...hello })}\n`);
      else if (typeof line['role'] === 'string' && !role) {
        role = line['role'];
        done({ role, call, close });
      } else if (typeof id === 'string' && waiting.has(id)) {
        const answered = waiting.get(id)!;
        waiting.delete(id);
        answered(line);
      } else if (!role && line['error'] !== undefined) fail(Error(`BLOCKED: the hub refused the ${what} hello: ${short(line['error'])}`));
    });
    input.on('close', () => { if (!role) fail(Error(`BLOCKED: the ${what} connection closed before the hub named its role`)); });
  });
}

function socketClient(path: string, hello: JsonObject, what: string): Promise<Client> {
  const sock = connect(path);
  sock.on('error', () => sock.destroy());
  return speak(sock, sock, hello, what, () => sock.destroy());
}

export const appClient = (hub: Hub): Promise<Client> => socketClient(hub.socket, { hello: 'app', token: readFileSync(join(hub.root, 'app', 'hub.token'), 'utf8').trim() }, 'app');
const cliClient = (hub: Hub): Promise<Client> => socketClient(hub.socket, { hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() }, 'cli');

export function resultOf(line: JsonObject, what: string): JsonObject {
  const result = line['result'];
  if (isObject(result)) return result;
  throw Error(`BLOCKED: the hub gave no result to ${what}: ${short(line['error'] ?? line, 1500)}`);
}

export async function settle(hub: Hub): Promise<void> {
  const cli = await cliClient(hub);
  try {
    resultOf(await cli.call('inbox.read', {}), 'inbox.read');
  } finally {
    cli.close();
  }
}

let seq = BigInt(Date.now()) * 1_000_000n;
export function sessionStart(hub: Hub, agentPid: number, session: string, transcript: string, cwd: string): Promise<JsonObject> {
  seq += 1000n;
  const request = {
    v: 1, agent: 'claude-code', event: 'SessionStart', seq: String(seq), id: ulidAt(Date.now()), pid: process.pid, ppid: agentPid, matched: [],
    payload: { session_id: session, transcript_path: transcript, cwd, hook_event_name: 'SessionStart', source: 'startup' },
  };
  return new Promise((done, fail) => {
    const sock = connect(hub.socket);
    sock.on('error', (error) => fail(Error(`BLOCKED: SessionStart's connection: ${error.message}`)));
    sock.on('close', () => fail(Error('BLOCKED: the hub closed SessionStart\'s connection before it answered')));
    lines(sock, (line) => {
      if (typeof line['hello'] === 'string') sock.write(`${JSON.stringify(request)}\n`);
      else if ('exit' in line) {
        done(line);
        sock.destroy();
      } else if ('error' in line) {
        fail(Error(`BLOCKED: the hub refused SessionStart: ${short(line['error'])}`));
        sock.destroy();
      }
    });
  });
}

const PROXY = "const net=require('node:net');process.stdin.once('data',()=>{const s=net.connect(process.argv[1]);s.on('error',()=>process.exit(1));s.on('close',()=>process.exit(0));s.pipe(process.stdout);process.stdin.pipe(s);});";

export interface StandIn { pid: number; mcp(cwd: string): Promise<Client>; stop(): Promise<void> }

export function standIn(socket: string): StandIn {
  const child = spawn(process.execPath, ['-e', PROXY, socket], { stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => undefined);
  const gone = new Promise<void>((done) => child.once('exit', () => done()));
  const pid = child.pid;
  if (pid === undefined) throw Error('BLOCKED: the stand-in agent process did not start');
  const stop = async (): Promise<void> => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await gone;
  };
  const mcp = (cwd: string): Promise<Client> => {
    const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
    const client = speak(child.stdout, child.stdin, { hello: 'mcp', parent: { pid, start }, cwd }, 'mcp', () => child.stdin.end());
    child.stdin.write('go\n');
    return client;
  };
  return { pid, mcp, stop };
}
