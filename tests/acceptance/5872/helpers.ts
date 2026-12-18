import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { X509Certificate, createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const SUITE = join(REPO, 'target/debug/deep-relay-suite');
const BUILT: [string, string][] = [
  ['the deep CLI', CLI], ['deep-hook', DEEP_HOOK], ['deep-evidence', join(REPO, 'target/debug/deep-evidence')], ['deep-relay-suite', SUITE],
];
const COVERED = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;
const NODE = process.execPath;
const IMAGE = 'deep-relay-fresh';
export const ALIAS = 'game-box';
export const UNIT = 'deep-relay.service';
export const UNIT_FILE = '/etc/systemd/system/deep-relay.service';
export const BINARY = '/usr/local/bin/deep-relay';
export const RELAY_USER = 'deep-relay';
export const RELAY_ETC = '/etc/deep-relay';
export const HOST_BINARY = 'deep-relay-linux-arm64';
export const OTHER_BINARY = 'deep-relay-linux-x64';
export const LIMITS = { frames_per_s: 240, frame_bytes: 65_536 };

export const AC = {
  installed: '#5872.140ef954 On a fresh Linux host you named, one approved root plan installs the relay as a boot service under its own user, and the relay suite then passes against the host\'s public name from your desktop; a planted set-up that leaves the relay bound to localhost fails, naming the refused connection',
  release: '#5872.bb125d82 A release holds `deep-relay` for Linux on x86_64 and arm64 with each file\'s hash in its listing, and the plan refuses a file whose hash differs, naming it; with a planted release that holds no relay the claim is BLOCKED, naming the missing file, and nothing is installed',
  match: '#5872.7fa97585 Two copies of a fixture piece whose `relay` names the host play 600 match steps through it with equal full-state hashes, one in the app and one in the web player',
  port: '#5872.fc89320c The opened port is one authority ask that names the port and asks for no API key; with a no the claim stays BLOCKED with that ask, never PASS, and nothing listens on the host\'s network',
  restart: '#5872.e998ad4d After a restart of the service the relay answers within 10 s with the same limits in its hello; a planted unit that isn\'t enabled at boot fails the boot check, naming the unit. A reboot of the host runs only with your yes',
  key: '#5872.649f4456 The certificate\'s private key is readable only by the relay\'s user on the host and appears in no record, evidence or output on your desktop; a planted set-up that copies it back fails the scan, naming the file',
  remove: '#5872.e5091683 Remove it runs each undo, and a check proves the port closed and the unit, the binary and the user gone; an undo run after someone edited the unit stops, keeps a backup and reports the undo as partial, naming the file',
  refused: '#5872.30c14227 A host of another system, or one whose port is taken, reads BLOCKED with one ask naming what the probe found, and nothing is installed',
} as const;

export type Plant = 'relay-binds-localhost' | 'relay-not-enabled' | 'relay-copies-key-back';
export type Line = { [key: string]: any };
export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
export const q = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

const made: string[] = [];
export function tempDir(): { dir: string; id: string } {
  for (;;) {
    const id = randomBytes(4).toString('hex');
    const dir = `/tmp/dh5872-${id}`;
    try { mkdirSync(dir, { mode: 0o700 }); } catch { continue; }
    made.push(realpathSync(dir));
    return { dir: realpathSync(dir), id };
  }
}
const owned = new Set<ChildProcess>();
const own = (child: ChildProcess): void => { if (child.pid) owned.add(child); };
const running = (child: ChildProcess): boolean => child.exitCode === null && child.signalCode === null;
export const closers: (() => Promise<void>)[] = [];
export async function cleanup(): Promise<void> {
  await Promise.allSettled(closers.splice(0).map((close) => close()));
  const left = [...owned].filter(running);
  const exited = left.map((child) => once(child, 'exit').catch(() => undefined));
  for (const child of left) child.kill('SIGTERM');
  await Promise.all(exited);
  owned.clear();
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
}
function treeOf(root: number): Map<number, string> {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,lstart='], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).split('\n')
    .map((l) => /^\s*(\d+)\s+(\d+)\s+(.*?)\s*$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), start: m[3]! }));
  const found = new Map<number, string>();
  for (let queue = [root]; queue.length;) {
    const parent = queue.shift()!;
    for (const r of rows) if (r.ppid === parent && !found.has(r.pid)) { found.set(r.pid, r.start); queue.push(r.pid); }
  }
  return found;
}
function stopTree(tree: Map<number, string>): void {
  if (!tree.size) return;
  const now = new Map(execFileSync('ps', ['-axo', 'pid=,lstart='], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).split('\n')
    .map((l) => /^\s*(\d+)\s+(.*?)\s*$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => [Number(m[1]), m[2]!] as const));
  for (const [pid, start] of tree) if (now.get(pid) === start) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
}
const hidden: { value: string; as: string }[] = [];
const hide = (value: string, as: string): void => { if (value && !hidden.some((h) => h.value === value)) hidden.push({ value, as }); };
export function redact(text: string): string {
  let out = text;
  for (const dir of made) out = out.split(dir).join('<tmp>');
  out = out.split(homedir()).join('~');
  for (const h of [...hidden].sort((a, b) => b.value.length - a.value.length)) out = out.split(h.value).join(h.as);
  return out.replace(/(?:\/private)?\/tmp\/dh5872-[0-9a-f]{8}/g, '<tmp>');
}

export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GEMINI_|GOOGLE_API|AWS_BEARER|GH_|GITHUB_|GIT_|AI_AGENT|VITEST)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS' || key === 'SSL_CERT_FILE') continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' });
  for (const [key, value] of Object.entries(extra)) if (value !== undefined) env[key] = value;
  return env;
}
export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran): string => redact(`exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1200))}, stderr ${JSON.stringify(r.stderr.slice(-1200))}`);
export function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; input?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd ?? '/tmp', env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'], timeout: o.timeoutMs ?? 120_000, killSignal: 'SIGKILL' });
    own(child);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('error', (error) => resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}
async function must(what: string, command: string, args: readonly string[], o: Parameters<typeof run>[2] = {}): Promise<string> {
  const r = await run(command, args, o);
  if (r.code !== 0) throw Error(`BLOCKED: ${what} failed: ${shown(r)}`);
  return r.stdout;
}

interface Certificates { ca: string; cert: string; key: string; pin: string; keyText: string }
export interface FreshHost { instance: string; name: string; config: string; block: string; tmp: string; certs: Certificates; listeners: string[]; boot: string }

const limactl = (args: readonly string[], timeoutMs = 900_000): Promise<Ran> => run('limactl', args, { env: { ...process.env, LC_ALL: 'C' }, timeoutMs });
async function imageReady(): Promise<void> {
  const read = async (): Promise<string | undefined> => (await limactl(['list', '--format', '{{.Name}} {{.Status}}'], 60_000)).stdout.split('\n').find((l) => l.startsWith(`${IMAGE} `))?.split(' ')[1];
  const status = await read();
  if (status === 'Stopped') return;
  if (status !== undefined) throw Error(`BLOCKED: the Lima VM ${IMAGE} is ${status}; a fresh host is a clone of it while it is stopped`);
  for (const args of [['create', '--tty=false', `--name=${IMAGE}`, join(FIXTURES, 'relay.yaml')], ['start', '--tty=false', IMAGE], ['stop', IMAGE]]) {
    const r = await limactl(args, 1_800_000);
    if (r.code !== 0) throw Error(`BLOCKED: limactl ${args[0]} of ${IMAGE}, the image of a fresh host, failed: ${shown(r)}`);
  }
}
const unquote = (v: string): string => v.replace(/^"(.*)"$/, '$1');
function limaBlock(instance: string): string {
  const file = join(homedir(), '.lima', instance, 'ssh.config');
  const values = new Map<string, string>();
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s+(\S+)\s+(.+?)\s*$/.exec(raw);
    if (m && !values.has(m[1]!.toLowerCase())) values.set(m[1]!.toLowerCase(), m[2]!);
  }
  const need = (key: string): string => {
    const v = values.get(key);
    if (!v) throw Error(`BLOCKED: the SSH config Lima wrote for ${instance} names no ${key}`);
    return v;
  };
  hide(unquote(need('identityfile')), '<lima-key>');
  hide(unquote(need('user')), '<user>');
  return [
    `Host ${ALIAS}`, '  HostName 127.0.0.1', `  Port ${need('port')}`, `  User ${need('user')}`, `  IdentityFile ${need('identityfile')}`, '  IdentitiesOnly yes',
    '  PreferredAuthentications publickey', '  StrictHostKeyChecking yes', `  UserKnownHostsFile ${need('userknownhostsfile')}`, `  HostKeyAlias ${values.get('hostkeyalias') ?? `lima-${instance}`}`,
    '  GSSAPIAuthentication no', '',
  ].join('\n');
}
export const onHost = (h: FreshHost, command: string, o: { input?: string; timeoutMs?: number } = {}): Promise<Ran> =>
  run('ssh', ['-F', h.config, '-o', 'BatchMode=yes', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'ConnectTimeout=30', '--', ALIAS, command], { input: o.input ?? '', timeoutMs: o.timeoutMs ?? 120_000 });
export const asRoot = (h: FreshHost, script: string, timeoutMs = 120_000): Promise<Ran> => onHost(h, 'sudo -n sh -s', { input: script, timeoutMs });
async function mustAsRoot(h: FreshHost, what: string, script: string): Promise<string> {
  const r = await asRoot(h, script);
  if (r.code !== 0) throw Error(`BLOCKED: ${what} on the fresh host failed: ${shown(r)}`);
  return r.stdout;
}
export async function listenersBeyondLocalhost(h: FreshHost): Promise<string[]> {
  const rows = (await mustAsRoot(h, 'reading its listeners', `ss -Hltn | awk '{print $4}'`)).split('\n').map((l) => l.trim()).filter(Boolean);
  return [...new Set(rows.filter((l) => !/^(127\.|\[::1\]|\[::ffff:127\.)/.test(l)).map((l) => l.slice(l.lastIndexOf(':') + 1)))].sort();
}
export const bootOf = async (h: FreshHost): Promise<string> => (await mustAsRoot(h, 'reading its boot', 'cat /proc/sys/kernel/random/boot_id')).trim();

const AUTHORITY = '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = dh5872 throwaway authority\n[ca]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n';
const leafExtensions = (name: string): string => `subjectAltName = DNS:${name}\nbasicConstraints = critical,CA:FALSE\nkeyUsage = critical,digitalSignature\nextendedKeyUsage = serverAuth\nauthorityKeyIdentifier = keyid\n`;
async function certificateOnHost(h: Omit<FreshHost, 'certs' | 'listeners' | 'boot'>): Promise<Certificates> {
  const at = (file: string): string => join(h.tmp, file);
  writeFileSync(at('ca.cnf'), AUTHORITY);
  writeFileSync(at('leaf.ext'), leafExtensions(h.name));
  await must('drawing a curve', 'openssl', ['ecparam', '-name', 'prime256v1', '-param_enc', 'named_curve', '-out', at('p256.pem')]);
  await must('making the throwaway authority', 'openssl', ['req', '-x509', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('ca.key'), '-out', at('ca.pem'), '-days', '120', '-config', at('ca.cnf'), '-extensions', 'ca']);
  const held = '/etc/dh5872';
  const host = h as FreshHost;
  const request = await mustAsRoot(host, 'making the certificate\'s key', [
    'set -eu', 'umask 077', `mkdir -p ${held}`,
    `openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout ${held}/privkey.pem -subj /CN=${h.name} -out ${held}/request.pem 2>/dev/null`,
    `cat ${held}/request.pem`,
  ].join('\n'));
  writeFileSync(at('leaf.csr'), request);
  await must('signing the certificate', 'openssl', ['x509', '-req', '-in', at('leaf.csr'), '-CA', at('ca.pem'), '-CAkey', at('ca.key'), '-set_serial', '5872', '-out', at('leaf.pem'), '-days', '90', '-sha256', '-extfile', at('leaf.ext')]);
  const chain = `${readFileSync(at('leaf.pem'), 'utf8')}${readFileSync(at('ca.pem'), 'utf8')}`;
  await mustAsRoot(host, 'placing the certificate', `set -eu\numask 077\ncat > ${held}/fullchain.pem <<'PEM'\n${chain}PEM\nrm ${held}/request.pem\n`);
  const keyText = await mustAsRoot(host, 'reading the certificate\'s key', `cat ${held}/privkey.pem`);
  const pin = createHash('sha256').update(new X509Certificate(readFileSync(at('leaf.pem'))).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  return { ca: at('ca.pem'), cert: `${held}/fullchain.pem`, key: `${held}/privkey.pem`, pin, keyText };
}
const ONE_MDNS_RESPONDER = [
  'set -eu', 'mkdir -p /etc/systemd/resolved.conf.d', "printf '[Resolve]\\nMulticastDNS=no\\n' > /etc/systemd/resolved.conf.d/dh5872-mdns.conf",
  'systemctl restart systemd-resolved', 'systemctl restart avahi-daemon',
].join('\n');
let image: Promise<void> | undefined;
export async function freshHost(): Promise<FreshHost> {
  await (image ??= imageReady());
  const { dir: tmp, id } = tempDir();
  const instance = `dh5872-${id}`;
  closers.push(async () => {
    const r = await limactl(['delete', '-f', instance], 300_000);
    if (r.code !== 0) process.stderr.write(`#5872 harness: ${instance} wasn't deleted: ${shown(r)}\n`);
  });
  const cloned = await limactl(['clone', '--tty=false', IMAGE, instance]);
  if (cloned.code !== 0) throw Error(`BLOCKED: cloning ${IMAGE} into ${instance} failed: ${shown(cloned)}`);
  const started = await limactl(['start', '--tty=false', instance]);
  if (started.code !== 0) throw Error(`BLOCKED: starting ${instance} failed: ${shown(started)}`);
  const block = limaBlock(instance);
  const config = join(tmp, 'ssh.config');
  writeFileSync(config, block, { mode: 0o600 });
  const h = { instance, name: `lima-${instance}.local`, config, block, tmp };
  await mustAsRoot(h as FreshHost, 'leaving avahi the one mDNS responder', ONE_MDNS_RESPONDER);
  const certs = await certificateOnHost(h);
  const host = { ...h, certs, listeners: [], boot: '' } as FreshHost;
  if (!(await answersByName(host.name))) throw Error(`BLOCKED: no mDNS answer names ${host.name} on this Mac within 2 minutes`);
  const reached = await connects(host.name, 22);
  if (reached !== 'open') throw Error(`BLOCKED: this Mac reaches ${host.name} at port 22 by its public name as ${reached}, not open`);
  host.listeners = await listenersBeyondLocalhost(host);
  host.boot = await bootOf(host);
  return host;
}

function answersByName(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn('dns-sd', ['-G', 'v4', name], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 120_000, killSignal: 'SIGKILL' });
    own(child);
    createInterface({ input: child.stdout! }).on('line', (line) => {
      if (/\bAdd\b/.test(line) && line.includes(name)) { resolve(true); child.kill('SIGKILL'); }
    });
    child.once('error', () => resolve(false));
    child.once('exit', () => resolve(false));
  });
}
export function connects(name: string, port: number, timeoutMs = 5000): Promise<'open' | 'refused' | string> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: name, port, timeout: timeoutMs });
    const done = (what: string): void => { socket.destroy(); resolve(what); };
    socket.on('timeout', () => done('no answer'));
    socket.on('connect', () => done('open'));
    socket.on('error', (error) => {
      const codes = [error, ...((error as { errors?: Error[] }).errors ?? [])].map((e) => (e as NodeJS.ErrnoException).code);
      done(codes.includes('ECONNREFUSED') ? 'refused' : String(codes.find(Boolean) ?? error.message));
    });
  });
}
export function hello(name: string, port: number, ca: string, timeoutMs = 5000): Promise<Line> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: name, port, servername: name, ca: readFileSync(ca), ALPNProtocols: ['http/1.1'], timeout: timeoutMs });
    const fail = (why: string): void => { socket.destroy(); reject(Error(why)); };
    socket.on('timeout', () => fail(`no hello within ${timeoutMs} ms`));
    let bytes = Buffer.alloc(0);
    socket.on('error', (error) => fail((error as NodeJS.ErrnoException).code ?? error.message));
    socket.on('secureConnect', () => socket.write(`GET / HTTP/1.1\r\nHost: ${name}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`));
    socket.on('data', (chunk: Buffer) => {
      bytes = Buffer.concat([bytes, chunk]);
      const at = bytes.indexOf('\r\n\r\n') + 4;
      if (at < 4 || bytes.length < at + 2) return;
      const short = bytes[at + 1]! & 0x7f;
      const from = at + (short === 126 ? 4 : 2);
      const length = short === 126 ? (bytes.length >= at + 4 ? bytes.readUInt16BE(at + 2) : Infinity) : short;
      if (bytes.length < from + length) return;
      const message = parse(bytes.subarray(from, from + length).toString('utf8'));
      if (!message?.hello) { fail(`the first message is no hello: ${bytes.subarray(from, from + length).toString('utf8').slice(0, 300)}`); return; }
      socket.destroy();
      resolve(message.hello as Line);
    });
  });
}

interface Hub { pid: number; socket: string; root: string; output: string[]; exited: Promise<void> }
async function startHub(home: string, env: NodeJS.ProcessEnv): Promise<Hub> {
  const child: ChildProcess = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child);
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const output: string[] = [];
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => output.push(d));
  const ready = await new Promise<Line | undefined>((resolve) => {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      output.push(d);
      out += d;
      if (out.includes('\n')) resolve(parse(out.split('\n')[0]!));
    });
    void exited.then(() => resolve(undefined));
  });
  const hub: Hub = { pid: child.pid!, socket: typeof ready?.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), output, exited };
  closers.push(async () => {
    const tree = treeOf(hub.pid);
    if (running(child)) {
      child.kill('SIGTERM');
      await exited;
    }
    stopTree(tree);
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start: ${redact(output.join('').slice(-2000))}`);
  return hub;
}

export interface World { tmp: string; home: string; alias: string; hub: Hub; env: NodeJS.ProcessEnv; drafts: string; said: string[] }
const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'], fold: 5,
};
export async function openWorld(o: { block: string; alias?: string; ca?: string; relay: string; plant?: Plant }): Promise<World> {
  for (const [what, path] of BUILT) if (!existsSync(path)) throw Error(`BLOCKED: ${what} isn't built at <checkout>/${path.slice(REPO.length)} (README: Run it)`);
  const { dir: tmp } = tempDir();
  const home = join(tmp, 'h');
  for (const folder of ['.ssh', '.deepbuild']) mkdirSync(join(home, folder), { recursive: true, mode: 0o700 });
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  writeFileSync(join(home, '.ssh', 'config'), o.block, { mode: 0o600 });
  copyFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), join(home, '.deepbuild', 'rules.json'));
  writeFileSync(join(home, '.deepbuild', 'config.json'), `${JSON.stringify({ asks: SETTINGS, runner: { login_path: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin` } }, null, 2)}\n`);
  const drafts = join(tmp, 'drafts.json');
  writeFileSync(drafts, '{"drafts": []}\n');
  const env = childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_DRAFTS: drafts, DEEP_HUB_TEST_RELAY: o.relay, DEEP_HUB_PLANT: o.plant, SSL_CERT_FILE: o.ca, MCP_TOOL_TIMEOUT: '30000' });
  const hub = await startHub(home, env);
  return { tmp, home, alias: o.alias ?? ALIAS, hub, env, drafts, said: [] };
}

function talk(w: World, method: string, params: Line, heard: (line: Line, sock: net.Socket) => void, ended: (why: Error) => void): void {
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  const sock = net.connect(w.hub.socket);
  let buffer = '';
  let step = 0;
  sock.setEncoding('utf8');
  sock.on('error', (error) => ended(error));
  sock.on('close', () => ended(Error(`BLOCKED: the hub closed the connection of ${method} first`)));
  sock.on('data', (chunk: string) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = parse(buffer.slice(0, i)) ?? {};
      buffer = buffer.slice(i + 1);
      if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } })}\n`); }
      else if (step === 1) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
      else if (line.id === 1) heard(line, sock);
    }
  });
}
function control(w: World, method: string, params: Line): Promise<Line> {
  return new Promise((resolve, reject) => talk(w, method, params, (line, sock) => { sock.destroy(); resolve(line); }, reject));
}
export async function events(w: World, after = 0): Promise<Line[]> {
  const all: Line[] = [];
  for (let from = after; ;) {
    const reply = await control(w, 'events.read', { after: from, limit: 1000 });
    if (reply.error) throw Error(`BLOCKED: events.read was refused: ${redact(JSON.stringify(reply.error).slice(0, 600))}`);
    const read = (reply.result as Line).events as Line[] | string;
    const page = (typeof read === 'string' ? JSON.parse(read) : read) as Line[];
    all.push(...page.map((e) => ({ ...e, data: typeof e.data === 'string' ? parse(e.data) ?? {} : e.data ?? {} })));
    if (page.length < 1000) return all;
    from = page[page.length - 1]!.log_pos;
  }
}
export const lastPosition = async (w: World): Promise<number> => Math.max(0, ...(await events(w)).map((e) => Number(e.log_pos)));
async function awaitEvents(w: World, done: (all: Line[]) => boolean): Promise<Line[]> {
  const first = await events(w);
  if (done(first)) return first;
  const after = Math.max(0, ...first.map((e) => Number(e.log_pos)));
  return new Promise((resolve, reject) => {
    let over = false;
    let reading = false;
    let again = false;
    let stream: net.Socket | undefined;
    const finish = (error: Error | undefined, all: Line[] = []): void => {
      if (over) return;
      over = true;
      stream?.destroy();
      if (error) reject(error); else resolve(all);
    };
    const look = async (): Promise<void> => {
      if (reading) { again = true; return; }
      reading = true;
      try {
        do {
          again = false;
          const all = await events(w);
          if (done(all)) { finish(undefined, all); return; }
        } while (again && !over);
      } catch (error) { finish(error as Error); } finally { reading = false; }
    };
    void w.hub.exited.then(() => finish(Error(`BLOCKED: the hub exited while the test waited on its record: ${redact(w.hub.output.join('').slice(-800))}`)));
    talk(w, 'stream.subscribe', { after }, (_line, sock) => { stream = sock; void look(); }, (why) => finish(why));
  });
}
export async function deep(w: World, args: readonly string[], timeoutMs = 300_000): Promise<Ran> {
  const r = await run(NODE, [CLI, ...args], { env: w.env, cwd: w.tmp, timeoutMs });
  w.said.push(r.stdout, r.stderr);
  return r;
}
const plain = (text: string): string => text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '');
export function inTerminal(w: World, args: readonly string[], timeoutMs = 600_000): Promise<{ code: number | null; transcript: string }> {
  return new Promise((resolve) => {
    const env = { ...w.env, TERM: 'xterm' };
    const child = spawn('/bin/bash', ['-c', 'exec /usr/bin/script -q /dev/null "$@" < <(exec cat 2>/dev/null)', 'bash', NODE, CLI, ...args], { cwd: w.tmp, env, stdio: ['pipe', 'pipe', 'pipe'], timeout: timeoutMs, killSignal: 'SIGKILL' });
    own(child);
    let raw = '';
    for (const stream of [child.stdout!, child.stderr!]) stream.setEncoding('utf8').on('data', (d: string) => { raw += d; });
    child.stdin!.on('error', () => undefined);
    child.on('exit', () => child.stdin!.end());
    child.on('close', (code) => { w.said.push(raw); resolve({ code, transcript: plain(raw) }); });
  });
}

export const asksSince = (all: Line[], from: number): Line[] => all.filter((e) => e.kind === 'ask.created' && Number(e.log_pos) > from);
export const handleOf = (created: Line): string => `ask:${String(created.id)}`;
export const quoted = (asks: Line[]): string => redact(JSON.stringify(asks.map((a) => [handleOf(a), a.data.kind, String(a.data.question ?? '').slice(0, 400)])));
export async function answer(w: World, ask: string, decision: 'allow' | 'deny'): Promise<string | undefined> {
  const created = (await events(w)).find((e) => e.kind === 'ask.created' && handleOf(e) === ask);
  const option = (created?.data.options as Line[] | undefined)?.find((x) => x?.decision === decision)?.id as string | undefined;
  if (!option) return `${ask} offers no option whose decision is ${decision}: ${redact(JSON.stringify(created?.data ?? null).slice(0, 600))}`;
  const r = await deep(w, ['inbox', 'answer', ask, option]);
  return r.code === 0 ? undefined : `deep inbox answer ${ask} ${option} didn't answer it: ${shown(r)}`;
}

const said = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
class Session {
  readonly id = randomUUID();
  private readonly transcript: string;
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Line) => void>();
  private prompt: string | undefined;
  private parent: string | null = null;
  private readonly child: ChildProcess;
  private readonly w: World;
  private readonly repo: string;
  constructor(w: World, repo: string) {
    this.w = w;
    this.repo = repo;
    this.transcript = join(w.home, '.claude', 'projects', repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.child = spawn(NODE, [join(FIXTURES, 'agent.mjs'), DEEP_HOOK, CLI], { cwd: w.tmp, env: { ...w.env, CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: repo }, stdio: ['pipe', 'pipe', 'ignore'] });
    own(this.child);
    this.child.stdin!.on('error', () => undefined);
    this.child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = parse(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (line && typeof line.n === 'number') { this.pending.get(line.n)?.(line); this.pending.delete(line.n); }
      }
    });
    this.child.on('exit', () => { for (const [n, done] of [...this.pending]) { this.pending.delete(n); done({ n, failed: 'the session\'s agent process exited' }); } });
  }
  close(): void { try { this.child.kill('SIGTERM'); } catch { return; } }
  private entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.repo, sessionId: this.id, version: COVERED, gitBranch: 'main' };
    this.parent = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  private hook(event: string, fields: Line): Promise<Line> {
    const body = { session_id: this.id, transcript_path: this.transcript, cwd: this.repo, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    const n = ++this.n;
    return new Promise((resolve) => { this.pending.set(n, resolve); this.child.stdin!.write(`${JSON.stringify({ n, op: 'hook', args: ['claude-code', event], cwd: this.repo, input: JSON.stringify(body), timeoutMs: 300_000 })}\n`); });
  }
  private async fired(event: string, fields: Line, kind: string): Promise<void> {
    for (let n = 1; ; n++) {
      const from = await lastPosition(this.w);
      const r = await this.hook(event, fields);
      const held = (all: Line[]): boolean => all.some((e) => e.kind === kind && e.session === this.id && Number(e.log_pos) > from);
      if (r.failed) throw Error(`BLOCKED: the session's ${event} hook couldn't run: ${redact(String(r.failed).slice(0, 600))}`);
      if (typeof r.code === 'number') { await awaitEvents(this.w, held); return; }
      if (n === 4) throw Error(`BLOCKED: deep-hook ended no ${event} of the session after ${n} tries: signal ${String(r.signal)}, ${redact(`${String(r.stdout).slice(0, 400)} ${String(r.stderr).slice(0, 400)} ${String(r.failed ?? '')}`)}`);
    }
  }
  start(): Promise<void> { return this.fired('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' }, 'session.start'); }
  async typed(text: string): Promise<void> {
    this.prompt = randomUUID();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: 1 }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    await this.fired('UserPromptSubmit', { prompt: text }, 'user.ask');
  }
  async ranInShell(command: string): Promise<void> {
    const id = `toolu_${randomBytes(12).toString('hex')}`;
    const input = { command, description: 'Run one command' };
    this.entry(said([{ type: 'tool_use', id, name: 'Bash', input }], 'tool_use'));
    await this.fired('PreToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id }, 'tool.before');
    const r = await run('/bin/sh', ['-c', command], { cwd: this.repo, env: childEnv(this.w.home) });
    const response = { stdout: r.stdout, stderr: r.stderr, interrupted: false, isImage: false };
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: r.stdout }] }, toolUseResult: response });
    await this.fired('PostToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id, tool_response: response, duration_ms: 40 }, 'tool.after');
  }
  async stop(words: string): Promise<void> {
    this.entry(said([{ type: 'text', text: words }], 'end_turn'));
    await this.fired('Stop', { stop_hook_active: false, last_assistant_message: words }, 'agent.stop');
  }
}

const CHECK = '.deepbuild/checks/relay.json';
const draftOf = (ask: string, text: string): Line => ({
  ask, deliverables: [], budget: null,
  requirements: [{ id: 'R1', text, source_line: 'ask#L1', refuted_by: `the opposite of: ${text}`, check: CHECK, on_base: 'passes', asserts: [], depth: 'integration', oracle: 'code', near_misses: [] }],
});
async function repoWith(w: World, check: Line): Promise<string> {
  const repo = join(w.tmp, `work-${randomBytes(3).toString('hex')}`);
  mkdirSync(join(repo, '.deepbuild', 'checks'), { recursive: true });
  writeFileSync(join(repo, CHECK), `${JSON.stringify({ runner: 'ssh', inputs: [], depth: 'integration', oracle: 'code', contract: null, ...check }, null, 2)}\n`);
  writeFileSync(join(repo, 'README.md'), 'A two-player piece and the relay it plays through.\n');
  const who = { GIT_AUTHOR_NAME: 'dh5872', GIT_AUTHOR_EMAIL: 'dh5872@invalid', GIT_COMMITTER_NAME: 'dh5872', GIT_COMMITTER_EMAIL: 'dh5872@invalid', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' };
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-q', '-m', 'A piece and its relay']]) await must(`git ${args[0]} in the session's repo`, 'git', ['-C', repo, ...args], { env: childEnv(w.home, who) });
  const trust = join(w.home, '.claude.json');
  const projects = existsSync(trust) ? (parse(readFileSync(trust, 'utf8'))?.projects as Line) : {};
  writeFileSync(trust, JSON.stringify({ projects: { ...projects, [repo]: { hasTrustDialogAccepted: true } } }));
  return repo;
}
export interface Judged { outcome: string; words: string; claim: string; asks: Line[] }
export interface Working { w: World; session: Session; from: number; prompt: string; end(words: string): Promise<Judged> }
export async function work(w: World, check: Line, prompt: string): Promise<Working> {
  const repo = await repoWith(w, check);
  const held = JSON.parse(readFileSync(w.drafts, 'utf8')) as { drafts: Line[] };
  writeFileSync(w.drafts, `${JSON.stringify({ drafts: [...held.drafts, draftOf(prompt, `${prompt} The check of kind relay holds.`)] })}\n`);
  const from = await lastPosition(w);
  const session = new Session(w, repo);
  await session.start();
  await session.typed(prompt);
  const taskOf = (all: Line[]): string | undefined => all.find((e) => e.kind === 'user.ask' && e.session === session.id)?.data.tasks?.[0] as string | undefined;
  const locked = (all: Line[]): boolean => taskOf(all) !== undefined && all.some((e) => e.kind === 'definition.locked' && e.data.task_ref === taskOf(all));
  const task = taskOf(await awaitEvents(w, locked))!;
  const end = async (words: string): Promise<Judged> => {
    await session.ranInShell('cat README.md');
    const stopped = await lastPosition(w);
    await session.stop(words);
    const claimed = (all: Line[]): Line | undefined => all.find((e) => e.kind === 'claim.made' && Number(e.log_pos) > stopped && e.data.task_ref === task);
    const made = claimed(await awaitEvents(w, (all) => claimed(all) !== undefined))!;
    const claim = `claim:${String(made.id)}`;
    const verdicts = (all: Line[]): Line[] => all.filter((e) => e.kind === 'verdict.made' && String(e.data.claim ?? e.subject) === claim);
    const all = await awaitEvents(w, (all) => verdicts(all).length > 0);
    session.close();
    const about = all.filter((e) => Number(e.log_pos) > stopped && (String(e.data.claim ?? '') === claim || String(e.subject ?? '') === claim) && e.kind !== 'ask.created');
    const runs = about.filter((e) => e.kind === 'run.started').map((e) => `run:${String(e.id)}`);
    const ended = all.filter((e) => e.kind === 'run.finished' && runs.some((r) => r === e.subject || r === e.data.run));
    await deep(w, ['report', claim]);
    return { outcome: String(verdicts(all).at(-1)?.data.outcome ?? 'no verdict'), words: redact(JSON.stringify([...about, ...ended].map((e) => e.data))), claim, asks: asksSince(all, from) };
  };
  return { w, session, from, prompt, end };
}

export const MACHINE: Record<string, number> = { [OTHER_BINARY]: 62, [HOST_BINARY]: 183 };
export const machineOf = (file: string): number => {
  const head = readFileSync(file).subarray(0, 20);
  return head.subarray(0, 4).toString('latin1') === '\x7fELF' ? head.readUInt16LE(18) : 0;
};
export interface Release { dir: string; said: string; files: Record<string, string> }
export function buildRelease(): Release {
  const { dir: tmp } = tempDir();
  const dir = join(tmp, 'relay');
  const r = spawnSync(NODE, ['scripts/release-relay.mjs', '--out', dir], { cwd: REPO, encoding: 'utf8', timeout: 1_800_000, maxBuffer: 1 << 28 });
  const listing = existsSync(join(dir, 'listing.json')) ? parse(readFileSync(join(dir, 'listing.json'), 'utf8')) : undefined;
  const files = Object.fromEntries(((Array.isArray(listing?.files) ? listing.files : []) as Line[]).map((f) => [String(f.path), String(f.sha256)]));
  return { dir, said: shown({ code: r.status, stdout: r.stdout ?? '', stderr: r.stderr || String(r.error ?? '') }), files };
}
