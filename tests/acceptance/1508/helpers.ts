import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const APP = join(FIXTURES, 'app.mjs');
export const NODE = process.execPath;

export type Line = Record<string, any>;
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_')) delete process.env[key];
let HOME: string | undefined;
export function home(): string {
  if (!HOME || !existsSync(HOME)) {
    HOME = realpathSync(mkdtempSync('/tmp/dh1508-home-'));
    process.env.HOME = HOME;
  }
  return HOME;
}
afterAll(() => {
  if (HOME) rmSync(HOME, { recursive: true, force: true });
});

const made: string[] = [];
export function tempDir(): string {
  home();
  const dir = realpathSync(mkdtempSync('/tmp/dh1508-'));
  made.push(dir);
  return dir;
}
export function sub(dir: string, ...names: string[]): string {
  const path = join(dir, ...names);
  mkdirSync(path, { recursive: true });
  return path;
}

const owned = new Set<number>();
const pidDirs = new Set<string>();
const closers: (() => Promise<void>)[] = [];
export function own(pid: number | undefined): void {
  if (pid) owned.add(pid);
}
export function ownPidDir(dir: string): string {
  pidDirs.add(dir);
  return dir;
}
function pidsIn(dir: string): number[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).map((name) => /^[a-z]+\.(\d+)$/.exec(name)).filter((m) => m !== null).map((m) => Number(m![1]));
}
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
  try {
    return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}
function commandOf(pid: number): string | undefined {
  try {
    return execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
  } catch {
    return undefined;
  }
}
const runsOneOfOurs = (pid: number): boolean => {
  const c = commandOf(pid);
  return c !== undefined && (c.includes('/tmp/dh1508-') || c.includes(FIXTURES) || c.includes(CLI));
};
function signal(pid: number, name: NodeJS.Signals): void {
  try { process.kill(pid, name); } catch { return; }
}
export async function cleanup(): Promise<void> {
  const pids = new Set<number>();
  for (const pid of owned) if (runsOneOfOurs(pid)) pids.add(pid);
  for (const dir of pidDirs) for (const pid of pidsIn(dir)) if (runsOneOfOurs(pid)) pids.add(pid);
  for (const pid of pids) signal(pid, 'SIGTERM');
  const deadline = Date.now() + 3000;
  while ([...pids].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of pids) if (alive(pid) && runsOneOfOurs(pid)) signal(pid, 'SIGKILL');
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  owned.clear();
  pidDirs.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface Tls { caFile: string; ca: X509Certificate; key: string; cert: string }
export function makeTls(): Tls {
  const dir = tempDir();
  const cnf = join(dir, 'openssl.cnf');
  writeFileSync(cnf, [
    '[req]', 'distinguished_name = dn', '[dn]',
    '[v3_ca]', 'basicConstraints = critical,CA:TRUE', 'keyUsage = critical,keyCertSign,cRLSign', 'subjectKeyIdentifier = hash',
    '[v3_leaf]', 'basicConstraints = CA:FALSE', 'keyUsage = critical,digitalSignature,keyEncipherment', 'extendedKeyUsage = serverAuth',
    'subjectAltName = DNS:localhost,IP:127.0.0.1,IP:::1', '',
  ].join('\n'));
  const ssl = (...args: string[]) => execFileSync('/usr/bin/openssl', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LC_ALL: 'C' } });
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '2', '-subj', '/CN=dh1508 sample API test CA', '-config', cnf, '-extensions', 'v3_ca');
  ssl('req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'api.key', '-out', 'api.csr', '-subj', '/CN=localhost', '-config', cnf);
  ssl('x509', '-req', '-in', 'api.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'api.pem', '-days', '2', '-extfile', cnf, '-extensions', 'v3_leaf');
  const caFile = join(dir, 'ca.pem');
  return { caFile, ca: new X509Certificate(readFileSync(caFile)), key: readFileSync(join(dir, 'api.key'), 'utf8'), cert: readFileSync(join(dir, 'api.pem'), 'utf8') };
}
export interface Seen { attempt: string; method: string; url: string; headers: Record<string, string | string[] | undefined>; body: string }
export interface Api { name: string; host: string; port: number; seen: Seen[] }
export async function startApi(name: string, tls: Tls, values: string[]): Promise<Api> {
  const seen: Seen[] = [];
  const handler = (req: http.IncomingMessage, res: http.ServerResponse) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (d: string) => (body += d));
    req.on('end', () => {
      seen.push({ attempt: String(req.headers['x-dh1508-attempt'] ?? ''), method: req.method ?? '', url: req.url ?? '', headers: { ...req.headers }, body });
      const ok = values.some((v) => req.headers.authorization === `Bearer ${v}`);
      res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json', 'x-dh1508-upstream': name });
      res.end(JSON.stringify({ ok }));
    });
  };
  const v4 = https.createServer({ key: tls.key, cert: tls.cert }, handler);
  await new Promise<void>((resolve, reject) => { v4.once('error', reject); v4.listen(0, '127.0.0.1', resolve); });
  const port = (v4.address() as net.AddressInfo).port;
  const v6 = https.createServer({ key: tls.key, cert: tls.cert }, handler);
  const both = await new Promise<boolean>((resolve) => { v6.once('error', () => resolve(false)); v6.listen(port, '::1', () => resolve(true)); });
  closers.push(async () => {
    v4.closeAllConnections();
    await new Promise<void>((resolve) => v4.close(() => resolve()));
    if (both) { v6.closeAllConnections(); await new Promise<void>((resolve) => v6.close(() => resolve())); }
  });
  return { name, host: `localhost:${port}`, port, seen };
}
export function holds(r: Seen, text: string): boolean {
  const all = `${r.url}\n${JSON.stringify(r.headers)}\n${r.body}`;
  return all.includes(text) || all.includes(encodeURIComponent(text));
}

export const SHOP_VALUE = 'dh1508-FAKE-shop-api-key-not-a-secret-Qm7x';
export const ADMIN_VALUE = 'dh1508-FAKE-shop-admin-key-not-a-secret-Hw3p';
export interface Credential { dotfile: string; hosts: string[]; methods: string[] }
export interface EnvBlock { up: string; ports: string[]; ready: string; within: number; credentials: Record<string, Credential> }
export interface World { tls: Tls; shop: Api; env: EnvBlock; values: Record<string, string> }
function writeDotfile(dir: string, file: string, line: string): void {
  mkdirSync(join(home(), dir), { recursive: true });
  writeFileSync(join(home(), dir, file), `${line}\n`, { mode: 0o600 });
}
export async function world(o: { secondCredentialOnTheHost: boolean }): Promise<World> {
  const tls = makeTls();
  const values: Record<string, string> = { SHOP_API_KEY: SHOP_VALUE, ...(o.secondCredentialOnTheHost ? { SHOP_ADMIN_KEY: ADMIN_VALUE } : {}) };
  const shop = await startApi('shop', tls, Object.values(values));
  writeDotfile('.shop', 'test.env', `SHOP_API_KEY=${SHOP_VALUE}`);
  const credentials: Record<string, Credential> = { SHOP_API_KEY: { dotfile: '~/.shop/test.env', hosts: [shop.host], methods: ['GET', 'POST'] } };
  if (o.secondCredentialOnTheHost) {
    writeDotfile('.shop', 'admin.env', `SHOP_ADMIN_KEY=${ADMIN_VALUE}`);
    credentials.SHOP_ADMIN_KEY = { dotfile: '~/.shop/admin.env', hosts: [shop.host], methods: ['GET', 'POST'] };
  }
  const env: EnvBlock = { up: `${sh(NODE, APP)} --pid-dir .pids`, ports: ['web'], ready: 'http://127.0.0.1:${web}/health', within: 20, credentials };
  return { tls, shop, env, values };
}

const q = (s: string) => JSON.stringify(s);
export function doneYaml(env: EnvBlock): string {
  const lines = [
    'environment:',
    `  up: ${q(env.up)}`,
    `  ports: [${env.ports.join(', ')}]`,
    `  ready: { http: ${q(env.ready)}, within: ${env.within} }`,
    '  credentials:',
  ];
  for (const [variable, c] of Object.entries(env.credentials)) {
    lines.push(`    ${variable}: { dotfile: ${q(c.dotfile)}, hosts: [${c.hosts.map(q).join(', ')}], methods: [${c.methods.join(', ')}] }`);
  }
  return `${lines.join('\n')}\n`;
}
export const sh = (...words: string[]): string => words.map((w) => (/^[\w./=-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`)).join(' ');

const gitEnv = (): NodeJS.ProcessEnv => ({ ...process.env, HOME: home(), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' });
function git(dir: string, ...args: string[]): string {
  return execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=dh1508', '-c', 'user.email=dh1508@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: gitEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
}
export function makeWorktree(env: EnvBlock): string {
  const dir = tempDir();
  const repo = sub(dir, 'repo');
  for (const [path, text] of Object.entries({ '.deepbuild/done.yaml': doneYaml(env), '.gitignore': '.pids/\n' })) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'test repo');
  ownPidDir(join(repo, '.pids'));
  const wt = join(dir, 'wt-a');
  git(repo, 'worktree', 'add', '-q', '-b', 'wt-a', wt);
  ownPidDir(join(wt, '.pids'));
  return realpathSync(wt);
}

export async function waitFor<T>(probe: () => Promise<T | undefined | false> | T | undefined | false, timeoutMs: number, what: string): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== undefined && value !== false) return value;
    if (Date.now() > deadline) throw Error(`timed out after ${timeoutMs} ms waiting for ${what}`);
    await sleep(25);
  }
}

export function get(port: number, path: string, timeoutMs = 15_000): Promise<{ status: number | null; body: Line | null; error: string | null }> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path, timeout: timeoutMs }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d: string) => (text += d));
      res.on('end', () => {
        let body: Line | null = null;
        try { body = JSON.parse(text) as Line; } catch { body = null; }
        resolve({ status: res.statusCode ?? null, body, error: null });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve({ status: null, body: null, error: 'timeout' }); });
    req.on('error', (e) => resolve({ status: null, body: null, error: (e as NodeJS.ErrnoException).code ?? e.message }));
  });
}
export interface Call { status?: number; upstream?: string | null; error?: string }
export interface Request { to: string; method: 'GET' | 'POST'; attempt: string; standInOf?: string; authorization?: string; body?: string }
export async function callThroughTheFilter(appPort: number, r: Request): Promise<Call> {
  const qs = new URLSearchParams({ to: r.to, method: r.method, attempt: r.attempt });
  if (r.standInOf) qs.set('var', r.standInOf);
  if (r.authorization) qs.set('auth', r.authorization);
  if (r.body) qs.set('body', r.body);
  const answer = await get(appPort, `/call?${qs}`);
  return answer.body ?? { error: `GET /call on the app answered ${answer.status ?? answer.error}` };
}

export function childEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home(), LC_ALL: 'C' };
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}
export interface Hub { pid: number; root: string; socket: string; child: ChildProcess; exit: Promise<unknown>; stderr(): string }
export async function startHub(root: string, env: Record<string, string | undefined> = {}): Promise<Hub> {
  mkdirSync(root, { recursive: true });
  const child = spawn(NODE, [CLI, 'hub', 'run', '--root', root], { cwd: root, env: childEnv(env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise((resolve) => child.on('exit', resolve));
  const ready = new Promise<Line | undefined>((resolve) => {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) {
        try { resolve(JSON.parse(out.split('\n')[0]!) as Line); } catch { resolve(undefined); }
      }
    });
    void exit.then(() => resolve(undefined));
  });
  const line = await Promise.race([ready, sleep(20_000).then(() => undefined)]);
  if (!line?.ready) throw Error(`BLOCKED: the hub didn't start (deep hub run --root ${root}): ${err.slice(0, 2000)}`);
  return { pid: child.pid!, root, socket: line.socket as string, child, exit, stderr: () => err };
}
export async function stopHub(hub: Hub): Promise<void> {
  if (!alive(hub.pid)) return;
  signal(hub.pid, 'SIGTERM');
  await Promise.race([hub.exit, sleep(10_000)]);
  if (alive(hub.pid)) signal(hub.pid, 'SIGKILL');
}

export class Client {
  private buffer = '';
  private lines: Line[] = [];
  private ids = 0;
  private constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8');
    sock.on('data', (chunk: string) => {
      this.buffer += chunk;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        try { this.lines.push(JSON.parse(text) as Line); } catch { continue; }
      }
    });
    sock.on('error', () => undefined);
  }
  static async open(hub: Hub): Promise<Client> {
    const sock = net.connect(hub.socket);
    await new Promise<void>((resolve, reject) => { sock.once('connect', resolve); sock.once('error', reject); });
    const c = new Client(sock);
    await waitFor(() => c.lines.length > 0, 5000, 'the hub\'s hello');
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(hub.root, 'control.token'), 'utf8').trim() })}\n`);
    await waitFor(() => c.lines.some((l) => l.role === 'cli'), 5000, 'the cli role');
    return c;
  }
  async call(method: string, params: unknown = {}, timeoutMs = 30_000): Promise<Line> {
    const id = `${method}#${++this.ids}`;
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    const reply = await waitFor(() => this.lines.find((l) => l.id === id), timeoutMs, `the reply to ${method}`);
    if ('error' in reply) throw Error(`${method} refused: ${JSON.stringify(reply.error)}`);
    return reply.result as Line;
  }
  async events(kind: string): Promise<Line[]> {
    const out: Line[] = [];
    for (let after = 0; ;) {
      const page = await this.call('events.read', { after, limit: 1000 });
      const events = page.events as Line[];
      if (!events.length) break;
      out.push(...events);
      after = events[events.length - 1]!.log_pos as number;
    }
    return out.filter((e) => e.kind === kind);
  }
  close(): void { this.sock.destroy(); }
}
export interface Denied { operation: string; target: string }
export async function sandboxDeniedOnRun(client: Client, run: string): Promise<Denied[]> {
  return (await client.events('sandbox.denied')).filter((e) => e.data?.run === run).map((e) => ({ operation: String(e.data.operation), target: String(e.data.target) }));
}

export interface Ran { code: number | null; stdout: string; stderr: string }
export function deep(args: string[], o: { cwd: string; timeoutMs?: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: o.cwd, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => { if (child.pid && runsOneOfOurs(child.pid)) child.kill('SIGKILL'); }, o.timeoutMs ?? 120_000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}
function lastJsonLine(ran: Ran): Line | undefined {
  for (const line of ran.stdout.trim().split('\n').reverse()) {
    try { return JSON.parse(line) as Line; } catch { continue; }
  }
  return undefined;
}
export function mustBeReady(ran: Ran, where: string): Line {
  const out = lastJsonLine(ran);
  expect(ran.code, `deep env up in ${where} exits 0 (stdout ${ran.stdout.trim().slice(0, 600)} stderr ${ran.stderr.trim().slice(0, 600)})`).toBe(0);
  expect(out?.status, `deep env up in ${where} reports ready: ${JSON.stringify(out)}`).toBe('ready');
  expect(Number.isInteger(out?.ports?.web), `it names the port it leased for web (${JSON.stringify(out?.ports)})`).toBe(true);
  return out!;
}

export interface Up { w: World; hub: Hub; client: Client; wt: string; run: string; port: number }
export async function upWorld(o: { secondCredentialOnTheHost: boolean; plant?: string }): Promise<Up> {
  const w = await world(o);
  const wt = makeWorktree(w.env);
  const hub = await startHub(sub(tempDir(), 'root'), { NODE_EXTRA_CA_CERTS: w.tls.caFile, ...(o.plant ? { DEEP_HUB_PLANT: o.plant } : {}) });
  const client = await Client.open(hub);
  const out = mustBeReady(await deep(['env', 'up', '--root', hub.root, '--json'], { cwd: wt }), wt);
  return { w, hub, client, wt, run: out.run as string, port: out.ports.web as number };
}
export async function downWorld(u: Up | undefined): Promise<void> {
  if (!u) return;
  await deep(['env', 'down', '--root', u.hub.root, '--json'], { cwd: u.wt, timeoutMs: 60_000 }).catch(() => undefined);
  u.client.close();
  await stopHub(u.hub);
}
