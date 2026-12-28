import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, openSync, readSync, closeSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
export const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const BUILT = ['packages/cli/dist/main.js', 'packages/hub/dist/index.js', 'packages/record/dist/index.js', 'packages/asks/dist/index.js'];
const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];

export function unbuilt() {
  const missing = BUILT.filter((file) => !existsSync(join(CHECKOUT, file)));
  return missing.length ? `BLOCKED: ${CHECKOUT} is not built (${missing.join(', ')} missing): run npm ci && npm run build --workspaces, and cargo build -p deep-hook` : null;
}

export const tempHome = () => realpathSync(mkdtempSync('/tmp/dh3389-'));
export const removeHome = (home) => rmSync(home, { recursive: true, force: true });
export const lettersOf = (id) => id.replace(/[^0-9A-Za-z]/g, '');

export function childEnv(home, extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|GIT_|OTEL_|TMUX)/.test(key) || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

export function within(promise, what, ms) {
  let timer;
  const late = new Promise((_, fail) => {
    // deadline: a step the hub never answers fails the test as BLOCKED instead of hanging it
    timer = setTimeout(() => fail(Error(`BLOCKED: ${what}: nothing within ${ms / 1000} s`)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export async function startHub(home, cwd, env) {
  mkdirSync(cwd, { recursive: true });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stderr.setEncoding('utf8').on('data', (text) => (output = (output + text).slice(-20_000)));
  const exited = new Promise((done) => child.once('exit', done));
  const ready = await within(new Promise((done) => {
    let first = '';
    child.stdout.setEncoding('utf8').on('data', (text) => {
      first += text;
      if (!first.includes('\n')) return;
      try {
        done(JSON.parse(first.split('\n')[0]));
      } catch {
        done(null);
      }
    });
    exited.then(() => done(null));
  }), 'the hub\'s ready line', 300_000).catch(() => null);
  const hub = { child, exited, home, root: join(home, '.deepbuild'), socket: ready?.socket ?? join(home, '.deepbuild', 'hub.sock'), output: () => output };
  if (ready?.ready !== true) {
    await stopHub(hub);
    throw Error(`BLOCKED: the hub didn't start: ${output.slice(-1500) || 'it printed no ready line'}`);
  }
  return hub;
}

export async function stopHub(hub) {
  if (hub.child.exitCode === null && hub.child.signalCode === null) hub.child.kill('SIGTERM');
  await within(hub.exited, 'the hub\'s stop', 30_000).catch(() => hub.child.kill('SIGKILL'));
  await hub.exited;
}

export function connect(to, hello) {
  return new Promise((done, fail) => {
    const sock = typeof to === 'string' ? net.connect(to) : to.stdin;
    const heard = typeof to === 'string' ? sock : to.stdout;
    const waiting = new Map();
    const seen = [];
    const wanted = [];
    let buffer = '';
    let calls = 0;
    const conn = {
      role: undefined,
      call: (method, params, ms = 120_000) => within(new Promise((answered) => {
        const id = `c${++calls}`;
        waiting.set(id, answered);
        sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      }), method, ms),
      frame: (what, test, ms) => {
        const at = seen.findIndex(test);
        if (at >= 0) return Promise.resolve(seen.splice(at, 1)[0]);
        return within(new Promise((found) => wanted.push({ test, found })), what, ms);
      },
      close: () => (typeof to === 'string' ? sock.destroy() : undefined),
    };
    heard.setEncoding('utf8');
    sock.on('error', fail);
    heard.on('data', (chunk) => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        let line;
        try {
          line = JSON.parse(buffer.slice(0, at));
        } catch {
          line = {};
        }
        buffer = buffer.slice(at + 1);
        if (line.hello) sock.write(`${JSON.stringify({ v: 1, ...hello })}\n`);
        else if (line.role) {
          conn.role = line.role;
          done(conn);
        } else if (line.error && !line.id) fail(Error(`BLOCKED: the hub refused the ${hello.hello} hello: ${JSON.stringify(line.error)}`));
        else if (line.event) {
          const at2 = wanted.findIndex(({ test }) => test(line.event));
          if (at2 >= 0) wanted.splice(at2, 1)[0].found(line.event);
          else seen.push(line.event);
        } else if (waiting.has(line.id)) {
          waiting.get(line.id)(line);
          waiting.delete(line.id);
        }
      }
    });
  });
}

export async function controlOf(hub) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return within(connect(hub.socket, { hello: 'cli', token }), 'the cli hello', 60_000);
}

export async function settle(hub) {
  const cli = await controlOf(hub);
  try {
    const read = await cli.call('inbox.read', {}, 600_000);
    if (read.error) throw Error(`BLOCKED: inbox.read was refused: ${JSON.stringify(read.error)}`);
  } finally {
    cli.close();
  }
}

export async function subscribed(cli) {
  let end = 0;
  for (;;) {
    const { result, error } = await cli.call('events.read', { after: end, limit: 10_000 });
    if (error) throw Error(`BLOCKED: events.read was refused: ${JSON.stringify(error)}`);
    if (!result.events.length) break;
    end = result.log_pos;
  }
  const { error } = await cli.call('stream.subscribe', { after: end });
  if (error) throw Error(`BLOCKED: stream.subscribe was refused: ${JSON.stringify(error)}`);
  return cli;
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let counter = 0n;
export function ulid() {
  let text = '';
  let value = (BigInt(Date.now()) << 80n) | counter++;
  for (let i = 0; i < 26; i++) {
    text = CROCKFORD[Number(value & 31n)] + text;
    value >>= 5n;
  }
  return text;
}

let seq = BigInt(Date.now()) * 1_000_000n;
export function hook(hub, agentPid, session, transcript, cwd, event, fields = {}, ms = 120_000) {
  const request = {
    v: 1, agent: 'claude-code', event, seq: String(seq += 1000n), id: ulid(), pid: process.pid, ppid: agentPid, matched: [],
    payload: { session_id: session, transcript_path: transcript, cwd, hook_event_name: event, ...fields },
  };
  return within(new Promise((done, fail) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    sock.setEncoding('utf8');
    sock.on('error', fail);
    sock.on('close', () => fail(Error(`BLOCKED: the hub closed the connection of ${event}`)));
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (line.hello) sock.write(`${JSON.stringify(request)}\n`);
        else if ('exit' in line || 'error' in line) {
          sock.destroy();
          if (line.error) fail(Error(`BLOCKED: the hub refused ${event}: ${JSON.stringify(line.error)}`));
          else done(line);
        }
      }
    });
  }), `${event} of ${session}`, ms);
}

export function startOf(pid) {
  return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
}

export function standInAgent(home, socket) {
  const file = join(home, 'agent.pl');
  writeFileSync(file, `use strict; use IO::Socket::UNIX; use IO::Select;
$| = 1;
my $go = <STDIN>;
exit 0 unless defined $go;
my $hub = IO::Socket::UNIX->new(Type => SOCK_STREAM, Peer => $ARGV[0]) or exit 1;
my $ready = IO::Select->new(\\*STDIN, $hub);
while (my @from = $ready->can_read) {
  for my $from (@from) {
    my $n = sysread($from, my $bytes, 65536);
    exit 0 unless $n;
    my $to = $from == $hub ? \\*STDOUT : $hub;
    while (length $bytes) { my $w = syswrite($to, $bytes); exit 0 unless $w; substr($bytes, 0, $w) = ''; }
  }
}
`);
  const child = spawn('/usr/bin/perl', [file, socket], { stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => undefined);
  const gone = new Promise((done) => child.once('exit', done));
  return { pid: child.pid, stdin: child.stdin, stdout: child.stdout, go: () => child.stdin.write('go\n'), stop: async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await gone; } };
}

export function idleAgent() {
  const child = spawn('/bin/sleep', ['3600'], { stdio: 'ignore' });
  const gone = new Promise((done) => child.once('exit', done));
  return { pid: child.pid, stop: async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await gone; } };
}

export function runCli(home, args, env, ms = 180_000) {
  const child = spawn(process.execPath, [CLI, ...args], { cwd: home, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.setEncoding('utf8').on('data', (text) => (stdout += text));
  child.stderr.setEncoding('utf8').on('data', (text) => (stderr += text));
  const ended = new Promise((done) => child.once('exit', (code, signal) => done({ code, signal, stdout, stderr })));
  return within(ended, `deep ${args.join(' ')}`, ms).catch((error) => {
    child.kill('SIGKILL');
    throw error;
  });
}

export function repository(work, files) {
  const git = (...args) => execFileSync('/usr/bin/git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: work, encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin', HOME: work, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' },
  });
  mkdirSync(work, { recursive: true });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(work, path)), { recursive: true });
    writeFileSync(join(work, path), text);
  }
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'the value module and its check');
  git('checkout', '-q', '-b', 'work');
}

export function transcriptOf(path, session, cwd, version) {
  writeFileSync(path, '');
  let before = null;
  const entry = (value) => {
    const uuid = randomUUID();
    appendFileSync(path, `${JSON.stringify({ parentUuid: before, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd, sessionId: session, version, gitBranch: 'work' })}\n`);
    before = uuid;
  };
  return {
    entry,
    assistant: (content, stop) => entry({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomUUID()}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } }),
  };
}

export function readsFrom(file, offset) {
  const size = statSync(file).size;
  if (size <= offset) return [];
  const buffer = Buffer.alloc(size - offset);
  const fd = openSync(file, 'r');
  try {
    readSync(fd, buffer, 0, buffer.length, offset);
  } finally {
    closeSync(fd);
  }
  return buffer.toString('utf8').split('\n').flatMap((line) => {
    try {
      return line ? [JSON.parse(line)] : [];
    } catch {
      return [];
    }
  });
}

export function sqlOf(entry) {
  const text = String(entry.query);
  const at = text.lastIndexOf(' -- [');
  return at >= 0 ? text.slice(0, at) : text;
}

export function openLedger(root) {
  const Database = createRequire(join(CHECKOUT, 'package.json'))('better-sqlite3');
  return new Database(join(root, 'ledger.db'), { readonly: true, fileMustExist: true });
}

export function copyRecord(from, to) {
  cpSync(from, to, { recursive: true, filter: (path) => !path.endsWith('.sock') });
}

export async function draftAskSettings(root) {
  const asks = await import(pathToFileURL(join(CHECKOUT, 'packages/asks/dist/index.js')).href);
  await asks.draftAskSettings(root);
}

export function coveredVersion() {
  return JSON.parse(readFileSync(join(CHECKOUT, 'adapters/claude-code.facts.json'), 'utf8')).versions.at(-1);
}
