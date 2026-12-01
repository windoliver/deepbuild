import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { chmodSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { expect } from 'vitest';
import { canonicalize, type JsonValue } from '../../../packages/contracts/src/index.ts';
import { cleanup as cleanup16, Conn, formsIn, fromHere, hookRequest, newSession, sendHook, type Ev, type HookRequest, type Line, type Session } from '../16/helpers.ts';
import { byId, card, driveBin, flat, listRows, rowNodes, shows, textsOf, type SNode } from '../1807/helpers.ts';
import { serviceProgram } from '../1359/helpers.ts';

export { byId, card, flat, listRows, rowNodes, shows, textsOf, type Ev, type HookRequest, type Line, type SNode, type Session };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SUITE = fileURLToPath(new URL('./', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const SECOND = 1000;
export const MINUTE = 60_000;
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
export const said = (v: unknown, n = 400): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

export const ID = {
  clearsByButton: '#1531.1169cd23',
  exitCode: '#1531.b6fbddad',
  stopsNothing: '#1531.53324b7a',
  caller: '#1531.8ea53cb0',
  bundle: '#1531.0beb3465',
  sameItems: '#1531.a7260852',
  notified: '#1531.34a45c63',
  loginItem: '#1531.ea04725d',
  disk: '#1531.df8a3827',
  signIn: '#1531.9a07e5e6',
  quiet: '#1531.d303c090',
  offline: '#1531.d143aa65',
  clear: '#1531.df3a7110',
} as const;

export const PLANT = {
  fixLeavesItemFailing: 'fix-leaves-item-failing',
  fixExitCodeTrusted: 'fix-exit-code-trusted',
  secondItemList: 'second-item-list',
  startsOnFullDisk: 'starts-on-full-disk',
  offlineSpendsAttempts: 'offline-spends-attempts',
  clearTakesRecordFile: 'clear-takes-record-file',
  notAskedReadsAllowed: 'not-asked-reads-allowed',
  hubDownRestartOnly: 'hub-down-restart-only',
  signInLineNoButton: 'sign-in-line-no-button',
  countCarriesInstruction: 'count-carries-instruction',
} as const;
const HUB_PLANTS: readonly string[] = [PLANT.fixLeavesItemFailing, PLANT.fixExitCodeTrusted, PLANT.secondItemList, PLANT.startsOnFullDisk, PLANT.offlineSpendsAttempts, PLANT.clearTakesRecordFile];

export const SURFACE = {
  task: { kind: 'unblock', proves: (item: string): string => `doctor ${item}` },
  fix: { method: 'doctor.fix', control: 'card-fix', event: 'doctor.fixed', cleared: 'cleared' },
  bundle: { field: 'bundle', folder: 'debug' },
  hubItems: { method: 'hub.health', field: 'doctor' },
  hubDown: { control: 'hub-down-fix' },
  signIn: { control: 'card-sign-in', method: 'signin.open', proves: 'claude-code sign-in probe' },
  replica: { opened: 'opened' },
  seams: { disk: 'DEEP_HUB_TEST_DISK', loginService: 'DEEP_APP_TEST_LOGIN_SERVICE' },
  rebuildable: 'cache',
  attempt: 'session.continued',
  urls: { loginItems: /^x-apple\.systempreferences:.*LoginItems/i, notifications: /^x-apple\.systempreferences:.*Notifications/i },
  words: {
    notNotified: 'not notified',
    didntWork: /didn['’]t work|did not work/i,
    offline: /offline/i,
    hubDown: /isn['’]t answering|not answering/i,
    loginItem: /login item/i,
    disk: /\bdisk\b/i,
    signIn: /\bsign(?:ed)?[\s-]?in\b/i,
  },
} as const;

const CLOSING = ['ask.moot', 'ask.answered', 'ask.cancelled', 'ask.superseded', 'ask.defaulted', 'ask.taken_over', 'ask.escalated', 'ask.machine'];
const OURS = /deep-hook|packages\/cli\/dist\/main\.js|versions\/current/;
const COVERED = ((JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions).at(-1)!;
const BILLING = /^(ANTHROPIC_|CLAUDE_CODE_|AWS_BEARER|OPENAI_|CODEX_API)/;
const LAUNCHER = join(REPO, 'tests/acceptance/1359/fixtures/launcher.mjs');
const STUB = join(REPO, 'tests/acceptance/1359/fixtures/stub-bin.sh');
const AGENT = join(REPO, 'tests/acceptance/24/fixtures/agent.mjs');
const CALL = join(SUITE, 'fixtures/call.mjs');
export const ONE_ASK_RECORD = join(REPO, 'tests/acceptance/1807/fixtures/record.events.jsonl');
export const ONE_ASK = 'ask:01KB1807AK0000000000000001';
const FLICKS_PER_MS = 705_600;

const owned = new Set<number>();
const made: string[] = [];
export const own = (pid: number | undefined | null): void => { if (pid) owned.add(pid); };
function alive(pid: number): boolean {
  try { process.kill(pid, 0); } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
  try { return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' })); } catch { return false; }
}
async function stopPids(pids: readonly number[]): Promise<void> {
  for (const pid of pids) try { process.kill(pid, 'SIGTERM'); } catch {}
  await waitFor(() => !pids.some(alive), 5000, 50);
  for (const pid of pids) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {}
}
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1531-'));
  made.push(dir);
  return dir;
}
export async function cleanup(): Promise<void> {
  for (const dir of made) for (const pid of launchedIn(dir)) own(pid);
  await stopPids([...owned]);
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  await cleanup16();
}

export interface Ran { code: number | null; stdout: string; stderr: string; timedOut: boolean }
export function run(command: string, args: readonly string[], o: { env: NodeJS.ProcessEnv; cwd: string; timeoutMs?: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a command that never ends is killed by its process group, so its caller gets an answer
    const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid!, 'SIGKILL'); } catch { child.kill('SIGKILL'); } }, o.timeoutMs ?? 2 * MINUTE);
    child.on('error', (error) => { stderr += `\n[spawn failed: ${error.message}]`; });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr, timedOut }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end('');
  });
}
export const shown = (r: Ran): string => `exit ${r.code}${r.timedOut ? ', killed at the timeout' : ''}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

export async function waitFor<T>(probe: () => Promise<T | undefined | false> | T | undefined | false, ms: number, everyMs = 500): Promise<T | undefined> {
  const by = Date.now() + ms;
  for (;;) {
    const got = await probe();
    if (got !== undefined && got !== false) return got;
    if (Date.now() > by) return undefined;
    // deadline: the pause between two reads of a poll, which its own bound ends
    await new Promise((resolve) => setTimeout(resolve, everyMs));
  }
}
export async function settled(read: () => Promise<unknown> | unknown, ms: number, everyMs = 1000): Promise<void> {
  let last = JSON.stringify(await read());
  await waitFor(async () => { const now = JSON.stringify(await read()); const same = now === last; last = now; return same; }, ms, everyMs);
}

const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
let hookBuild: Promise<void> | undefined;
function hookBuilt(): Promise<void> {
  hookBuild ??= (async () => {
    if (process.platform !== 'darwin') blocked(`the app's replica and the login service stand-in run on macOS only; this is ${process.platform}`);
    const r = await run(NODE, ['scripts/throttle.mjs', 'build', '--wait', '240', '--', '/bin/sh', '-c', 'cargo build --locked -q -p deep-hook --bin deep-hook'], { env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, cwd: REPO, timeoutMs: 120 * MINUTE });
    if (r.code !== 0 || !existsSync(join(TARGET, 'debug', 'deep-hook'))) blocked(`the build of deep-hook failed: ${shown(r)}`);
  })();
  return hookBuild;
}
export const replicaBuilt = (planted: boolean): Promise<string> => driveBin(planted);
function needCli(): void {
  if (!existsSync(CLI)) blocked(`no built CLI at ${CLI}: run npm ci --ignore-scripts and npm run build --workspaces`);
}

export interface Device { id: string; key: KeyObject; hub: string }
export interface World {
  tmp: string; home: string; root: string; bin: string; work: string; state: string; socket: string;
  env: NodeJS.ProcessEnv; disk: string; loginService: string; plant?: string; device?: Device; brew?: string;
}
const launchedIn = (tmp: string): number[] => (existsSync(join(tmp, 'launched')) ? readFileSync(join(tmp, 'launched'), 'utf8').split('\n').map(Number).filter((pid) => pid > 0) : []);
export const launched = (w: World): number[] => launchedIn(w.tmp);
const script = (file: string, text: string): void => { writeFileSync(file, text); chmodSync(file, 0o755); };
const q = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;

export function bareEnv(home: string, tmp: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|GIT_|MCP_|HTTPS?_PROXY|https?_proxy)/.test(key) || key === 'NODE_OPTIONS' || BILLING.test(key)) continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C', TMPDIR: join(tmp, 'tmp') });
  mkdirSync(join(tmp, 'tmp'), { recursive: true });
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function brewNode(tmp: string): { node: string; prefix: string } {
  const prefix = join(tmp, 'brew');
  const version = process.versions.node;
  const node = join(prefix, 'Cellar', 'node', version, 'bin', 'node');
  mkdirSync(dirname(node), { recursive: true });
  copyFileSync(NODE, node, constants.COPYFILE_FICLONE);
  chmodSync(node, 0o755);
  const other = join(prefix, 'Cellar', 'node', '99.0.0', 'bin', 'node');
  mkdirSync(dirname(other), { recursive: true });
  script(other, '#!/bin/sh\necho v99.0.0\n');
  mkdirSync(join(prefix, 'opt'));
  symlinkSync('../Cellar/node/99.0.0', join(prefix, 'opt', 'node'));
  return { node, prefix };
}

export async function openWorld(o: { plant?: string; brew?: boolean } = {}): Promise<World> {
  needCli();
  await hookBuilt();
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  const work = join(tmp, 'w');
  const state = join(tmp, 'agent');
  for (const dir of [home, bin, work, state]) mkdirSync(dir, { recursive: true });
  for (const name of ['launchctl', 'systemctl']) { copyFileSync(STUB, join(bin, name)); chmodSync(join(bin, name), 0o755); }
  script(join(bin, 'launcher'), `#!/bin/sh\nprintf 'launcher %s\\n' "$*" >> ${q(join(bin, 'calls.log'))}\nexec ${q(NODE)} ${q(LAUNCHER)} "$@"\n`);
  script(join(bin, 'sh-login'), [
    '#!/bin/sh',
    `PATH=${q(`${bin}:${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`)}; export PATH`,
    'for a; do shift; case "$a" in -l|-i|--login|-il|-li) ;; -lc|-cl|-ilc|-lic|-ic|-ci) set -- "$@" -c ;; *) set -- "$@" "$a" ;; esac; done',
    'exec /bin/sh "$@"',
    '',
  ].join('\n'));
  script(join(bin, 'claude'), readFileSync(join(SUITE, 'fixtures/claude.sh'), 'utf8').replaceAll('__STATE__', state).replaceAll('__VERSION__', COVERED));
  writeFileSync(join(state, 'signed-in'), `${Date.now()}\n`);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  writeFileSync(join(tmp, 'keychain.json'), '{}\n', { mode: 0o600 });
  const disk = join(tmp, 'disk.json');
  writeFileSync(disk, `${JSON.stringify({ size: 2 ** 50 })}\n`);
  const loginService = join(tmp, 'login-service.json');
  writeFileSync(loginService, `${JSON.stringify({ loaded: true, allowed: true })}\n`);
  const plant = o.plant && HUB_PLANTS.includes(o.plant) ? o.plant : undefined;
  const env = bareEnv(home, tmp, {
    SHELL: join(bin, 'sh-login'),
    PATH: `${bin}:${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'),
    DEEP_HUB_TEST_KEYCHAIN: join(tmp, 'keychain.json'),
    DEEP_HUB_LAUNCHER: join(bin, 'launcher'),
    DEEP_TEST_LAUNCHER_LOG: join(tmp, 'launched'),
    DEEP_HUB_TEST_CLOCK_STEPS: '1',
    [SURFACE.seams.disk]: disk,
    [SURFACE.seams.loginService]: loginService,
    DEEP_HUB_PLANT: plant,
  });
  const brew = o.brew ? brewNode(tmp) : undefined;
  const w: World = { tmp, home, root: join(home, '.deepbuild'), bin, work, state, socket: join(home, '.deepbuild', 'hub.sock'), env, disk, loginService, ...(plant ? { plant } : {}), ...(brew ? { brew: brew.prefix } : {}) };
  const r = await run(brew?.node ?? NODE, [CLI, 'setup'], { env, cwd: work, timeoutMs: 8 * MINUTE });
  for (const pid of launched(w)) own(pid);
  if (r.code !== 0) blocked(`deep setup didn't set the world up${plant ? ` with DEEP_HUB_PLANT=${plant} (a hub whose plant.ts doesn't list it refuses to start)` : ''}: ${shown(r)}`);
  if (!(await waitFor(() => answers(w.socket), MINUTE))) blocked(`no hub answers at ${w.socket} after deep setup: ${shown(r)}`);
  return w;
}

export function answers(socket: string): Promise<boolean> {
  return new Promise((done) => {
    const sock = net.connect(socket);
    // deadline: a socket that never greets reads as no hub answering, so the caller's poll goes on
    const timer = setTimeout(() => { sock.destroy(); done(false); }, 2000);
    sock.once('data', () => { clearTimeout(timer); sock.destroy(); done(true); });
    sock.once('error', () => { clearTimeout(timer); done(false); });
  });
}
export async function stopHub(w: World): Promise<void> {
  const pids = launched(w).filter(alive);
  await stopPids(pids);
  await waitFor(async () => !(await answers(w.socket)), 20 * SECOND);
}

const tokenOf = (w: World): string => readFileSync(join(w.root, 'control.token'), 'utf8').trim();
const startOf = (pid: number): string => execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
export async function hubCall(w: World, method: string, params: Line = {}, role: 'cli' | 'app' = 'cli', timeoutMs = 2 * MINUTE): Promise<Line> {
  const conn = await Conn.open(w.socket, 10_000);
  try {
    conn.send({ v: 1, hello: role, token: tokenOf(w), peer: { pid: process.pid, start: startOf(process.pid) } });
    const hello = await conn.next(10_000);
    if (!hello || hello.role !== role) blocked(`the hub refused the ${role} hello: ${said(hello)}`);
    return await conn.call(method, params, timeoutMs);
  } finally { conn.close(); }
}
export async function hubNow(w: World): Promise<number> {
  const reply = await hubCall(w, 'test.clock', { advance_ms: 0 });
  return typeof reply.result?.now === 'number' ? reply.result.now : Date.now();
}
export async function stepClock(w: World, ms: number): Promise<number> {
  const reply = await hubCall(w, 'test.clock', { advance_ms: ms });
  if (reply.error || typeof reply.result?.now !== 'number') blocked(`the hub's test clock didn't step (DEEP_HUB_TEST_CLOCK_STEPS=1): ${said(reply.error ?? reply.result)}`);
  return reply.result!.now as number;
}
export async function events(w: World): Promise<Ev[]> {
  const out: Ev[] = [];
  for (let after = 0; ;) {
    const reply = await hubCall(w, 'events.read', { after, limit: 1000 });
    if (reply.error) blocked(`events.read was refused: ${said(reply.error)}`);
    const page = (reply.result?.events ?? []) as Ev[];
    if (!page.length) return out;
    out.push(...page);
    after = page.at(-1)!.log_pos;
  }
}
export const lastPos = (all: readonly Ev[]): number => all.at(-1)?.log_pos ?? 0;
export const closingOf = (all: readonly Ev[], handle: string): Ev | undefined => all.find((e) => CLOSING.includes(e.kind) && e.subject === handle);
export const handleOf = (e: Ev): string => `ask:${e.id}`;
export const asks = (all: readonly Ev[]): Ev[] => all.filter((e) => e.kind === 'ask.created');
export const openAsks = (all: readonly Ev[]): Ev[] => asks(all).filter((a) => !closingOf(all, handleOf(a)));
export const itemOf = (a: Ev): string | undefined => {
  const proves = a.data?.proves;
  return a.data?.kind === SURFACE.task.kind && typeof proves === 'string' && proves.startsWith('doctor ') ? proves.slice('doctor '.length) : undefined;
};
export const tasksFor = (all: readonly Ev[], item: string): Ev[] => asks(all).filter((a) => itemOf(a) === item);
export const askText = (a: Ev): string => [a.data?.question, a.data?.why, ...(Array.isArray(a.data?.steps) ? a.data.steps : [])].filter((t) => typeof t === 'string').join(' · ');

export async function openTaskFor(w: World, item: string, ms = 3 * MINUTE): Promise<Ev | undefined> {
  return waitFor(async () => tasksFor(openAsks(await events(w)), item)[0], ms, 1000);
}

export interface Item { item: string; agent: string; code: string; level: string; evidence?: string; fix?: string }
export async function hubItems(w: World): Promise<Item[] | undefined> {
  const reply = await hubCall(w, SURFACE.hubItems.method, {});
  const list = (reply.result as Line | undefined)?.[SURFACE.hubItems.field];
  return Array.isArray(list) ? (list as Item[]) : undefined;
}
export async function doctor(w: World): Promise<Item[]> {
  const r = await run(NODE, [CLI, 'doctor', '--json'], { env: w.env, cwd: w.work, timeoutMs: 5 * MINUTE });
  const items = r.stdout.split('\n').filter((l) => l.trim().startsWith('{')).map((l) => JSON.parse(l) as Item);
  if (!items.length) blocked(`deep doctor --json printed no item: ${shown(r)}`);
  return items;
}
export const failing = (items: readonly Item[]): string[] => items.filter((i) => i.level === 'fail').map((i) => `${i.agent} ${i.item} ${i.code}`);
export const itemNamed = (items: readonly Item[], item: string): Item | undefined => items.find((i) => i.item === item && i.level !== 'ok') ?? items.find((i) => i.item === item);

const SETTINGS = (w: World): string => join(w.home, '.claude', 'settings.json');
function editSettings(w: World, change: (s: Line) => void): void {
  const file = SETTINGS(w);
  const settings = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Line) : {};
  change(settings);
  writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
}
export function takeOutOurHooks(w: World): void {
  editSettings(w, (s) => {
    const hooks = (s.hooks ?? {}) as Record<string, Line[]>;
    for (const [event, groups] of Object.entries(hooks)) {
      const kept = groups.map((g) => ({ ...g, hooks: ((g.hooks ?? []) as Line[]).filter((h) => !OURS.test(String(h.command))) })).filter((g) => g.hooks.length);
      if (kept.length) hooks[event] = kept;
      else delete hooks[event];
    }
    s.hooks = hooks;
  });
}
export function ownStatusLine(w: World): void {
  editSettings(w, (s) => { s.statusLine = { type: 'command', command: '/bin/echo mine' }; });
}
export function disableAllHooks(w: World): void {
  editSettings(w, (s) => { s.disableAllHooks = true; });
}
export function apiBaseUrl(w: World, url: string): void {
  editSettings(w, (s) => { s.env = { ...(s.env as Line | undefined), ANTHROPIC_BASE_URL: url }; });
}

export function upgradeNode(w: World): string {
  if (!w.brew) blocked('the world has no Homebrew Node to upgrade');
  const version = process.versions.node;
  const [major, minor, patch] = version.split('.').map(Number);
  const next = `${major}.${minor}.${(patch ?? 0) + 1}`;
  const cellar = join(w.brew!, 'Cellar', 'node');
  renameSync(join(cellar, version), join(cellar, next));
  rmSync(join(w.brew!, 'opt', 'node'));
  symlinkSync(`../Cellar/node/${next}`, join(w.brew!, 'opt', 'node'));
  return join(cellar, version, 'bin', 'node');
}
export function nodePathFailures(w: World): string[] {
  const failures: string[] = [];
  const service = serviceProgram({ home: w.home } as Parameters<typeof serviceProgram>[0]);
  const program = service.argv[0];
  if (!program || !existsSync(program)) failures.push(`the login service ${service.file} starts ${program ?? 'nothing'}, which isn't there`);
  const file = join(w.home, '.claude.json');
  const servers = existsSync(file) ? ((JSON.parse(readFileSync(file, 'utf8')) as Line).mcpServers ?? {}) as Record<string, Line> : {};
  const ours = Object.values(servers).find((s) => Array.isArray(s.args) && s.args.includes('mcp'));
  if (!ours || typeof ours.command !== 'string' || !existsSync(ours.command)) failures.push(`~/.claude.json's DeepBuild MCP entry runs ${said(ours?.command)}, which isn't there`);
  return failures;
}

export function setDiskRoom(w: World, freeBytes: number): void {
  writeFileSync(w.disk, `${JSON.stringify({ size: bytesUnder(w.home) + freeBytes })}\n`);
}
export function bytesUnder(dir: string): number {
  let bytes = 0;
  const walk = (at: string): void => {
    let names: string[];
    try { names = readdirSync(at); } catch { return; }
    for (const n of names) {
      const s = lstatSync(join(at, n), { throwIfNoEntry: false });
      if (!s) continue;
      if (s.isDirectory()) walk(join(at, n));
      else bytes += s.size;
    }
  };
  walk(dir);
  return bytes;
}
export function filesUnder(dir: string): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (at: string): void => {
    let names: string[];
    try { names = readdirSync(at); } catch { return; }
    for (const n of names) {
      const path = join(at, n);
      const s = lstatSync(path, { throwIfNoEntry: false });
      if (!s) continue;
      if (s.isDirectory()) walk(path);
      else if (s.isFile()) out.set(relative(dir, path), s.size);
    }
  };
  walk(dir);
  return out;
}
export function rebuildable(w: World, files: number, bytesEach: number): number {
  const dir = join(w.root, SURFACE.rebuildable);
  mkdirSync(dir, { recursive: true });
  for (let i = 0; i < files; i++) {
    writeFileSync(join(dir, `part-${i}.bin`), '');
    truncateSync(join(dir, `part-${i}.bin`), bytesEach);
  }
  return bytesUnder(dir);
}
export const isRecordFile = (path: string): boolean => /^(ledger\.db(-wal|-shm)?|evidence\/|spool\/|control\.token|hub\.key|devices\.json|config\.json|rules\.json)/.test(path);

async function deviceOf(w: World): Promise<Device> {
  if (w.device) return w.device;
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const conn = await Conn.open(w.socket, 10_000);
  try {
    const hub = String(conn.hello?.hub ?? '');
    if (!hub) blocked(`the hub's hello names no hub ID: ${said(conn.hello)}`);
    conn.send({ v: 1, hello: 'cli', token: tokenOf(w), peer: { pid: process.pid, start: startOf(process.pid) } });
    await conn.next(10_000);
    const paired = await conn.call('device.pair', { name: 'DeepBuild app', public_key: String(publicKey.export({ format: 'jwk' }).x) }, MINUTE);
    if (paired.error || typeof paired.result?.device !== 'string') blocked(`device.pair was refused: ${said(paired)}`);
    w.device = { id: String(paired.result.device), key: privateKey, hub };
  } finally { conn.close(); }
  return w.device;
}
export async function asApp(w: World, method: string, given: Line): Promise<Line> {
  const params: Line = { ...given };
  delete params.signature;
  const device = await deviceOf(w);
  const signed = { device: device.id, method, hub: device.hub, at: await hubNow(w), once: randomBytes(18).toString('base64url'), params: createHash('sha256').update(canonicalize(params as JsonValue)).digest('hex') };
  const sig = sign(null, canonicalize(signed as JsonValue), device.key).toString('base64url');
  return hubCall(w, method, { ...params, signature: { signed, sig } }, 'app');
}

export async function copyRecord(w: World): Promise<{ file: string; last: number }> {
  const all = await events(w);
  const file = join(w.tmp, `record-${lastPos(all)}-${randomBytes(3).toString('hex')}.events.jsonl`);
  writeFileSync(file, `${all.map((e) => JSON.stringify({ session_id: e.session ?? '', event: e })).join('\n')}\n`);
  return { file, last: lastPos(all) };
}

export interface Seen { tree: SNode; nodes: SNode[]; address: string | null; hub: Line[]; rows: Line[]; menus: { title: string; items: { title: string; enabled: boolean }[] }[]; menuBar: string; opened: string[] }
export interface Trace { calls: Line[]; notifications: Line[]; hub: Line[] }
export interface Launch { fixture: string; env: NodeJS.ProcessEnv; plant?: string; notifications?: 'not_asked' | 'allowed' | 'denied' | 'alerts_none'; hub?: 'answering' | 'stopped' }
export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Line) => void)[] = [];
  private exited = false;
  private err = '';
  private t = 0;
  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: Line;
        try { parsed = JSON.parse(line) as Line; } catch { parsed = { unparsed: line }; }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }
  static async launch(o: Launch): Promise<Replica> {
    const planted = o.plant !== undefined && !HUB_PLANTS.includes(o.plant);
    const bin = await replicaBuilt(planted);
    const out = join(String(o.env.TMPDIR ?? tempDir()), `replica-${randomBytes(3).toString('hex')}`);
    mkdirSync(out, { recursive: true });
    const confirm = join(out, 'confirm');
    writeFileSync(confirm, 'confirmed\n');
    const env: NodeJS.ProcessEnv = { ...o.env, DEEP_APP_TEST_CONFIRM: confirm };
    delete env.DEEP_HUB_PLANT;
    if (planted) env.DEEP_HUB_PLANT = o.plant;
    const child = spawn(bin, ['--out', out], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    const r = new Replica(child);
    const ready = await r.next(10 * MINUTE);
    if (ready.ready !== true) blocked(`deep-drive didn't say {"ready": true}: ${said(ready)} ${r.err.slice(-600)}`);
    await r.must('the launch', { call: 'launch', launch: { from: 'fixture', fixture: o.fixture, ...(o.notifications ? { notifications: o.notifications } : {}), ...(o.hub ? { hub: o.hub } : {}) } });
    await r.advance(2 * SECOND);
    return r;
  }
  private next(ms: number): Promise<Line> {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      // deadline: a replica that never replies gives its caller a timed-out line to stop on
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  }
  async ask(args: Line): Promise<Line> {
    const reply = this.next(20 * MINUTE);
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) blocked(`deep-drive gave no JSON reply to ${said(args, 200)}: ${said(got)} ${this.err.slice(-600)}`);
    return got;
  }
  async must(what: string, args: Line): Promise<Line> {
    const got = await this.ask(args);
    if (got.ok !== true) blocked(`deep-drive refused ${what}: ${said(got.error ?? got)}`);
    return got;
  }
  async advance(ms: number): Promise<void> {
    this.t += Math.round(ms * FLICKS_PER_MS);
    await this.must(`moving the replica's clock by ${ms} ms`, { call: 'wait_for', wait_for: { t: this.t, step_ms: 100 }, timeout: ms + MINUTE });
  }
  async see(): Promise<Seen> {
    const seen = await this.must('see', { call: 'see' });
    const snapshot = seen.snapshot as { tree: SNode; menu_bar?: { title?: string } };
    return {
      tree: snapshot.tree, nodes: flat(snapshot.tree), address: (seen.address ?? null) as string | null,
      hub: Array.isArray(seen.hub) ? (seen.hub as Line[]) : [], rows: Array.isArray(seen.rows) ? (seen.rows as Line[]) : [], menus: Array.isArray(seen.menus) ? (seen.menus as Seen['menus']) : [],
      menuBar: String(snapshot.menu_bar?.title ?? ''), opened: Array.isArray(seen[SURFACE.replica.opened]) ? (seen[SURFACE.replica.opened] as unknown[]).map(String) : [],
    };
  }
  async open(address: string): Promise<void> { await this.must(`the open of ${address}`, { call: 'open', open: { address } }); await this.advance(SECOND); }
  async press(id: string): Promise<Line> {
    const got = await this.ask({ call: 'act', locator: { id }, act: { kind: 'click', source: 'hid' } });
    await this.advance(SECOND);
    return got;
  }
  async hub(state: 'answering' | 'stopped'): Promise<void> { await this.must(`the hub ${state}`, { call: 'hub', hub: { state } }); }
  async feed(e: Ev): Promise<void> {
    const event: Line = { v: (e as Line).v ?? 1, id: e.id, kind: e.kind, writer: e.writer, actor: e.actor, scope: e.scope, data: e.data, ...(e.subject ? { subject: e.subject } : {}) };
    await this.must(`feeding ${e.kind}`, { call: 'feed', feed: { session: e.session ?? '', event } });
  }
  async close(): Promise<Trace> {
    const closed = await this.must('close', { call: 'close' });
    const path = String((closed.trace as Line | undefined)?.path ?? '');
    const trace = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Line) : {};
    await this.stop();
    return { calls: Array.isArray(trace.calls) ? trace.calls : [], notifications: Array.isArray(trace.notifications) ? trace.notifications : [], hub: Array.isArray(trace.hub) ? trace.hub : [] };
  }
  async stop(): Promise<void> {
    try { this.child.stdin!.end(); } catch { this.exited = true; }
    await waitFor(() => this.exited, 5000, 20);
    if (!this.exited) try { process.kill(this.child.pid!, 'SIGKILL'); } catch { this.exited = true; }
  }
}
export const pressedInApp = (trace: Trace, id: string): boolean => trace.calls.some((c) => {
  const call = (c.call ?? {}) as Line;
  return call.call === 'act' && (call.locator as Line | undefined)?.id === id && (call.act as Line | undefined)?.source === 'hid' && c.ok === true;
});
export const ulidOf = (handle: string): string => handle.replace(/^ask:/, '');
export const pageOf = (handle: string): string => `ask/${ulidOf(handle)}`;
export const quoteAll = (nodes: SNode[]): string => textsOf(nodes).slice(0, 20).map((t) => `"${t.slice(0, 140)}"`).join(', ') || 'nothing';

export async function feedSince(w: World, r: Replica, after: number): Promise<number> {
  const all = (await events(w)).filter((e) => e.log_pos > after);
  for (const e of all) await r.feed(e);
  await r.advance(2 * SECOND);
  return Math.max(after, ...all.map((e) => e.log_pos));
}
const rowSetOf = (all: readonly Ev[], handle: string): Ev | undefined => all.filter((e) => e.kind === 'row.set' && [e.subject, e.data?.id, e.data?.row?.id].includes(handle)).at(-1);
export async function rowSetLands(w: World, handle: string, listed: boolean): Promise<void> {
  await waitFor(async () => { const set = rowSetOf(await events(w), handle); return set !== undefined && (set.data?.listed !== false) === listed; }, MINUTE, 250);
}
export async function feedPastHold(w: World, r: Replica, after: number, handles: readonly string[], listed: boolean): Promise<number> {
  for (const handle of handles) await rowSetLands(w, handle, listed);
  const last = await feedSince(w, r, after);
  await r.advance(3 * SECOND);
  return last;
}

export interface Pressed { r: Replica; last: number; row: SNode[]; shown: SNode[]; sent?: Line; reply?: Line; failures: string[] }
export async function pressFixInApp(w: World, task: Ev, o: { plant?: string } = {}): Promise<Pressed> {
  const handle = handleOf(task);
  const copy = await copyRecord(w);
  const r = await Replica.launch({ fixture: copy.file, env: w.env, ...(o.plant ? { plant: o.plant } : {}) });
  const failures: string[] = [];
  const before = await r.see();
  if (!listRows(before).includes(handle)) failures.push(`Needs you has no row ${handle} for ${itemOf(task) ?? 'the task'}: its rows are ${said(listRows(before))}`);
  const row = rowNodes(before, handle);
  await r.open(pageOf(handle));
  const page = await r.see();
  const shown = card(page).length ? card(page) : page.nodes;
  if (!byId(page, SURFACE.fix.control)) {
    failures.push(`${itemOf(task) ?? handle}: the card of ${handle} has no ${SURFACE.fix.control} button: it reads ${quoteAll(shown)}`);
    return { r, last: copy.last, row, shown, failures };
  }
  const sentBefore = page.hub.length;
  await r.press(SURFACE.fix.control);
  const sent = (await r.see()).hub.slice(sentBefore).find((c) => c.method === SURFACE.fix.method && (c.params as Line | undefined)?.ask === handle);
  if (!sent) {
    failures.push(`${itemOf(task) ?? handle}: the press on ${SURFACE.fix.control} sent no ${SURFACE.fix.method} for ${handle}: the app sent ${said((await r.see()).hub.slice(sentBefore).map((c) => c.method))}`);
    return { r, last: copy.last, row, shown, failures };
  }
  const reply = await asApp(w, SURFACE.fix.method, sent.params as Line);
  return { r, last: copy.last, row, shown, sent, reply, failures };
}
export const fixesOf = (all: readonly Ev[], handle: string): Ev[] => all.filter((e) => e.kind === SURFACE.fix.event && (e.data?.ask === handle || e.subject === handle));

export class AgentProcess {
  private n = 0;
  private readonly pending = new Map<number, (line: Line) => void>();
  private constructor(readonly child: ChildProcess) {
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let line: Line;
        try { line = JSON.parse(buffer.slice(0, i)) as Line; } catch { line = {}; }
        buffer = buffer.slice(i + 1);
        if (typeof line.n === 'number') this.pending.get(line.n)?.(line);
      }
    });
  }
  static start(w: World): AgentProcess {
    const child = spawn(NODE, [AGENT], { cwd: w.work, env: w.env, stdio: ['pipe', 'pipe', 'inherit'] });
    own(child.pid);
    return new AgentProcess(child);
  }
  send(command: Line, ms = MINUTE): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      // deadline: an agent stand-in that never answers fails the command instead of hanging the test
      const timer = setTimeout(() => { this.pending.delete(n); reject(Error(`the agent stand-in gave no answer to ${String(command.op)}`)); }, ms);
      this.pending.set(n, (line) => { clearTimeout(timer); this.pending.delete(n); if (line.failed) reject(Error(String(line.failed))); else resolve(line); });
      this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
  async hook(w: World, request: HookRequest): Promise<Line> { return this.send({ op: 'hook', socket: w.socket, request }); }
  async call(w: World, role: 'app' | 'mcp', method: string, params: Line): Promise<Line | undefined> {
    const r = await this.send({ op: 'run', argv: [NODE, CALL, w.socket, role, join(w.root, 'control.token'), method, JSON.stringify(params)], cwd: w.work });
    try { return JSON.parse(String(r.stdout)) as Line; } catch { return { unparsed: r.stdout, stderr: r.stderr }; }
  }
  async stop(): Promise<void> { try { await this.send({ op: 'exit' }, 3000); } catch {} }
}
export async function sessionOf(w: World, agent?: AgentProcess): Promise<Session> {
  const s = newSession(w.home, 'claude-code', w.work);
  for (const event of ['SessionStart', 'UserPromptSubmit']) {
    const request = hookRequest(s, event);
    const sent = agent ? await agent.hook(w, request) : await sendHook(w.socket, fromHere(request), 30_000);
    const lines = (Array.isArray(sent.lines) ? sent.lines : []) as unknown[];
    if (!lines.some((l) => typeof l === 'string' ? l.includes('"ack"') : typeof l === 'object' && l !== null && 'ack' in l)) blocked(`the hub didn't acknowledge ${event} for ${s.id}: ${said(sent)}`);
  }
  return s;
}
export async function hook(w: World, s: Session, event: string, extra: Line = {}): Promise<{ request: HookRequest; acked: boolean; reply: Line }> {
  const request = fromHere(hookRequest(s, event, extra));
  const sent = await sendHook(w.socket, request, 30_000);
  return { request, acked: sent.ack !== undefined, reply: sent as unknown as Line };
}
export const sessionHandle = (s: Session): string => s.id.replace(/[^0-9A-Za-z]/g, '');

export function canaries(): { apiKey: string; bearer: string } {
  const alnum = (n: number): string => [...randomBytes(n)].map((b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[b % 62]).join('');
  return { apiKey: `sk-ant-api03-${alnum(48)}`, bearer: alnum(40) };
}
export function plantSecrets(w: World, c: { apiKey: string; bearer: string }): void {
  editSettings(w, (s) => { s.env = { ...(s.env as Line | undefined), ANTHROPIC_API_KEY: c.apiKey }; });
  mkdirSync(join(w.root, 'logs'), { recursive: true });
  writeFileSync(join(w.root, 'logs', 'canary.log'), `request to the model failed: Authorization: Bearer ${c.bearer}\nretrying with key ${c.apiKey}\n`);
}
const CREDENTIAL = [/sk-ant-[a-z]{2,5}\d{2}-[A-Za-z0-9_-]{16,}/, /\bBearer\s+[A-Za-z0-9._~+/-]{16,}/];
export function secretsIn(file: string, values: Record<string, string>): string[] {
  const bytes = readFileSync(file);
  const text = (file.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8');
  return [...formsIn(text, values), ...CREDENTIAL.filter((re) => re.test(text)).map((re) => `something shaped like a credential (${re.source})`)];
}
export const bundleName = (path: string): string => basename(path);

export function sizesIn(text: string): number[] {
  const units: Record<string, number[]> = { b: [1], kb: [1e3, 1024], mb: [1e6, 1024 ** 2], gb: [1e9, 1024 ** 3], tb: [1e12, 1024 ** 4], kib: [1024], mib: [1024 ** 2], gib: [1024 ** 3], tib: [1024 ** 4] };
  return [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(TiB|GiB|MiB|KiB|TB|GB|MB|KB|B)\b/gi)].flatMap((m) => (units[m[2]!.toLowerCase()] ?? []).map((u) => Number(m[1]!.replace(',', '.')) * u));
}

export function agentLog(w: World): string[] {
  const file = join(w.state, 'calls.log');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
}
export const signIn = (w: World): void => writeFileSync(join(w.state, 'signed-in'), `${Date.now()}\n`);
export const signOut = (w: World): void => rmSync(join(w.state, 'signed-in'), { force: true });
export function loginService(w: World, state: { loaded: boolean; allowed: boolean }): void {
  writeFileSync(w.loginService, `${JSON.stringify(state)}\n`);
}

export async function listener(): Promise<{ port: number; accepted(): number; open(): Promise<void>; close(): Promise<void> }> {
  let server: net.Server | undefined;
  let accepted = 0;
  const sockets = new Set<net.Socket>();
  const listen = (port: number): Promise<number> => new Promise((resolve, reject) => {
    server = net.createServer((sock) => { accepted++; sockets.add(sock); sock.on('close', () => sockets.delete(sock)); sock.on('error', () => undefined); });
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve((server!.address() as net.AddressInfo).port));
  });
  const port = await listen(0);
  return {
    port,
    accepted: () => accepted,
    open: async () => { if (!server?.listening) await listen(port); },
    close: () => new Promise((resolve) => { for (const s of sockets) s.destroy(); if (server?.listening) server.close(() => resolve()); else resolve(); }),
  };
}

export function newAskLike(handle: string, id: string): { session: string; event: Line } {
  const line = readFileSync(ONE_ASK_RECORD, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Line).find((l) => (l.event as Line).id === ulidOf(handle));
  if (!line) blocked(`${ONE_ASK_RECORD} holds no ${handle}`);
  const event: Line = { ...(line!.event as Line), id, data: { ...((line!.event as Line).data as Line), key: createHash('sha256').update(id).digest('hex'), question: 'Which folder keeps the drafts?' } };
  delete event.log_pos;
  delete event.ts;
  return { session: String(line!.session_id), event };
}
export async function feedRaw(r: Replica, session: string, event: Line): Promise<void> {
  await r.must(`feeding ${String(event.kind)}`, { call: 'feed', feed: { session, event } });
}
export function bareWorld(): { home: string; env: NodeJS.ProcessEnv } {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  mkdirSync(home, { recursive: true });
  return { home, env: bareEnv(home, tmp) };
}
