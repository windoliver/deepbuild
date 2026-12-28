import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { connect, type Socket } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const BUILT = ['packages/cli/dist/main.js', 'packages/hub/dist/index.js', 'packages/record/dist/index.js'];
const START_MS = 180_000;
const STOP_MS = 30_000;
const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];

export const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const short = (v: unknown, n = 800): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

const made: string[] = [];
export function folder(): string {
  const dir = realpathSync(mkdtempSync('/tmp/d3914r-'));
  made.push(dir);
  return dir;
}
export function removeFolders(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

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
  const missing = BUILT.filter((file) => !existsSync(join(REPO, file)));
  if (missing.length) throw Error(`BLOCKED: this checkout isn't built (${missing.join(', ')} missing): run npm ci and npm run build --workspaces first`);
  if (!existsSync('/bin/sh')) throw Error('BLOCKED: /bin/sh, which the runs here start, is missing');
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

export interface Client {
  role: string;
  call(method: string, params: JsonObject): Promise<JsonObject>;
  subscribe(each: (event: JsonObject) => void): Promise<JsonObject>;
  close(): void;
}

function open(path: string, hello: JsonObject, what: string): Promise<Client> {
  const sock: Socket = connect(path);
  sock.on('error', () => sock.destroy());
  return new Promise((done, fail) => {
    const waiting = new Map<string, (line: JsonObject) => void>();
    const streams = new Map<string, (event: JsonObject) => void>();
    let calls = 0;
    let role = '';
    let buffer = '';
    const send = (method: string, params: JsonObject): [string, Promise<JsonObject>] => {
      const id = `t3914r-${++calls}`;
      const answered = new Promise<JsonObject>((answer) => waiting.set(id, answer));
      sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      return [id, answered];
    };
    const client: Client = {
      get role() { return role; },
      call: (method, params) => send(method, params)[1],
      subscribe: (each) => {
        const [id, answered] = send('stream.subscribe', { after: 0 });
        streams.set(id, each);
        return answered;
      },
      close: () => sock.destroy(),
    };
    const take = (line: JsonObject): void => {
      const id = line['id'];
      if (typeof line['hello'] === 'string' && !role) sock.write(`${JSON.stringify({ v: 1, ...hello })}\n`);
      else if (typeof line['role'] === 'string' && !role) {
        role = line['role'];
        done(client);
      } else if (typeof id === 'string' && isObject(line['event']) && streams.has(id)) streams.get(id)!(line['event']);
      else if (typeof id === 'string' && waiting.has(id)) {
        const answer = waiting.get(id)!;
        waiting.delete(id);
        answer(line);
      } else if (!role && line['error'] !== undefined) fail(Error(`BLOCKED: the hub refused the ${what} hello: ${short(line['error'])}`));
    };
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const text = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        let line: Json = null;
        try { line = JSON.parse(text) as Json; } catch { line = null; }
        take(isObject(line) ? line : {});
      }
    });
    sock.on('close', () => { if (!role) fail(Error(`BLOCKED: the ${what} connection closed before the hub named its role`)); });
  });
}

function token(file: string, what: string): string {
  if (!existsSync(file)) throw Error(`BLOCKED: the hub wrote no ${what} at ${file}`);
  return readFileSync(file, 'utf8').trim();
}

export function client(hub: Hub, role: 'cli' | 'app'): Promise<Client> {
  const file = role === 'app' ? join(hub.root, 'app', 'hub.token') : join(hub.root, 'control.token');
  return open(hub.socket, { hello: role, token: token(file, role === 'app' ? "app's token" : 'control token') }, role);
}

export interface Watch { events: JsonObject[]; finished(run: string, ms: number): Promise<boolean>; close(): void }

const runOf = (event: JsonObject): string | undefined => {
  const data = event['data'];
  if (isObject(data) && typeof data['run'] === 'string') return data['run'];
  return typeof event['subject'] === 'string' ? event['subject'] : undefined;
};
export const runsStarted = (events: JsonObject[]): string[] => events.filter((e) => e['kind'] === 'run.started').map((e) => runOf(e) ?? short(e, 200));

export async function watch(hub: Hub): Promise<Watch> {
  const cli = await client(hub, 'cli');
  const events: JsonObject[] = [];
  const wakes = new Set<() => void>();
  const subscribed = await cli.subscribe((event) => {
    events.push(event);
    for (const wake of [...wakes]) wake();
  });
  if (!isObject(subscribed['result'])) throw Error(`BLOCKED: the hub refused the stream subscribe: ${short(subscribed)}`);
  const finished = (run: string, ms: number): Promise<boolean> => new Promise((done) => {
    const seen = (): boolean => events.some((e) => e['kind'] === 'run.finished' && runOf(e) === run);
    if (seen()) return done(true);
    const wake = (): void => {
      if (!seen()) return;
      wakes.delete(wake);
      clearTimeout(timer);
      done(true);
    };
    // deadline: a run whose finish never reaches the stream ends the wait instead of hanging the test
    const timer = setTimeout(() => { wakes.delete(wake); done(false); }, ms);
    wakes.add(wake);
  });
  return { events, finished, close: () => cli.close() };
}
