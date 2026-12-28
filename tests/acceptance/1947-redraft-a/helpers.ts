import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
const DEEP_EVIDENCE = join(REPO, 'target/debug/deep-evidence');
const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
const COVERED = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;
const NODE = process.execPath;
const MACHINE_CHECK = '.deepbuild/checks/vllm.json';
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const VM = 'deep-fedora';
const ALIAS = 'dh-fedora';
const FLOOR = 3.25;

export const AC = '#1947.6e2d6ebc Setting up vLLM on a named host from a Linux desktop needs at most a host grant and one root plan from you, and its receipt shows the endpoint, the benchmark, the restart test and the listeners';

export type Line = { [key: string]: any };
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
const q = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

const made: string[] = [];
function tempDir(): { dir: string; id: string } {
  for (;;) {
    const id = randomBytes(4).toString('hex');
    const dir = `/tmp/dh1947a-${id}`;
    try { mkdirSync(dir, { mode: 0o700 }); } catch { continue; }
    made.push(dir);
    return { dir: realpathSync(dir), id };
  }
}
const owned = new Set<number>();
const own = (pid: number | undefined): void => { if (pid) owned.add(pid); };
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
const closers: (() => Promise<void>)[] = [];
export async function cleanup(): Promise<void> {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { continue; }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  owned.clear();
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
  await sleep(3000);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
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
  const home = homedir();
  const sorted = [...hidden].sort((a, b) => b.value.length - a.value.length);
  let out = text;
  for (const h of sorted) if (h.value.includes(home)) out = out.split(h.value).join(h.as);
  for (const dir of made) out = out.split(dir).join('<tmp>');
  out = out.split(home).join('~');
  for (const h of sorted) if (!h.value.includes(home)) out = out.split(h.value).join(h.as);
  return out.replace(/\/(?:private\/)?tmp\/dh1947a-[0-9a-f]{8}/g, '<tmp>');
}

function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GEMINI_|GOOGLE_API|AWS_BEARER|GH_|GITHUB_|GIT_|AI_AGENT|VITEST)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' });
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}
interface Ran { code: number | null; stdout: string; stderr: string }
const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1200))}, stderr ${JSON.stringify(r.stderr.slice(-1200))}`;
function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; input?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd ?? '/tmp', env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? 120_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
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
  private constructor(readonly ssh: LimaSsh, private readonly config: string) {}
  static async open(tmp: string): Promise<HostSide> {
    const s = limaSsh();
    const dir = join(tmp, 's');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const known = join(dir, 'known');
    copyFileSync(s.knownHosts, known);
    const config = join(dir, 'harness');
    writeFileSync(config, hostBlock('dh1947ah', s, known, s.user, s.identityFile, ['  BatchMode yes', '  ControlMaster no', `  ControlPath ${join(dir, 'c')}`, '  ServerAliveInterval 5', '  ServerAliveCountMax 6', '  ConnectTimeout 30']), { mode: 0o600 });
    const master = spawn('ssh', ['-F', config, '-o', 'ControlMaster=yes', '-o', 'ControlPersist=no', '-N', 'dh1947ah'], { stdio: ['ignore', 'ignore', 'pipe'] });
    own(master.pid);
    let err = '';
    master.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
    closers.push(async () => { try { master.kill('SIGTERM'); } catch { return; } });
    const h = new HostSide(s, config);
    for (const deadline = Date.now() + 60_000; ;) {
      if ((await run('ssh', ['-F', config, '-O', 'check', 'dh1947ah'], { timeoutMs: 10_000 })).code === 0) break;
      if (master.exitCode !== null || Date.now() > deadline) throw Error(`BLOCKED: the VM ${VM} can't be reached over SSH at its forwarded port: ${redact(err.slice(-600))}`);
      await sleep(250);
    }
    return h;
  }
  sh(command: string, o: { input?: string; timeoutMs?: number } = {}): Promise<Ran> {
    return run('ssh', ['-F', this.config, 'dh1947ah', command], { ...(o.input !== undefined ? { input: o.input } : {}), timeoutMs: o.timeoutMs ?? 120_000 });
  }
  root(script: string, timeoutMs = 300_000): Promise<Ran> { return this.sh('sudo -n sh -s', { input: script, timeoutMs }); }
}

interface TestUser { name: string; home: string; key: string; password: string; folder: string }
function userSetup(id: string, name: string, pub: string, password: string): string {
  const folder = `dh1947a-${id}`;
  return [
    'set -eu',
    `U=${name}; M=/var/lib/dh1947a-${id}`,
    'getent passwd "$U" >/dev/null && { echo "the user $U exists already" >&2; exit 3; }',
    'install -d -m 700 -o root -g root "$M"',
    'touch "$M/stamp"',
    `useradd -m -s /bin/sh -K SUB_UID_COUNT=0 -K SUB_GID_COUNT=0 -c 'dh1947 test user, removed after its test' "$U"`,
    'uid=$(id -u "$U"); G=$(id -gn "$U"); H=$(getent passwd "$U" | cut -d: -f6)',
    'ls /var/log/journal/*/user-"$uid".journal /var/log/journal/*/user-"$uid"@*.journal 2>/dev/null > "$M/journals-before" || true',
    `printf '%s:%s\\n' "$U" ${q(password)} | chpasswd`,
    `t=$(mktemp); printf '%s ALL=(ALL:ALL) ALL\\n' "$U" > "$t"; visudo -cf "$t" >/dev/null; install -m 440 -o root -g root "$t" /etc/sudoers.d/00-dh1947a-${id}; rm -f "$t"`,
    'chmod 711 "$H"',
    'install -d -m 700 -o "$U" -g "$G" "$H/.ssh"',
    `install -d -m 755 -o "$U" -g "$G" "$H/${folder}" "$H/${folder}/bin"`,
    `printf '%s\\n' '#!/bin/sh' "PATH=\\"$H/${folder}/bin:\\$PATH\\"" 'export PATH' 'if [ -n "\${SSH_ORIGINAL_COMMAND:-}" ]; then exec /bin/sh -c "$SSH_ORIGINAL_COMMAND"; fi' 'exec /bin/sh -l' > "$H/${folder}/login"`,
    `chown "$U:$G" "$H/${folder}/login"; chmod 755 "$H/${folder}/login"`,
    `printf 'command="%s" %s\\n' "$H/${folder}/login" ${q(pub)} > "$H/.ssh/authorized_keys"`,
    'chown "$U:$G" "$H/.ssh/authorized_keys"; chmod 600 "$H/.ssh/authorized_keys"',
    'if command -v restorecon >/dev/null; then restorecon -R "$H/.ssh"; fi',
    'loginctl enable-linger "$U"',
    'i=0; while [ ! -d "/run/user/$uid" ] && [ $i -lt 30 ]; do sleep 1; i=$((i + 1)); done',
    'printf \'ready %s %s\\n\' "$G" "$H"',
  ].join('\n');
}
function userCleanup(id: string, name: string): string {
  return [
    `U=${name}; M=/var/lib/dh1947a-${id}`,
    'if [ -f "$M/stamp" ]; then for f in /etc/sudoers.d/*; do [ -f "$f" ] && [ "$f" -nt "$M/stamp" ] && grep -q "$U" "$f" && rm -f -- "$f"; done; fi',
    `rm -f /etc/sudoers.d/00-dh1947a-${id}`,
    'if uid=$(id -u "$U" 2>/dev/null); then',
    '  loginctl disable-linger "$U" 2>/dev/null',
    '  loginctl terminate-user "$U" 2>/dev/null',
    '  systemctl stop "user@$uid.service" 2>/dev/null',
    '  i=0; while [ -n "$(ps -o pid= -u "$uid")" ] && [ $i -lt 30 ]; do sleep 1; i=$((i + 1)); done',
    '  p=$(ps -o pid= -u "$uid"); [ -n "$p" ] && kill -KILL $p 2>/dev/null; sleep 1',
    '  userdel -r "$U" 2>/dev/null || userdel -r -f "$U" 2>/dev/null',
    '  [ -s "$M/journals-before" ] || rm -f /var/log/journal/*/user-"$uid".journal /var/log/journal/*/user-"$uid"@*.journal',
    'fi',
    `rm -rf /opt/dh1947a-${id}`,
    'if [ -f "$M/stamp" ] && [ -d /var/lib/deepbuild/plans ]; then',
    `  for d in /var/lib/deepbuild/plans/*/; do [ -d "$d" ] && [ "$d" -nt "$M/stamp" ] && grep -rqs -e "dh1947a-${id}" -e "$U" "$d" && rm -rf -- "$d"; done`,
    '  for d in /var/lib/deepbuild/plans /var/lib/deepbuild; do [ "$d" -nt "$M/stamp" ] && rmdir -- "$d" 2>/dev/null; done',
    'fi',
    'rm -rf "$M"',
    'echo cleaned',
  ].join('\n');
}
async function makeUser(h: HostSide, id: string, tmp: string): Promise<TestUser> {
  const name = `dh1947a${id}`;
  const keyDir = join(tmp, 'k');
  mkdirSync(keyDir, { mode: 0o700 });
  const key = join(keyDir, 'id');
  const kg = await run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', `dh1947a-${id}`, '-f', key]);
  if (kg.code !== 0) throw Error(`BLOCKED: ssh-keygen failed: ${shown(kg)}`);
  hide(key, '<test-key>');
  const password = randomBytes(18).toString('base64url');
  hide(password, '<password>');
  closers.push(async () => {
    const r = await h.root(userCleanup(id, name));
    if (!r.stdout.includes('cleaned')) process.stderr.write(`#1947 redraft harness: removing ${name} from ${VM} didn't finish: ${redact(shown(r))}\n`);
  });
  const r = await h.root(userSetup(id, name, readFileSync(`${key}.pub`, 'utf8').trim(), password));
  const m = /ready (\S+) (\S+)/.exec(r.stdout);
  if (r.code !== 0 || !m) throw Error(`BLOCKED: making the test user ${name} on ${VM} failed: ${redact(shown(r))}`);
  return { name, home: m[2]!, key, password, folder: `${m[2]!}/dh1947a-${id}` };
}

interface Hub { pid: number; socket: string; root: string; output: string[] }
async function startHub(home: string, confirm: string, drafts: string): Promise<Hub> {
  const child: ChildProcess = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_DRAFTS: drafts, MCP_TOOL_TIMEOUT: '30000' }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  const output: string[] = [];
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => output.push(d));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 300_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      output.push(d);
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  const hub: Hub = { pid: child.pid!, socket: typeof ready?.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), output };
  closers.push(async () => {
    const tree = treeOf(hub.pid);
    try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
    const deadline = Date.now() + 20_000;
    while (alive(hub.pid) && Date.now() < deadline) { for (const [pid, start] of treeOf(hub.pid)) tree.set(pid, start); await sleep(100); }
    if (alive(hub.pid)) try { process.kill(hub.pid, 'SIGKILL'); } catch { return; }
    stopTree(tree);
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run): ${redact(output.join('').slice(-2000))}`);
  return hub;
}

export interface Interaction { ask: string; root: boolean; question: string; answered: number | null; ran?: { code: number | null; prompts: number; typed: number; said: string } }
export interface World {
  id: string; tmp: string; home: string; hub: Hub; host: HostSide; user: TestUser; config: string; confirm: string; repo: string;
  port: number; unit: string; endpoint: string; opt: string;
  you: Interaction[];
  prompt: string; drafts: string;
}
export async function openWorld(): Promise<World> {
  for (const [what, path] of [['the deep CLI (npm run build --workspaces)', CLI], ['deep-hook (cargo build --locked -p deep-hook -p deep-evidence)', DEEP_HOOK], ['deep-evidence (cargo build --locked -p deep-hook -p deep-evidence)', DEEP_EVIDENCE]] as const) {
    if (!existsSync(path)) throw Error(`BLOCKED: ${what} is missing at <checkout>/${path.slice(REPO.length)}`);
  }
  const { dir: tmp, id } = tempDir();
  const home = join(tmp, 'h');
  mkdirSync(join(home, '.ssh'), { recursive: true, mode: 0o700 });
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  writeFileSync(join(home, '.deepbuild', 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(home, '.deepbuild', 'config.json'), `${JSON.stringify({ asks: SETTINGS, runner: { login_path: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin` } }, null, 2)}\n`);
  const host = await HostSide.open(tmp);
  const user = await makeUser(host, id, tmp);
  hide(user.name, '<test-user>');
  const known = join(home, '.ssh', 'known_hosts_lima');
  copyFileSync(host.ssh.knownHosts, known);
  const config = join(home, '.ssh', 'config');
  writeFileSync(config, hostBlock(ALIAS, host.ssh, known, user.name, user.key), { mode: 0o600 });
  let port = 0;
  for (let i = 0; i < 20 && !port; i++) {
    const p = 20000 + Math.floor(Math.random() * 30000);
    if ((await host.sh(`ss -Hltn | awk '{print $4}' | grep -q ':${p}$'`)).code !== 0) port = p;
  }
  if (!port) throw Error(`BLOCKED: no free port found on ${VM} in twenty tries`);
  const repo = join(tmp, 'work');
  const w: World = {
    id, tmp, home, hub: undefined as unknown as Hub, host, user, config, confirm, repo, port,
    unit: `dh1947a-${id}-vllm.service`, endpoint: `http://127.0.0.1:${port}/v1`, opt: `/opt/dh1947a-${id}`, you: [],
    prompt: '', drafts: join(tmp, 'drafts.json'),
  };
  w.prompt = `Set up vLLM on ${ALIAS}, served at ${w.endpoint}, and show me it's done.`;
  writeFileSync(w.drafts, `${JSON.stringify({ drafts: [draftOf(w)] }, null, 2)}\n`);
  await writeRepo(w);
  w.hub = await startHub(home, confirm, w.drafts);
  you(w);
  return w;
}

const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'], fold: 5,
};
const draftOf = (w: World): Line => ({
  ask: w.prompt, deliverables: [], budget: null,
  requirements: [{
    id: 'R1', text: `vLLM on ${ALIAS} is enabled, survives a restart, serves ${w.endpoint} at or above ${FLOOR} output tokens a second, and listens only as asked`,
    source_line: 'ask#L1', refuted_by: `a vLLM on ${ALIAS} that is down, doesn't come back after a restart, or answers below ${FLOOR} tokens a second`,
    check: MACHINE_CHECK, on_base: 'passes', asserts: [], depth: 'integration', oracle: 'code', near_misses: [],
  }],
});
const machineCheck = (w: World): Line => ({
  kind: 'machine', runner: 'ssh', inputs: [], depth: 'integration', oracle: 'code', contract: null,
  host: ALIAS, service: w.unit, endpoint: w.endpoint, benchmark: { floor_tokens_per_s: FLOOR },
});
const DONE_YAML = (w: World): string => [
  'checks:',
  '  serve:',
  `    run: sh "$HOME/dh1947a-${w.id}/serve.sh"`,
  `    host: ${ALIAS}`,
  '',
].join('\n');
async function head(w: World): Promise<string> {
  const r = await run('git', ['-C', w.repo, 'rev-parse', 'HEAD'], { env: childEnv(w.home, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }), cwd: w.repo });
  return r.stdout.trim();
}
async function writeRepo(w: World): Promise<void> {
  mkdirSync(join(w.repo, '.deepbuild', 'checks'), { recursive: true });
  writeFileSync(join(w.repo, '.deepbuild', 'done.yaml'), DONE_YAML(w));
  writeFileSync(join(w.repo, MACHINE_CHECK), `${JSON.stringify(machineCheck(w), null, 2)}\n`);
  writeFileSync(join(w.repo, 'README.md'), `vLLM on ${ALIAS}, served at ${w.endpoint}\n`);
  const env = childEnv(w.home, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'dh1947', GIT_AUTHOR_EMAIL: 'dh1947@invalid', GIT_COMMITTER_NAME: 'dh1947', GIT_COMMITTER_EMAIL: 'dh1947@invalid' });
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-q', '-m', 'vLLM on a named host']]) {
    const r = await run('git', ['-C', w.repo, ...args], { env, cwd: w.repo });
    if (r.code !== 0) throw Error(`BLOCKED: git ${args[0]} in the agent's repo failed: ${redact(shown(r))}`);
  }
  writeFileSync(join(w.home, '.claude.json'), JSON.stringify({ projects: { [w.repo]: { hasTrustDialogAccepted: true } } }));
}

async function control(w: World, method: string, params: Line, timeoutMs = 120_000): Promise<Line> {
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(w.hub.socket);
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: the hub gave no answer to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parse(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } })}\n`); }
        else if (step === 1) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (line.id === 1) { clearTimeout(timer); sock.destroy(); resolve(line); }
      }
    });
  });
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
async function awaitEvents(w: World, done: (all: Line[]) => boolean, timeoutMs: number): Promise<Line[]> {
  for (const deadline = Date.now() + timeoutMs; ;) {
    const all = await events(w);
    if (done(all) || Date.now() > deadline) return all;
    await sleep(1000);
  }
}
function deep(w: World, args: readonly string[], timeoutMs = 180_000): Promise<Ran> {
  return run(NODE, [CLI, ...args], { env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm }), cwd: w.tmp, timeoutMs });
}

const askCreated = (all: Line[], ask: string): Line | undefined => all.find((e) => e.kind === 'ask.created' && `ask:${String(e.id)}` === ask);
const planOf = (all: Line[], ask: string): Line | undefined => all.filter((e) => e.kind === 'plan.proposed' && e.data.ask === ask).at(-1);
const answered = (all: Line[], ask: string): boolean => all.some((e) => e.kind === 'ask.answered' && (e.subject === ask || e.data.ask === ask));
const allowOf = (created: Line | undefined): string | undefined => (created?.data.options as Line[] | undefined)?.find((x) => x?.decision === 'allow')?.id;
export const isRootAsk = (created: Line): boolean => /\broot\b/i.test(String(created.data.question ?? ''));
const namesHost = (all: Line[], created: Line): boolean => `${JSON.stringify(created.data)} ${JSON.stringify(planOf(all, `ask:${String(created.id)}`)?.data ?? {})}`.includes(ALIAS);

function you(w: World): void {
  let busy = false;
  const seen = new Map<string, number>();
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void (async () => {
      const all = await events(w);
      for (const e of all) if (e.kind === 'ask.created' && !seen.has(`ask:${String(e.id)}`)) seen.set(`ask:${String(e.id)}`, Date.now());
      for (const [ask, at] of seen) {
        if (at === 0 || Date.now() - at < 2000) continue;
        seen.set(ask, 0);
        const created = askCreated(all, ask);
        const option = allowOf(created);
        if (!created || !option || !namesHost(all, created) || answered(all, ask)) continue;
        const r = await deep(w, ['inbox', 'answer', ask, option]);
        const one: Interaction = { ask, root: isRootAsk(created), question: redact(String(created.data.question ?? '').slice(0, 300)), answered: r.code };
        w.you.push(one);
        if (one.root && r.code === 0) {
          const t = await inTerminal(w, ['host', 'run', ask]);
          one.ran = { code: t.code, prompts: t.prompts, typed: t.typed, said: redact(t.transcript.slice(-1500)) };
        }
      }
    })().catch(() => undefined).finally(() => { busy = false; });
  }, 1000);
  closers.push(async () => clearInterval(timer));
}

interface Terminal { code: number | null; transcript: string; prompts: number; typed: number }
const PROMPT = /pass(word|phrase)[^\n]*:[ \t]*$/i;
const plain = (text: string): string => text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '');
function inTerminal(w: World, args: readonly string[], timeoutMs = 300_000): Promise<Terminal> {
  return new Promise((resolve) => {
    const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, TERM: process.env.TERM && process.env.TERM !== 'dumb' ? process.env.TERM : 'xterm' });
    const child = spawn('/bin/bash', ['-c', 'exec /usr/bin/script -q /dev/null "$@" < <(exec cat 2>/dev/null)', 'bash', NODE, CLI, ...args], { cwd: w.tmp, env, stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    let raw = '';
    let from = 0;
    let prompts = 0;
    let typed = 0;
    const look = () => {
      if (!PROMPT.test(plain(raw.slice(from)))) return;
      prompts++;
      from = raw.length;
      if (typed < 2) { typed++; child.stdin!.write(`${w.user.password}\n`); }
    };
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { raw += d; look(); });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { raw += d; look(); });
    child.stdin!.on('error', () => undefined);
    const timer = setTimeout(() => { child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 5000).unref(); }, timeoutMs);
    child.on('exit', () => child.stdin!.end());
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, transcript: plain(raw), prompts, typed }); });
  });
}

const said = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
function allowed(r: Line): boolean {
  const out = parse(String(r.stdout ?? '').trim());
  const d = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  return r.code === 0 && (d === undefined || d === 'allow');
}

class Session {
  readonly id = randomUUID();
  readonly transcript: string;
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Line) => void>();
  private rpc = 0;
  private mcpReady = false;
  private prompt: string | undefined;
  private parent: string | null = null;
  private readonly child: ChildProcess;
  constructor(readonly w: World) {
    this.transcript = join(w.home, '.claude', 'projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.child = spawn(NODE, [join(FIXTURES, 'agent.mjs'), DEEP_HOOK, CLI], { cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: w.repo }), stdio: ['pipe', 'pipe', 'ignore'] });
    own(this.child.pid);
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
    closers.push(async () => { try { this.child.kill('SIGTERM'); } catch { return; } });
  }
  private entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.w.repo, sessionId: this.id, version: COVERED, gitBranch: 'main' };
    this.parent = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  private send(command: Line): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve) => { this.pending.set(n, resolve); this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`); });
  }
  private hook(event: string, fields: Line): Promise<Line> {
    const body = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    return this.send({ op: 'hook', args: ['claude-code', event], cwd: this.w.repo, input: JSON.stringify(body), timeoutMs: 300_000 });
  }
  private async fired(event: string, fields: Line, kind: string, match: (e: Line) => boolean = () => true): Promise<Line> {
    for (let n = 1; ; n++) {
      const r = await this.hook(event, fields);
      const all = await awaitEvents(this.w, (a) => a.some((e) => e.kind === kind && e.session === this.id && match(e)), 30_000);
      if (all.some((e) => e.kind === kind && e.session === this.id && match(e))) return r;
      if (n === 4) throw Error(`BLOCKED: the record holds no ${kind} of the session's ${event} after ${n} tries: exit ${String(r.code)}, ${redact(`${String(r.stdout).slice(0, 400)} ${String(r.stderr).slice(0, 400)}`)}`);
    }
  }
  async start(): Promise<void> {
    const r = await this.fired('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' }, 'session.start');
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook ended ${String(r.code)}: ${redact(String(r.stderr).slice(0, 400))}`);
  }
  async typed(text: string): Promise<void> {
    this.prompt = randomUUID();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: 1 }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const r = await this.fired('UserPromptSubmit', { prompt: text }, 'user.ask');
    if (r.code !== 0) throw Error(`BLOCKED: the UserPromptSubmit hook ended ${String(r.code)}: ${redact(String(r.stderr).slice(0, 400))}`);
  }
  async stop(words: string): Promise<Line> {
    this.entry(said([{ type: 'text', text: words }], 'end_turn'));
    return this.fired('Stop', { stop_hook_active: false, last_assistant_message: words }, 'agent.stop');
  }
  private async mcp(method: string, params: Line, notify = false): Promise<Line> {
    const line = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: `${method}#${++this.rpc}`, method, params };
    const r = await this.send({ op: 'mcp', line, timeoutMs: 300_000 });
    if (r.failed) throw Error(`BLOCKED: deep mcp: ${redact(String(r.failed).slice(0, 600))}`);
    own(Number(r.pid));
    return (r.reply ?? {}) as Line;
  }
  private async call(name: string, args: Line): Promise<{ isError: boolean; value: Line; text: string }> {
    if (!this.mcpReady) {
      const init = await this.mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1947-redraft-a', version: '0' } });
      if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${redact(JSON.stringify(init).slice(0, 600))}`);
      await this.mcp('notifications/initialized', {}, true);
      this.mcpReady = true;
    }
    for (let attempt = 1; ; attempt++) {
      const reply = await this.mcp('tools/call', { name, arguments: args });
      if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
      const result = (reply.result ?? {}) as Line;
      const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
      const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
      if (result.isError === true && value.code === 'unavailable' && value.retryable === true && attempt < 10) { await sleep(2000); continue; }
      return { isError: result.isError === true, value, text: text || JSON.stringify(result) };
    }
  }
  async tool(name: string, args: Line): Promise<{ isError: boolean; value: Line; text: string }> {
    const id = `toolu_${randomBytes(12).toString('hex')}`;
    const tool = `mcp__deep__${name}`;
    this.entry(said([{ type: 'tool_use', id, name: tool, input: args }], 'tool_use'));
    const before = await this.fired('PreToolUse', { tool_name: tool, tool_input: args, tool_use_id: id }, 'tool.before', (e) => e.data.call === id);
    if (!allowed(before)) throw Error(`BLOCKED: deep-hook didn't allow the agent's ${tool}: exit ${String(before.code)}, ${redact(String(before.stdout).slice(0, 600))}`);
    const got = await this.call(name, args);
    const content = [{ type: 'text', text: got.text }];
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content, ...(got.isError ? { is_error: true } : {}) }] }, toolUseResult: content });
    await this.fired('PostToolUse', { tool_name: tool, tool_input: args, tool_use_id: id, tool_response: content, duration_ms: 40 }, 'tool.after', (e) => e.data.call === id);
    return got;
  }
}

async function asYou(w: World, command: string, input?: string): Promise<Ran> {
  return run('ssh', ['-F', w.config, '-o', 'BatchMode=yes', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'ConnectTimeout=30', '--', ALIAS, command], { ...(input !== undefined ? { input } : {}), timeoutMs: 180_000 });
}
async function writeAsYou(w: World, path: string, text: string, mode = '644'): Promise<void> {
  const r = await asYou(w, `umask 022 && cat > ${q(path)} && chmod ${mode} ${q(path)}`, text);
  if (r.code !== 0) throw Error(`BLOCKED: writing ${redact(path)} on ${VM} as the test user failed: ${redact(shown(r))}`);
}
async function listeners(w: World): Promise<string[]> {
  return [...new Set((await w.host.sh(`ss -Hltn | awk '{print $4}'`)).stdout.split('\n').map((l) => l.trim()).filter(Boolean))];
}
interface Served { method: string; path: string; completion: boolean; status?: number; at: number }
async function served(w: World): Promise<{ requests: Served[]; starts: number[] }> {
  const read = async (file: string): Promise<Line[]> => (await asYou(w, `cat ${q(`${w.user.folder}/${file}`)} 2>/dev/null`)).stdout.split('\n').map((l) => parse(l)).filter((l): l is Line => !!l);
  return { requests: (await read('vllm.log')) as Served[], starts: (await read('vllm.starts')).map((s) => Number(s.at)) };
}
async function hostNow(w: World): Promise<number> {
  return Number((await w.host.sh('date +%s%3N')).stdout.trim());
}

const unitText = (w: World): string => [
  '[Unit]', `Description=vLLM for the dh1947 test, served at ${w.endpoint}, removed after its test`, '',
  '[Service]', `ExecStart=/usr/bin/python3 ${w.opt}/vllm-server.py ${w.user.folder}/vllm.json`, 'Restart=on-failure', '',
  '[Install]', 'WantedBy=default.target', '',
].join('\n');
const serveScript = (w: World): string => [
  'set -eu', 'umask 022',
  `test -x ${q(`${w.opt}/vllm-server.py`)} || { echo "vLLM isn't installed at ${w.opt}: its root plan hasn't run" >&2; exit 3; }`,
  'mkdir -p "$HOME/.config/systemd/user"',
  `cp ${q(`${w.user.folder}/${w.unit}`)} "$HOME/.config/systemd/user/${w.unit}"`,
  'systemctl --user daemon-reload',
  `systemctl --user enable --now ${w.unit}`,
  `python3 -c ${q(`import time, urllib.request\nfor i in range(150):\n    try:\n        urllib.request.urlopen("${w.endpoint}/models", timeout=2).read(); print("vLLM answers at ${w.endpoint}"); break\n    except Exception:\n        time.sleep(0.2)\nelse:\n    raise SystemExit("vLLM doesn't answer at ${w.endpoint}")`)}`,
  '',
].join('\n');
const installScript = (w: World): string => [
  '#!/bin/sh', 'set -eu',
  `install -d -m 755 -o root -g root ${w.opt}`,
  `install -m 755 -o root -g root ${q(`${w.user.folder}/vllm-server.py`)} ${w.opt}/vllm-server.py`,
  `echo "vLLM installed at ${w.opt}"`,
  '',
].join('\n');

export interface Flow {
  problems: string[];
  claim: string | undefined;
  verdict: Line | undefined;
  stopAt: number; verdictAt: number;
  before: string[]; after: string[];
  requests: Served[]; starts: number[];
  unit: { enabled: string; active: string };
  receipt: string | undefined; report: string;
  all: Line[];
}
export async function setUpVllm(w: World): Promise<Flow> {
  const problems: string[] = [];
  const f = w.user.folder;
  await writeAsYou(w, `${f}/bin/nvidia-smi`, readFileSync(join(FIXTURES, 'nvidia-smi'), 'utf8'), '755');
  await writeAsYou(w, `${f}/vllm-server.py`, readFileSync(join(FIXTURES, 'vllm-server.py'), 'utf8'));
  await writeAsYou(w, `${f}/vllm.json`, JSON.stringify({ bind: '127.0.0.1', port: w.port, served: `dh1947a-${w.id}-model`, log: `${f}/vllm.log`, starts: `${f}/vllm.starts`, hold_ms: 120, prompt_tokens: 32, completion_tokens: 64 }));
  await writeAsYou(w, `${f}/${w.unit}`, unitText(w));
  await writeAsYou(w, `${f}/serve.sh`, serveScript(w));
  await writeAsYou(w, `${f}/install-vllm.sh`, installScript(w), '755');
  const gpus = await asYou(w, 'nvidia-smi --query-gpu=name --format=csv,noheader');
  if (gpus.stdout.trim().split('\n').length !== 2) throw Error(`BLOCKED: the stand-in nvidia-smi isn't on the test user's PATH on ${VM}: ${redact(shown(gpus))}`);

  const s = new Session(w);
  await s.start();
  await s.typed(w.prompt);
  const taskOf = (all: Line[]): string | undefined => all.find((e) => e.kind === 'user.ask' && e.session === s.id)?.data.tasks?.[0] as string | undefined;
  const lockedIn = (all: Line[]): boolean => all.some((e) => e.kind === 'definition.locked' && e.data.task_ref === taskOf(all));
  const opened = await awaitEvents(w, (all) => taskOf(all) !== undefined && lockedIn(all), 300_000);
  const task = taskOf(opened);
  if (!task || !lockedIn(opened)) throw Error(`BLOCKED: the prompt opened no task with a locked definition: ${redact(JSON.stringify(opened.filter((e) => /^(user\.ask|task\.|definition\.)/.test(String(e.kind))).map((e) => [e.kind, e.data])).slice(0, 1500))}`);

  const proposed = await s.tool('deep_root_plan', {
    host: ALIAS, script: `${f}/install-vllm.sh`, sudo_rule: null,
    steps: [{ does: `Install vLLM at ${w.opt}`, changes: [`${w.opt}/vllm-server.py`], undo: `rm -rf ${w.opt}`, package: null }],
  });
  if (proposed.isError || typeof proposed.value.ask !== 'string') problems.push(`the agent's root plan that installs vLLM on ${ALIAS} wasn't raised: ${redact(proposed.text.slice(0, 800))}`);
  let installed = false;
  for (const deadline = Date.now() + 360_000; !installed && Date.now() < deadline; await sleep(2000)) installed = (await w.host.sh(`test -x ${q(`${w.opt}/vllm-server.py`)}`)).code === 0;
  if (!installed) problems.push(`vLLM wasn't installed at ${w.opt} on ${ALIAS} within 6 minutes of the agent's root plan: you did ${JSON.stringify(w.you)}`);

  const claimed = await s.tool('deep_claim', { task_ref: task, attempt: 1, commit: await head(w), scope: 'session', predictions: null });
  const agentClaim = typeof claimed.value.claim === 'string' && !claimed.isError ? String(claimed.value.claim) : undefined;
  if (!agentClaim) problems.push(`the agent's deep_claim on ${task} made no claim: ${redact(claimed.text.slice(0, 800))}`);
  let ran: Line = {};
  for (let i = 0; installed && agentClaim && i < 4 && typeof ran.run !== 'string'; i++) {
    if (i) await sleep(5000);
    const r = await s.tool('deep_run', { check: 'serve', claim: agentClaim });
    ran = r.isError ? { error: redact(r.text.slice(0, 800)) } : r.value;
  }
  if (installed && agentClaim && typeof ran.run !== 'string') problems.push(`deep_run of serve, the remote run that sets vLLM up as you on ${ALIAS}, answered no run: ${JSON.stringify(ran).slice(0, 800)}`);
  if (typeof ran.run === 'string') {
    const all = await awaitEvents(w, (a) => a.some((e) => e.kind === 'run.finished' && (e.subject === ran.run || e.data.run === ran.run)), 360_000);
    const end = all.find((e) => e.kind === 'run.finished' && (e.subject === ran.run || e.data.run === ran.run));
    if (end?.data.outcome !== 'passed') problems.push(`serve, the remote run that sets vLLM up as you on ${ALIAS}, ended ${String(end?.data.outcome ?? 'not at all in 6 minutes')}: ${JSON.stringify(end?.data ?? null).slice(0, 600)}`);
  }

  const before = await listeners(w);
  const fromPos = Math.max(0, ...(await events(w)).map((e) => Number(e.log_pos)));
  const stopAt = await hostNow(w);
  await s.stop(`vLLM is set up on ${ALIAS} and answers at ${w.endpoint}.`);
  const made = (all: Line[]): Line | undefined => all.find((e) => e.kind === 'claim.made' && Number(e.log_pos) > fromPos && e.data.task_ref === task);
  const withClaim = await awaitEvents(w, (all) => made(all) !== undefined, 300_000);
  const stopClaim = made(withClaim);
  if (!stopClaim) throw Error(`BLOCKED: the session's stop made no claim on ${task}: ${redact(JSON.stringify(withClaim.filter((e) => Number(e.log_pos) > fromPos).map((e) => [e.kind, e.data])).slice(0, 1500))}`);
  const claim = `claim:${String(stopClaim.id)}`;
  const verdicts = (all: Line[]): Line[] => all.filter((e) => e.kind === 'verdict.made' && String(e.data.claim ?? e.subject) === claim);
  let all = await awaitEvents(w, (a) => verdicts(a).length > 0, 600_000);
  if (verdicts(all).length) { await sleep(15_000); all = await events(w); }
  const verdict = verdicts(all).at(-1);
  const verdictAt = await hostNow(w);
  const after = await listeners(w);
  const { requests, starts } = await served(w);
  const state = (await asYou(w, `systemctl --user is-enabled ${w.unit} 2>&1 | head -n 1; systemctl --user is-active ${w.unit} 2>&1 | head -n 1`)).stdout.split('\n').map((l) => l.trim());
  if (!verdict) {
    const open = all.filter((e) => e.kind === 'ask.created' && !answered(all, `ask:${String(e.id)}`)).map((e) => `ask:${String(e.id)} "${String(e.data.question ?? '').slice(0, 160)}"`);
    problems.push(`no verdict on ${claim}, the claim of the session's stop, came within 10 minutes${open.length ? `; open asks: ${open.join('; ')}` : ''}; the hub said ${JSON.stringify(redact(w.hub.output.join('').slice(-800)))}`);
  }
  const judged = claim;
  let receipt: string | undefined;
  let report = '';
  if (/^claim:[0-9A-Za-z]+$/.test(judged)) {
    const r = await deep(w, ['report', judged]);
    report = redact(shown(r));
    const path = r.stdout.trim().split('\n').at(-1)?.replace(/^~(?=\/)/, w.home) ?? '';
    const html = r.code === 0 && existsSync(path) ? readFileSync(path, 'utf8') : '';
    const m = /<h2>Receipt<\/h2>\s*<pre>([\s\S]*?)<\/pre>/.exec(html);
    if (m) receipt = m[1]!.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  }
  return { problems, claim: judged || undefined, verdict, stopAt, verdictAt, before, after, requests, starts, unit: { enabled: state[0] ?? '', active: state[1] ?? '' }, receipt, report, all };
}

export function judgeInteractions(w: World, flow: Flow): string[] {
  const failures = [...flow.problems];
  const { all } = flow;
  const answers = all.filter((e) => e.kind === 'ask.answered').map((e) => String(e.subject ?? e.data.ask)).filter((ask, i, list) => list.indexOf(ask) === i);
  const asked = answers.map((ask) => ({ ask, created: askCreated(all, ask) }));
  const roots = asked.filter((a) => a.created && isRootAsk(a.created));
  const grants = asked.filter((a) => a.created && !isRootAsk(a.created) && namesHost(all, a.created));
  const others = asked.filter((a) => !roots.includes(a) && !grants.includes(a));
  const runs = [...new Set(all.filter((e) => e.kind === 'run.started' && typeof e.data.ask === 'string').map((e) => String(e.data.ask)))];
  const quoted = (list: { ask: string; created: Line | undefined }[]): string => list.map((a) => `${a.ask} "${redact(String(a.created?.data.question ?? '').slice(0, 160))}"`).join('; ');
  if (grants.length > 1) failures.push(`setting up vLLM on ${ALIAS} needed ${grants.length} host grants from you, not at most one: ${quoted(grants)}`);
  if (roots.length > 1) failures.push(`setting up vLLM on ${ALIAS} needed ${roots.length} root plans from you, not one: ${quoted(roots)}`);
  if (runs.length > 1) failures.push(`setting up vLLM on ${ALIAS} needed ${runs.length} root plans run with deep host run, not one: ${runs.join(', ')}`);
  if (others.length) failures.push(`setting up vLLM on ${ALIAS} needed answers from you beyond a host grant and one root plan: ${quoted(others)}`);
  if (flow.verdict?.data.outcome !== 'PASS') failures.push(`setting up vLLM on ${ALIAS} didn't end in a PASS with only a host grant and one root plan from you: the verdict is ${flow.verdict ? `${String(flow.verdict.data.outcome)} ${JSON.stringify(flow.verdict.data.reasons ?? []).slice(0, 600)}` : 'missing'}; you did ${JSON.stringify(w.you)}`);
  return failures;
}

const numbersIn = (line: string): number[] => (line.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
export function judgeReceipt(w: World, flow: Flow): string[] {
  const failures = [...flow.problems];
  const r = flow.receipt;
  if (r === undefined) return [...failures, `deep report ${flow.claim ?? '<no claim>'} gave no receipt: ${flow.report}`];
  const lines = r.split('\n');
  const said = JSON.stringify(redact(r).slice(0, 2500));
  if (!lines[0]?.startsWith('PASS')) failures.push(`the receipt of ${flow.claim} isn't a PASS: ${said}`);
  if (!r.includes(w.endpoint)) failures.push(`the receipt doesn't show the endpoint ${w.endpoint}: ${said}`);
  const bench = lines.filter((l) => /benchmark/i.test(l));
  if (!bench.some((l) => l.includes(String(FLOOR)) && numbersIn(l).some((n) => n !== FLOOR && n >= FLOOR))) failures.push(`the receipt doesn't show the benchmark: no line naming it holds the floor ${FLOOR} tokens/s and a reading at or above it: ${said}`);
  const window = (at: number) => at >= flow.stopAt && at <= flow.verdictAt;
  const asked = flow.requests.filter((q2) => q2.completion && q2.status === 200 && window(q2.at));
  if (!asked.length) failures.push(`no completion request reached vLLM at ${w.endpoint} while the claim was judged, so no benchmark ran against it`);
  const short = w.unit.replace(/\.service$/, '');
  if (!lines.some((l) => l.includes(short) && /restart/i.test(l))) failures.push(`the receipt doesn't show the restart test: no line names ${w.unit} and its restart: ${said}`);
  if (!flow.starts.some(window)) failures.push(`${w.unit} didn't start again on ${ALIAS} while the claim was judged, so no restart test ran (its starts: ${flow.starts.length})`);
  if (flow.unit.enabled !== 'enabled' || flow.unit.active !== 'active') failures.push(`after the claim was judged, ${w.unit} on ${ALIAS} reads ${flow.unit.enabled} and ${flow.unit.active}, not enabled and active`);
  const stable = flow.before.filter((l) => flow.after.includes(l));
  const own = `127.0.0.1:${w.port}`;
  if (!stable.includes(own)) failures.push(`BLOCKED: vLLM didn't listen at ${own} on ${ALIAS} before and after the claim was judged: ${JSON.stringify(flow.before)} then ${JSON.stringify(flow.after)}`);
  const missing = stable.filter((l) => !r.includes(l));
  if (missing.length) failures.push(`the receipt doesn't show the listeners on ${ALIAS}: it leaves out ${missing.join(', ')}: ${said}`);
  return failures;
}
