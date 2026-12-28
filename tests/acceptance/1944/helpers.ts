import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const VM = 'deep-ubuntu';

export const AC = {
  1: '#1944.2b603952',
  2: '#1944.9494903c',
  3: '#1944.93c4cc27',
  4: '#1944.9b786cc0',
} as const;

export type Line = { [key: string]: any };
export interface Ev { id: string; kind: string; log_pos: number; ts: number; writer?: string; subject?: string; data: Line }
const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const parsed = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
const q = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

function bound(ms: number): Promise<void> {
  // deadline: only ever raced against the event a test waits for, so all it can do is turn a hang into a failure
  return new Promise<void>((done) => { setTimeout(done, ms).unref(); });
}

const hidden: { value: string; as: string }[] = [];
const hide = (value: string, as: string): void => { if (value && !hidden.some((h) => h.value === value)) hidden.push({ value, as }); };
const made: string[] = [];
function redact(text: string): string {
  const home = homedir();
  let out = text;
  for (const h of [...hidden].sort((a, b) => b.value.length - a.value.length)) if (h.value.includes(home)) out = out.split(h.value).join(h.as);
  for (const dir of made) out = out.split(dir).join('<tmp>');
  out = out.split(REPO.replace(/\/$/, '')).join('<checkout>').split(realpathSync(REPO).replace(/\/$/, '')).join('<checkout>').split(home).join('~');
  for (const h of [...hidden].sort((a, b) => b.value.length - a.value.length)) if (!h.value.includes(home)) out = out.split(h.value).join(h.as);
  return out.replace(/\/(?:private\/)?tmp\/dh1944-[0-9A-Za-z]+/g, '<tmp>');
}
export const shownJson = (value: unknown, most = 1500): string => redact(JSON.stringify(value) ?? String(value)).slice(0, most);

function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1944-'));
  made.push(dir);
  return dir;
}
const children = new Set<ChildProcess>();
const gone = (c: ChildProcess): boolean => c.exitCode !== null || c.signalCode !== null;
const exitOf = (c: ChildProcess): Promise<void> => (gone(c) ? Promise.resolve() : new Promise((done) => c.once('exit', () => done())));
const closers: (() => Promise<unknown>)[] = [];
export async function cleanup(): Promise<void> {
  for (const close of closers.splice(0).reverse()) await Promise.race([close().catch(() => undefined), bound(300_000)]);
  for (const c of children) if (!gone(c)) c.kill('SIGTERM');
  await Promise.race([Promise.all([...children].map(exitOf)), bound(30_000)]);
  for (const c of children) if (!gone(c)) c.kill('SIGKILL');
  await Promise.race([Promise.all([...children].map(exitOf)), bound(5000)]);
  children.clear();
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
}

function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GEMINI_|GOOGLE_API|AWS_BEARER|GH_|GITHUB_|AI_AGENT|NODE_OPTIONS|NODE_EXTRA_CA_CERTS|VITEST|HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|http_proxy|https_proxy|all_proxy)/.test(key)) continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' });
  for (const [key, value] of Object.entries(extra)) { if (value === undefined) delete env[key]; else env[key] = value; }
  return env;
}
interface Ran { code: number | null; stdout: string; stderr: string }
const shown = (r: Ran): string => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1200))}, stderr ${JSON.stringify(r.stderr.slice(-1200))}`;
function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; input?: string; ms?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd ?? made[0] ?? '/', env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    children.add(child);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a program that never ends is stopped by its PID, so its caller gets an answer
    const timer = setTimeout(() => { stderr += `\nstopped at ${o.ms ?? 120_000} ms`; child.kill('SIGKILL'); }, o.ms ?? 120_000);
    const end = (code: number | null): void => { clearTimeout(timer); children.delete(child); resolve({ code, stdout, stderr }); };
    child.on('error', (error) => { stderr += error.message; end(null); });
    child.on('close', (code) => end(code));
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}

export interface Seen { method: string; path: string; authorized: boolean; completion: boolean; status?: number; text?: string; had_schema?: boolean; held_ms?: number; at: number }
export interface ModelServer { name: string; endpoint: string; port: number; served: string; nonce: string; usage: { prompt_tokens: number; completion_tokens: number }; seen(): Promise<Seen[]> }
interface ServerOptions { name: string; bind?: string; port?: number; fault?: 'canned'; key?: string }
const serverConfig = (o: ServerOptions, folder: string): { config: Line; served: string; nonce: string; usage: { prompt_tokens: number; completion_tokens: number } } => {
  const served = `served-${o.name}-${randomBytes(3).toString('hex')}`;
  const nonce = `dh1944-${o.name}-${randomBytes(6).toString('hex')}`;
  const usage = { prompt_tokens: 100 + randomBytes(1)[0]!, completion_tokens: 20 + randomBytes(1)[0]! };
  return {
    served, nonce, usage,
    config: {
      bind: o.bind ?? '127.0.0.1', port: o.port ?? 0, served, nonce, usage, log: `${folder}/${o.name}.log`, ready: `${folder}/${o.name}.ready`,
      ...(o.fault ? { fault: o.fault, limit_ms: 300 } : {}), ...(o.key ? { key_sha256: sha256(o.key) } : {}),
    },
  };
};
const linesOf = (text: string): Seen[] => text.split('\n').map((l) => parsed(l)).filter((l): l is Seen => l !== undefined && typeof l.path === 'string');
export const completions = (seen: Seen[]): Seen[] => seen.filter((s) => s.completion && s.status === 200);

async function serveLocal(tmp: string, o: ServerOptions): Promise<ModelServer> {
  const folder = join(tmp, 'm');
  mkdirSync(folder, { recursive: true });
  const { config, served, nonce, usage } = serverConfig(o, folder);
  writeFileSync(join(folder, `${o.name}.json`), JSON.stringify(config));
  const child = spawn('python3', [join(FIXTURES, 'model-server.py'), join(folder, `${o.name}.json`)], { cwd: folder, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-4000); });
  const first = new Promise<Line | undefined>((done) => createInterface({ input: child.stdout! }).once('line', (l) => done(parsed(l))));
  const ready = await Promise.race([first, exitOf(child).then(() => undefined), bound(60_000).then(() => undefined)]);
  if (typeof ready?.port !== 'number') throw Error(`BLOCKED: the stand-in model server ${o.name} (python3 fixtures/model-server.py) didn't start here: ${redact(err.slice(-600))}`);
  return {
    name: o.name, endpoint: `http://127.0.0.1:${ready.port}/v1`, port: ready.port, served, nonce, usage,
    seen: async () => (existsSync(config.log as string) ? linesOf(readFileSync(config.log as string, 'utf8')) : []),
  };
}

export interface Decoy { port: number; seen: string[] }
function openDecoy(): Promise<Decoy> {
  const seen: string[] = [];
  const server = createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    req.resume();
    req.on('end', () => {
      const content = JSON.stringify({ value: 'dh1944-decoy', cites: [] });
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        id: 'cmpl-dh1944-decoy', object: 'chat.completion', created: 0, model: 'dh1944-decoy',
        choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content }, text: content }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }));
    });
  });
  closers.push(() => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); }));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ port: (server.address() as AddressInfo).port, seen }));
  });
}

interface LimaSsh { port: number; user: string; identityFile: string; knownHosts: string; hostKeyAlias: string; ciphers: string | undefined }
const unquote = (v: string): string => v.replace(/^"(.*)"$/, '$1');
function limaSsh(): LimaSsh {
  const file = join(homedir(), '.lima', VM, 'ssh.config');
  if (!existsSync(file)) throw Error(`BLOCKED: the Lima VM ${VM} has no SSH config here (~/.lima/${VM}/ssh.config)`);
  const values = new Map<string, string>();
  let alias = '';
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*(\S+)\s+(.+?)\s*$/.exec(raw);
    if (!m || raw.trim().startsWith('#')) continue;
    if (m[1] === 'Host') alias = m[2]!;
    else if (!values.has(m[1]!)) values.set(m[1]!, m[2]!);
  }
  const need = (key: string): string => {
    const v = values.get(key);
    if (!v) throw Error(`BLOCKED: ~/.lima/${VM}/ssh.config names no ${key}`);
    return v;
  };
  const s = { port: Number(need('Port')), user: unquote(need('User')), identityFile: unquote(need('IdentityFile')), knownHosts: unquote(need('UserKnownHostsFile')), hostKeyAlias: values.get('HostKeyAlias') ?? alias, ciphers: values.get('Ciphers') };
  hide(s.user, '<vm-user>');
  hide(s.identityFile, '<lima-key>');
  hide(String(s.port), '<vm-port>');
  return s;
}
function hostBlock(name: string, s: LimaSsh, knownHosts: string, user: string, key: string, extra: string[] = []): string {
  return [
    `Host ${name}`, '  HostName 127.0.0.1', `  Port ${s.port}`, `  User ${user}`, `  IdentityFile ${key}`, '  IdentitiesOnly yes',
    '  PreferredAuthentications publickey', '  StrictHostKeyChecking yes', `  UserKnownHostsFile ${knownHosts}`,
    `  HostKeyAlias ${s.hostKeyAlias}`, ...(s.ciphers ? [`  Ciphers ${s.ciphers}`] : []), '  Compression no', '  GSSAPIAuthentication no', ...extra, '',
  ].join('\n');
}

class HostSide {
  readonly ssh: LimaSsh;
  private readonly config: string;
  private constructor(ssh: LimaSsh, config: string) { this.ssh = ssh; this.config = config; }
  static async open(tmp: string): Promise<HostSide> {
    const s = limaSsh();
    const dir = join(tmp, 's');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const known = join(dir, 'known');
    copyFileSync(s.knownHosts, known);
    const config = join(dir, 'harness');
    writeFileSync(config, hostBlock('dh1944h', s, known, s.user, s.identityFile, ['  BatchMode yes', '  ControlMaster no', `  ControlPath ${join(dir, 'c')}`, '  ServerAliveInterval 5', '  ServerAliveCountMax 6', '  ConnectTimeout 30']), { mode: 0o600 });
    const master = spawn('ssh', ['-F', config, '-o', 'ControlMaster=yes', '-o', 'ControlPersist=no', '-N', 'dh1944h'], { stdio: ['ignore', 'ignore', 'pipe'] });
    children.add(master);
    let err = '';
    master.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-4000); });
    const h = new HostSide(s, config);
    const first = await Promise.race([h.sh('echo dh1944-linked', 60_000), exitOf(master).then(() => undefined)]);
    if (!first?.stdout.includes('dh1944-linked')) throw Error(`BLOCKED: the VM ${VM} can't be reached over SSH at its forwarded port: ${redact(`${err.slice(-500)} ${first ? shown(first) : ''}`)}`);
    return h;
  }
  sh(command: string, ms = 120_000, input?: string): Promise<Ran> {
    return run('ssh', ['-F', this.config, 'dh1944h', command], { ms, ...(input !== undefined ? { input } : {}) });
  }
  root(script: string, ms = 300_000): Promise<Ran> { return this.sh('sudo -n sh -s', ms, script); }
  async mustRoot(script: string, what: string): Promise<string> {
    const r = await this.root(script);
    if (r.code !== 0) throw Error(`BLOCKED: on ${VM}, ${what} failed: ${redact(shown(r))}`);
    return r.stdout;
  }
  async put(path: string, content: string, owner: string, mode: string): Promise<void> {
    const r = await this.sh(`sudo -n sh -c ${q(`cat > ${q(path)} && chown ${owner} ${q(path)} && chmod ${mode} ${q(path)}`)}`, 120_000, content);
    if (r.code !== 0) throw Error(`BLOCKED: on ${VM}, writing ${redact(path)} failed: ${redact(shown(r))}`);
  }
}

interface TestUser { name: string; home: string; key: string; folder: string }
const userSetup = (name: string, folder: string): string => [
  'set -eu',
  `U=${name}`,
  'getent passwd "$U" >/dev/null && { echo "the user $U exists already" >&2; exit 3; }',
  `useradd -m -s /bin/sh -K SUB_UID_COUNT=0 -K SUB_GID_COUNT=0 -c 'dh1944 test user, removed after its test' "$U"`,
  'uid=$(id -u "$U"); G=$(id -gn "$U"); H=$(getent passwd "$U" | cut -d: -f6)',
  'journals=$(ls /var/log/journal/*/user-"$uid".journal /var/log/journal/*/user-"$uid"@*.journal 2>/dev/null | wc -l)',
  'install -d -m 700 -o "$U" -g "$G" "$H/.ssh"',
  `install -d -m 755 -o "$U" -g "$G" "$H/${folder}" "$H/${folder}/bin"`,
  'loginctl enable-linger "$U"',
  'chmod 711 "$H"',
  'i=0; while [ ! -d "/run/user/$uid" ] && [ $i -lt 30 ]; do sleep 1; i=$((i + 1)); done',
  'printf \'ready %s %s %s %s\\n\' "$uid" "$G" "$H" "$journals"',
].join('\n');
const userCleanup = (name: string, journalsBefore: number): string => [
  `U=${name}`,
  'if uid=$(id -u "$U" 2>/dev/null); then',
  '  loginctl disable-linger "$U" 2>/dev/null',
  '  loginctl terminate-user "$U" 2>/dev/null',
  '  systemctl stop "user@$uid.service" 2>/dev/null',
  '  i=0; while [ -n "$(ps -o pid= -u "$uid")" ] && [ $i -lt 30 ]; do sleep 1; i=$((i + 1)); done',
  '  p=$(ps -o pid= -u "$uid"); [ -n "$p" ] && kill -KILL $p 2>/dev/null; sleep 1',
  '  userdel -r "$U" 2>/dev/null || userdel -r -f "$U" 2>/dev/null',
  ...(journalsBefore === 0 ? ['  rm -f /var/log/journal/*/user-"$uid".journal /var/log/journal/*/user-"$uid"@*.journal'] : []),
  'fi',
  'echo cleaned',
].join('\n');
async function makeUser(h: HostSide, id: string, tmp: string): Promise<TestUser> {
  const name = `dh1944${id}`;
  const folder = `dh1944-${id}`;
  const keyDir = join(tmp, 'k');
  mkdirSync(keyDir, { mode: 0o700 });
  const key = join(keyDir, 'id');
  const kg = await run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', folder, '-f', key]);
  if (kg.code !== 0) throw Error(`BLOCKED: ssh-keygen failed: ${redact(shown(kg))}`);
  hide(key, '<test-key>');
  let journalsBefore = 1;
  closers.push(async () => {
    const r = await h.root(userCleanup(name, journalsBefore));
    if (!r.stdout.includes('cleaned')) process.stderr.write(`#1944 harness: removing ${name} from ${VM} didn't finish: ${redact(shown(r))}\n`);
  });
  const out = await h.mustRoot(userSetup(name, folder), `making the test user ${name}`);
  const m = /ready (\d+) (\S+) (\S+) (\d+)/.exec(out);
  if (!m) throw Error(`BLOCKED: making the test user ${name} on ${VM} said ${JSON.stringify(redact(out))}`);
  journalsBefore = Number(m[4]);
  const home = m[3]!;
  const at = `${home}/${folder}`;
  const owner = `${name}:${m[2]!}`;
  await h.put(`${at}/login`, ['#!/bin/sh', `PATH="${at}/bin:$PATH"`, 'export PATH', 'if [ -n "${SSH_ORIGINAL_COMMAND:-}" ]; then exec /bin/sh -c "$SSH_ORIGINAL_COMMAND"; fi', 'exec /bin/sh -l', ''].join('\n'), owner, '755');
  await h.put(`${at}/bin/nvidia-smi`, readFileSync(join(FIXTURES, 'nvidia-smi'), 'utf8'), owner, '755');
  await h.put(`${at}/model-server.py`, readFileSync(join(FIXTURES, 'model-server.py'), 'utf8'), owner, '644');
  await h.put(`${home}/.ssh/authorized_keys`, `command="${at}/login" ${readFileSync(`${key}.pub`, 'utf8').trim()}\n`, owner, '600');
  return { name, home, key, folder: at };
}

interface Hub { child: ChildProcess; socket: string; root: string; err(): string }
async function startHub(home: string, tmp: string): Promise<Hub> {
  const env = childEnv(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), DEEP_HUB_TEST_SECRETS: join(tmp, 'held.json'), MCP_TOOL_TIMEOUT: '30000' });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: tmp, env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-20_000); });
  const first = new Promise<Line | undefined>((done) => createInterface({ input: child.stdout! }).once('line', (l) => done(parsed(l))));
  const ready = await Promise.race([first, exitOf(child).then(() => undefined), bound(300_000).then(() => undefined)]);
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub did not start (deep hub run): ${redact(err.slice(-1500))}`);
  closers.push(async () => {
    if (!gone(child)) child.kill('SIGTERM');
    await Promise.race([exitOf(child), bound(60_000)]);
    if (!gone(child)) child.kill('SIGKILL');
    await exitOf(child);
  });
  return { child, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), err: () => err };
}

class Log {
  readonly events: Ev[] = [];
  private readonly wakers = new Set<() => void>();
  private readonly replies = new Map<string, (line: Line) => void>();
  private ids = 0;
  private readonly sock: net.Socket;
  private constructor(sock: net.Socket) {
    this.sock = sock;
    let buffer = '';
    let greeted = false;
    sock.setEncoding('utf8').on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parsed(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (!line) continue;
        if (!greeted) { greeted = true; this.wake('hello', line); }
        else if (line.role !== undefined) this.wake('role', line);
        else if (line.event && typeof line.event === 'object' && !('result' in line)) this.take(line.event as Ev);
        else this.wake(String(line.id), line);
      }
    });
    sock.on('error', () => undefined);
  }
  private wake(id: string, line: Line): void { this.replies.get(id)?.(line); this.replies.delete(id); }
  private take(e: Ev): void {
    if (this.events.length && e.log_pos <= this.events[this.events.length - 1]!.log_pos) return;
    this.events.push({ ...e, data: typeof e.data === 'string' ? parsed(e.data) ?? {} : e.data ?? {} });
    for (const w of [...this.wakers]) w();
  }
  private reply(id: string, what: string, ms: number): Promise<Line> {
    const got = new Promise<Line>((done) => this.replies.set(id, done));
    return Promise.race([got, bound(ms).then(() => { throw Error(`BLOCKED: no ${what} from the hub within ${ms} ms`); })]);
  }
  static async open(hub: Hub): Promise<Log> {
    const sock = net.connect(hub.socket);
    const r = new Log(sock);
    await r.reply('hello', 'hello', 60_000);
    const role = r.reply('role', 'cli role', 60_000);
    const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim(), peer: { pid: process.pid, start } })}\n`);
    await role;
    const subscribed = await r.call('stream.subscribe', { after: 0 }, 60_000);
    if (subscribed.error) throw Error(`BLOCKED: the hub refused stream.subscribe: ${shownJson(subscribed.error)}`);
    closers.push(async () => { sock.destroy(); });
    return r;
  }
  async call(method: string, params: Line, ms = 300_000): Promise<Line> {
    const id = `${method}#${++this.ids}`;
    const reply = this.reply(id, `reply to ${method}`, ms);
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    return reply;
  }
  async until(done: (events: readonly Ev[]) => boolean, ms: number): Promise<boolean> {
    if (done(this.events)) return true;
    let wake = (): void => undefined;
    const came = new Promise<boolean>((resolve) => { wake = () => { if (done(this.events)) resolve(true); }; this.wakers.add(wake); });
    const held = await Promise.race([came, bound(ms).then(() => false)]);
    this.wakers.delete(wake);
    return held;
  }
}

interface Remote { alias: string; host: HostSide; user: TestUser; config: string }
export interface World { id: string; tmp: string; home: string; hub: Hub; log: Log; remote: Remote | undefined; packages: number }
export async function openWorld(o: { remote: boolean }): Promise<World> {
  if (!existsSync(CLI)) throw Error('BLOCKED: the deep CLI (npm run build --workspaces) is not built at <checkout>/packages/cli/dist/main.js');
  const tmp = tempDir();
  const id = randomBytes(4).toString('hex');
  const home = join(tmp, 'h');
  mkdirSync(join(home, '.ssh'), { recursive: true, mode: 0o700 });
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  let remote: Remote | undefined;
  if (o.remote) {
    const host = await HostSide.open(tmp);
    const user = await makeUser(host, id, tmp);
    const alias = `dh-ubuntu-${id}`;
    const known = join(home, '.ssh', 'known_hosts_lima');
    copyFileSync(host.ssh.knownHosts, known);
    const config = join(home, '.ssh', 'config');
    writeFileSync(config, hostBlock(alias, host.ssh, known, user.name, user.key), { mode: 0o600 });
    hide(user.name, '<test-user>');
    remote = { alias, host, user, config };
  }
  const hub = await startHub(home, tmp);
  return { id, tmp, home, hub, log: await Log.open(hub), remote, packages: 0 };
}

async function asYou(w: World, command: string, input?: string): Promise<Ran> {
  const r = w.remote!;
  return run('ssh', ['-F', r.config, '-o', 'BatchMode=yes', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'ConnectTimeout=30', '--', r.alias, command], { ms: 180_000, ...(input !== undefined ? { input } : {}) });
}
export async function serveOnHost(w: World, o: ServerOptions): Promise<ModelServer> {
  const folder = w.remote!.user.folder;
  const { config, served, nonce, usage } = serverConfig(o, folder);
  const put = await asYou(w, `cat > ${q(`${folder}/${o.name}.json`)}`, JSON.stringify(config));
  if (put.code !== 0) throw Error(`BLOCKED: as the test user on ${VM}, writing the stand-in model server's settings failed: ${redact(shown(put))}`);
  const started = await asYou(w, `cd ${q(folder)} && (nohup setsid python3 model-server.py ${o.name}.json > ${o.name}.out 2>&1 < /dev/null &) ; i=0; while [ ! -s ${o.name}.ready ] && [ $i -lt 150 ]; do sleep 0.2; i=$((i + 1)); done; cat ${o.name}.ready 2>/dev/null || tail -n 5 ${o.name}.out`);
  const ready = parsed(started.stdout.trim());
  if (typeof ready?.port !== 'number') throw Error(`BLOCKED: the stand-in model server ${o.name} didn't start on ${VM} at ${config.bind as string}:${String(config.port)}: ${redact(shown(started))}`);
  return {
    name: o.name, endpoint: `http://127.0.0.1:${ready.port}/v1`, port: ready.port, served, nonce, usage,
    seen: async () => linesOf((await asYou(w, `cat ${q(`${folder}/${o.name}.log`)} 2>/dev/null`)).stdout),
  };
}
export async function serveOnHostBehindDecoy(w: World, o: ServerOptions): Promise<{ server: ModelServer; decoy: Decoy }> {
  let last = '';
  for (let attempt = 0; attempt < 6; attempt++) {
    const decoy = await openDecoy();
    try { return { server: await serveOnHost(w, { ...o, name: attempt ? `${o.name}${attempt}` : o.name, port: decoy.port }), decoy }; } catch (error) { last = String((error as Error).message); }
  }
  throw Error(`BLOCKED: no port was free on both this Mac and ${VM} in six tries: ${last}`);
}
export const serveHere = (w: World, o: ServerOptions): Promise<ModelServer> => serveLocal(w.tmp, o);
export async function listeningOnHost(w: World, port: number): Promise<string[]> {
  const r = await w.remote!.host.sh(`ss -Hltn | awk '{print $4}' | grep -E ':${port}$'`);
  return r.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
}

interface Served { id: string; version: string; models: { name: string; endpoint: string; host?: string; secret?: string }[] }
interface Job { key: string; model: string; prompt: string; deadline: number; submit?: boolean }
interface Asker { id: string; version: string; jobs: Job[] }
async function packaged(w: World, fixture: string, manifest: Line, probe: Line): Promise<string> {
  const { packageDigest } = await import('../../../packages/extension-host/src/index.ts');
  const dir = join(w.tmp, 'p', String(++w.packages));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(FIXTURES, fixture), 'utf8'));
  writeFileSync(join(dir, 'probe.json'), JSON.stringify(probe));
  const file = join(dir, 'deepbuild.json');
  writeFileSync(file, `${JSON.stringify({ ...manifest, digest: `d1:${'0'.repeat(64)}` }, null, 2)}\n`);
  writeFileSync(file, `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
  return dir;
}
export const API_KEY = 'api_key';
export function servedPackage(w: World, s: Served): Promise<string> {
  const secrets = s.models.filter((m) => m.secret).map((m) => ({ name: m.secret!, for: `the API key of the model ${m.name}` }));
  return packaged(w, 'served.ts.fixture', {
    id: s.id, version: s.version, access: { words: [] }, models: s.models.map((m) => ({ name: m.name, ...(m.secret ? { secret: m.secret } : {}) })),
    ...(secrets.length ? { secrets } : {}), requires: { preview: ['deep.registerModel'] },
  }, { models: s.models.map(({ name, endpoint, host }) => ({ name, endpoint, ...(host ? { host } : {}) })) });
}
const gotKind = (id: string): string => `ext.${id.split('/')[1]}.got`;
export function askerPackage(w: World, a: Asker): Promise<string> {
  return packaged(w, 'asker.ts.fixture', {
    id: a.id, version: a.version, access: { words: ['agent', 'record'] }, events: [gotKind(a.id)], requires: { preview: ['deep.runner.run', 'deep.record.append'] },
  }, { jobs: a.jobs });
}

export interface Reply { status: string; reason: string; open: boolean; raw: Line }
export async function install(w: World, from: string): Promise<Reply> {
  const line: Line = await w.log.call('extension.install', { from }, 600_000).catch((error: Error): Line => ({ error: { message: error.message } }));
  const result = (line.result ?? {}) as Line;
  const status = line.error ? 'error' : String(result.status ?? 'unknown');
  const reason = String(line.error ? line.error.message ?? JSON.stringify(line.error) : result.not_loaded ?? result.reason ?? '');
  return { status, reason: redact(reason), open: status === 'installed' && result.not_loaded === undefined, raw: line };
}
export async function enterSecret(w: World, extension: string, name: string, value: string): Promise<Line> {
  hide(value, '<api-key>');
  const line: Line = await w.log.call('secret.enter', { extension, name, value }, 120_000).catch((error: Error): Line => ({ error: { message: error.message } }));
  return line.error ? { saved: false, error: redact(JSON.stringify(line.error)) } : (line.result as Line);
}
export const newKey = (): string => randomBytes(24).toString('base64url');

export const eventsOf = (w: World, kind: string): Ev[] => w.log.events.filter((e) => e.kind === kind);
export const authorityAsks = (w: World, ...names: string[]): Ev[] => eventsOf(w, 'ask.created').filter((e) => e.data.kind === 'authority' && names.every((n) => JSON.stringify(e.data).includes(n)));
export async function answerYes(w: World, ask: Ev): Promise<string | undefined> {
  const option = (ask.data.options as Line[] | undefined)?.find((x) => x?.decision === 'allow')?.id;
  if (typeof option !== 'string') return `ask:${ask.id} offers no option whose decision is allow: ${shownJson(ask.data, 600)}`;
  const r = await run(NODE, [CLI, 'inbox', 'answer', `ask:${ask.id}`, option], { env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: join(w.tmp, 'confirm') }), cwd: w.tmp, ms: 180_000 });
  return r.code === 0 ? undefined : `deep inbox answer ask:${ask.id} ${option} didn't answer it: ${redact(shown(r))}`;
}

export interface Got { key: string; ok: boolean; answer?: { handle: string; value: unknown }; error?: string; submitted?: { ok: boolean; error?: string }; at: number; pos: number }
function gotOf(e: Ev): Got {
  const value = (e.data.value ?? {}) as Line;
  return {
    key: String(e.data.key), ok: value.ok === true, at: e.ts, pos: e.log_pos,
    ...(typeof value.answer === 'string' ? { answer: JSON.parse(value.answer) as NonNullable<Got['answer']> } : {}),
    ...(typeof value.error === 'string' ? { error: redact(value.error) } : {}),
    ...(value.submitted ? { submitted: value.submitted as NonNullable<Got['submitted']> } : {}),
  };
}
export async function gots(w: World, id: string, keys: string[], ms: number): Promise<Map<string, Got>> {
  const kind = gotKind(id);
  await w.log.until((events) => keys.every((k) => events.some((e) => e.kind === kind && e.data.key === k)), ms);
  return new Map(eventsOf(w, kind).map((e) => [String(e.data.key), gotOf(e)]));
}
export async function reports(w: World, id: string): Promise<Reply> {
  const reply = await install(w, await askerPackage(w, { id, version: '1.0.0', jobs: [] }));
  const loaded = reply.open && (await gots(w, id, ['loaded'], 180_000)).get('loaded')?.ok === true;
  if (!loaded) throw Error(`BLOCKED: the harness's own piece ${id}, which runs no job, didn't install, load and report through its own event kind on this hub: ${reply.status} ${reply.reason.slice(0, 800)}; the record holds ${[...new Set(w.log.events.map((e) => e.kind))].join(', ')}; the hub said ${redact(w.hub.err().slice(-600))}`);
  return reply;
}
export const hubSaid = (w: World): string => redact(w.hub.err().slice(-800));
export const promptOf = (key: string, holdMs = 0): string => `dh1944 job ${key}${holdMs ? ` dh1944-hold-${holdMs}` : ''}: answer with the JSON the job asks for.`;
