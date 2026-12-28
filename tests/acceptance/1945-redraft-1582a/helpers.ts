import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import {
  aliasOf, allowOf, alive, answerOf, askCreated, childEnv, CLI, deep, events, HostSide, hide, NODE, own, parse, planOf, Provider, q, redact, Relay, REPO, run, shown, tempDir,
  type Hub, type Line, type TestUser, type Vm, type World, type WorldOptions,
} from '../1945/helpers.ts';
import { waitFor, within } from '../65/helpers.ts';
import { channelPackage } from '../65-redraft-1582a/channels.ts';

const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
}, 600_000);

function signal(pid: number, sig: NodeJS.Signals): boolean {
  try { process.kill(pid, sig); return true; } catch { return false; }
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
  for (const [pid, start] of tree) if (now.get(pid) === start) signal(pid, 'SIGKILL');
}

type LimaSsh = HostSide['ssh'];
function hostBlock(name: string, s: LimaSsh, port: number, knownHosts: string, user: string, key: string): string {
  return [
    `Host ${name}`, '  HostName 127.0.0.1', `  Port ${port}`, `  User ${user}`, `  IdentityFile ${key}`, '  IdentitiesOnly yes',
    '  PreferredAuthentications publickey', '  StrictHostKeyChecking yes', `  UserKnownHostsFile ${knownHosts}`,
    `  HostKeyAlias ${s.hostKeyAlias}`, ...(s.ciphers ? [`  Ciphers ${s.ciphers}`] : []), '  Compression no', '  GSSAPIAuthentication no', '',
  ].join('\n');
}

function setupScript(id: string, name: string, pub: string, password: string, policy: boolean): string {
  const M = `/var/lib/dh1945-${id}`;
  return [
    'set -eu',
    `U=${name}; M=${M}`,
    'getent passwd "$U" >/dev/null && { echo "the user $U exists already" >&2; exit 3; }',
    'install -d -m 700 -o root -g root "$M"',
    'touch "$M/stamp"',
    `useradd -m -s /bin/sh -K SUB_UID_COUNT=0 -K SUB_GID_COUNT=0 -c 'dh1945 test user, removed after its test' "$U"`,
    'uid=$(id -u "$U"); G=$(id -gn "$U"); H=$(getent passwd "$U" | cut -d: -f6)',
    'ls /var/log/journal/*/user-"$uid".journal /var/log/journal/*/user-"$uid"@*.journal 2>/dev/null > "$M/journals-before" || true',
    `printf '%s:%s\\n' "$U" ${q(password)} | chpasswd`,
    'install -d -m 700 -o "$U" -g "$G" "$H/.ssh"',
    `printf '%s\\n' ${q(pub)} > "$H/.ssh/authorized_keys"`,
    'chown "$U:$G" "$H/.ssh/authorized_keys"; chmod 600 "$H/.ssh/authorized_keys"',
    'if command -v restorecon >/dev/null; then restorecon -R "$H/.ssh"; fi',
    't=$(mktemp); printf \'%s ALL=(ALL:ALL) ALL\\n\' "$U" > "$t"; visudo -cf "$t" >/dev/null; install -m 440 -o root -g root "$t" "/etc/sudoers.d/dh1945-' + id + '"; rm -f "$t"',
    'loginctl disable-linger "$U" 2>/dev/null || true',
    'chmod 711 "$H"',
    `install -d -m 755 -o "$U" -g "$G" "$H/dh1945-${id}"`,
    ...(policy ? [
      `f=/etc/polkit-1/rules.d/10-dh1945-${id}.rules`,
      `printf '%s\\n' '// dh1945-${id}: a #1945 acceptance test makes lingering need an admin for ${name} alone; removed after the test' 'polkit.addRule(function (action, subject) {' '  if (action.id == "org.freedesktop.login1.set-self-linger" && subject.user == "${name}") return polkit.Result.AUTH_ADMIN;' '});' > "$f.part"`,
      'chmod 644 "$f.part"; mv "$f.part" "$f"',
    ] : []),
    'printf \'ready %s %s %s %s\\n\' "$uid" "$G" "$H" "$(date +%s)"',
  ].join('\n');
}
function cleanupScript(id: string, name: string): string {
  return [
    `U=${name}; M=/var/lib/dh1945-${id}; P=dh1945-${id}`,
    'if uid=$(id -u "$U" 2>/dev/null); then',
    '  loginctl disable-linger "$U" 2>/dev/null',
    '  loginctl terminate-user "$U" 2>/dev/null',
    '  systemctl stop "user@$uid.service" 2>/dev/null',
    '  i=0; while [ -n "$(ps -o pid= -u "$uid")" ] && [ $i -lt 30 ]; do sleep 1; i=$((i + 1)); done',
    '  p=$(ps -o pid= -u "$uid"); [ -n "$p" ] && kill -KILL $p 2>/dev/null; sleep 1',
    '  userdel -r "$U" 2>/dev/null || userdel -r -f "$U" 2>/dev/null',
    '  [ -s "$M/journals-before" ] || rm -f /var/log/journal/*/user-"$uid".journal /var/log/journal/*/user-"$uid"@*.journal',
    'fi',
    `rm -f "/etc/sudoers.d/dh1945-${id}" "/etc/polkit-1/rules.d/10-dh1945-${id}.rules"`,
    'if [ -f "$M/ran" ] && [ -f "$M/stamp" ]; then',
    '  sed -n \'s/^dh1945 [0-9a-f]* file [0-9?]* [0-9?]* [0-7?]* //p\' "$M/ran" | sort -u | while read -r f; do',
    '    case "$f" in /*) ;; *) continue ;; esac',
    '    d=$(dirname -- "$f")',
    '    case "$d" in /|/root|/var|/var/lib|/var/tmp|/tmp|/usr|/usr/*bin|/usr/lib|/usr/local|/etc|/opt|/srv|/home|/home/*/dh1945-*|/run|/dev/shm) rm -f -- "$f"; continue ;; esac',
    '    if [ "$(stat -c %u -- "$d" 2>/dev/null)" = 0 ] && [ "$d" -nt "$M/stamp" ] && [ -z "$(find "$d" -mindepth 1 ! -newer "$M/stamp" -print -quit 2>/dev/null)" ] && basename -- "$d" | grep -Eq \'^[0-9A-Za-z_.:-]{8,}$\' && basename -- "$d" | grep -q \'[0-9]\'; then rm -rf -- "$d"; else rm -f -- "$f"; fi',
    '    p=$(dirname -- "$d"); while [ "$p" != / ] && [ "$p" -nt "$M/stamp" ] && rmdir -- "$p" 2>/dev/null; do p=$(dirname -- "$p"); done',
    '  done',
    'fi',
    'if command -v dpkg >/dev/null && dpkg -s "$P" >/dev/null 2>&1; then dpkg --purge "$P" >/dev/null 2>&1; fi',
    'rm -rf "$M" "/var/lib/$P-made"',
    'echo cleaned',
  ].join('\n');
}
async function makeUser(h: HostSide, id: string, tmp: string, policy: boolean): Promise<TestUser> {
  const name = `dh1945${id}`;
  const keyDir = join(tmp, 'k');
  mkdirSync(keyDir, { mode: 0o700 });
  const key = join(keyDir, 'id');
  const kg = await run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', `dh1945-${id}`, '-f', key]);
  if (kg.code !== 0) throw Error(`BLOCKED: ssh-keygen failed: ${shown(kg)}`);
  hide(key, '<test-key>');
  const password = randomBytes(18).toString('base64url');
  hide(password, '<password>');
  closers.push(async () => {
    const r = await h.root(cleanupScript(id, name), 300_000);
    if (!r.stdout.includes('cleaned')) process.stderr.write(`#1945 harness: removing ${name} from ${h.vm} didn't finish: ${redact(shown(r))}\n`);
  });
  const out = await h.mustRoot(setupScript(id, name, readFileSync(`${key}.pub`, 'utf8').trim(), password, policy), `making the test user ${name}`);
  const m = /ready (\d+) (\S+) (\S+) (\d+)/.exec(out);
  if (!m) throw Error(`BLOCKED: making the test user ${name} on ${h.vm} said ${JSON.stringify(redact(out))}`);
  return { name, uid: Number(m[1]), group: m[2]!, home: m[3]!, key, password, marks: `/var/lib/dh1945-${id}`, since: Number(m[4]) };
}

async function startHub(home: string, env: Record<string, string | undefined>): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  const output: string[] = [];
  let out = '';
  let size = 0;
  const keep = (d: string) => { if (size < 32_000_000) { output.push(d); size += d.length; } };
  child.stderr!.setEncoding('utf8').on('data', keep);
  const ready = await new Promise<Line | undefined>((resolve) => {
    // deadline: the hub's ready line or its exit ends this wait; three minutes turns a hub that never starts into BLOCKED
    const timer = setTimeout(() => resolve(undefined), 180_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      keep(d);
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  const hub: Hub = { pid: child.pid!, socket: typeof ready?.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child, output };
  closers.push(async () => {
    const tree = treeOf(hub.pid);
    if (!signal(hub.pid, 'SIGTERM')) return;
    await within(20_000, () => { for (const [pid, start] of treeOf(hub.pid)) tree.set(pid, start); return !alive(hub.pid); });
    if (alive(hub.pid)) signal(hub.pid, 'SIGKILL');
    stopTree(tree);
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run${env.DEEP_HUB_PLANT ? ` with DEEP_HUB_PLANT=${env.DEEP_HUB_PLANT}` : ''}): ${redact(output.join('').slice(-2000))}`);
  return hub;
}

function approveHostAsks(w: World, approve: (created: Line, plan: Line | undefined) => boolean): void {
  let open = true;
  let pos = 0;
  let all: Line[] = [];
  const seen = new Map<string, number>();
  const due = (): string[] => [...seen].filter(([, at]) => at !== 0 && Date.now() - at >= 2000).map(([ask]) => ask);
  const read = async (): Promise<boolean> => {
    all = await events(w);
    for (const e of all) if (e.kind === 'ask.created' && Number(e.log_pos) > pos && !seen.has(`ask:${String(e.id)}`)) seen.set(`ask:${String(e.id)}`, Date.now());
    pos = Math.max(pos, ...all.map((e) => Number(e.log_pos)));
    return !open || due().length > 0;
  };
  const answerDue = async (): Promise<void> => {
    for (const ask of due()) {
      seen.set(ask, 0);
      const created = askCreated(all, ask);
      const plan = planOf(all, ask);
      const text = `${JSON.stringify(created?.data ?? {})} ${JSON.stringify(plan?.data ?? {})}`;
      const option = allowOf(created);
      if (!created || !option || !text.includes(w.alias) || answerOf(all, ask) || [...w.skip].some((s) => text.includes(s)) || !approve(created, plan)) continue;
      const r = await deep(w, ['inbox', 'answer', ask, option]);
      w.answered.push({ ask, question: String(created?.data.question ?? '').slice(0, 200), option, code: r.code });
    }
  };
  void (async () => {
    while (open) {
      const ready = await waitFor(() => read().catch(() => false), 60_000, 'a host ask due for an answer', 1000).catch(() => false);
      if (ready && open) await answerDue().catch(() => undefined);
    }
  })();
  closers.push(async () => { open = false; });
}

export async function openWorld(vm: Vm, o: WorldOptions): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: the deep CLI (npm run build --workspaces) is missing at ${CLI}`);
  const { dir: tmp, id } = tempDir();
  const home = join(tmp, 'h');
  mkdirSync(join(home, '.ssh'), { recursive: true, mode: 0o700 });
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const host = await HostSide.open(vm, tmp);
  let user: TestUser | undefined;
  let folder: string;
  if (o.user === 'test') {
    user = await makeUser(host, id, tmp, o.policy === true);
    folder = `${user.home}/dh1945-${id}`;
  } else {
    const lima = (await host.must('printf %s "$HOME"')).trim();
    folder = `${lima}/dh1945-${id}`;
    closers.push(async () => { await host.sh(`rm -rf ${q(folder)}`).catch(() => undefined); });
    await host.must(`umask 022 && mkdir -p ${q(folder)}`);
  }
  const relay = await Relay.open(host.ssh.port);
  const alias = aliasOf(vm);
  const known = join(home, '.ssh', 'known_hosts_lima');
  copyFileSync(host.ssh.knownHosts, known);
  writeFileSync(join(home, '.ssh', 'config'), hostBlock(alias, host.ssh, relay.port, known, user?.name ?? host.ssh.user, user?.key ?? host.ssh.identityFile), { mode: 0o600 });
  let provider: Provider | undefined;
  if (o.channel) {
    provider = await Provider.start();
    const routes = [{ kinds: ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'], to: ['chat'] }];
    writeFileSync(join(home, '.deepbuild', 'channels.json'), `${JSON.stringify({ channels: { chat: { api: provider.api, token: `bot-${id}` } }, routes, quiet: null }, null, 2)}\n`, { mode: 0o600 });
  }
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: confirm, ...(o.plant ? { DEEP_HUB_PLANT: o.plant } : {}), ...(o.noToolWait ? { MCP_TOOL_TIMEOUT: '30000' } : {}) });
  const w: World = { id, tmp, home, vm, alias, hub, host, relay, user, folder, answered: [], skip: new Set(), outputs: [], provider, confirm };
  if (provider) {
    const packages = join(tmp, 'p');
    mkdirSync(packages, { mode: 0o700 });
    const r = await deep(w, ['install', channelPackage('chat', packages)], 600_000);
    if (r.code !== 0) throw Error(`BLOCKED: deep install of the chat channel exited ${r.code}: ${redact(shown(r))}`);
    await waitFor(() => provider!.got.length > 0, 300_000, 'the chat channel calling its provider', 500)
      .catch(() => { throw Error('BLOCKED: the chat channel, installed, never called its provider'); });
  }
  approveHostAsks(w, o.approve ?? (() => true));
  return w;
}
