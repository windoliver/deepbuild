import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SUITE = fileURLToPath(new URL('./', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
export const MIN = 60_000;
export type Line = Record<string, any>;
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
export const said = (v: unknown, n = 300): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export const ID = {
  whole: '#1811.9e157883',
  cut: '#1811.b4461088',
  yes: '#1811.ad391259',
  shown: '#1811.f0057674',
} as const;

export const PLANT = {
  panelStopsAt8: 'panel-stops-at-8',
  lineEllipsisAlone: 'line-ellipsis-alone',
  cardArmsAtOnce: 'card-arms-at-once',
} as const;

export const WINDOW = { width: 1512, height: 982 } as const;
export const FILE = '~/.claude.json';
export const AGENTS_PAGE = 'page/agents';
export const CHANGED = 40;
export const LONG_CHARS = 3000;
export const YES = 'apply';
export const MORE = /(\d[\d,]*)\s+more\s+lines?\b/i;
export const SAYS_CUT = /\bcut\b/i;
export const GIVES_LENGTH = /\b3,?00[01]\b/;
export const READ_TO_THE_END = /\bread\b[^\n]{0,40}?\bto the end\b/i;

const made: string[] = [];
const owned = new Set<number>();
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dd1811-'));
  made.push(dir);
  return dir;
}
function own(pid: number | undefined): void {
  if (pid) owned.add(pid);
}
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}
export async function cleanup(): Promise<void> {
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGTERM'); } catch { owned.delete(pid); }
  const deadline = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { owned.delete(pid); }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.LC_ALL = 'C';
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv, timeoutMs: number): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { out += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
  });
}

const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const BIN = join(tmpdir(), `da1811-bin-${userInfo().uid}-${sha256(REPO).slice(0, 8)}`);
const SOURCES = ['Cargo.toml', 'Cargo.lock', '.cargo', 'rust-toolchain.toml', 'crates', 'vendor', 'contracts', 'brand', 'adapters', 'packages/contracts/schemas'];
function newestMtime(path: string): number {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs;
  return readdirSync(path).filter((n) => n !== 'target' && n !== 'node_modules' && n !== '.git').reduce((m, n) => Math.max(m, newestMtime(join(path, n))), s.mtimeMs);
}
let sources: number | undefined;
const fresh = (file: string): boolean => existsSync(file) && statSync(file).mtimeMs > (sources ??= Math.max(...SOURCES.map((p) => newestMtime(join(REPO, p)))));
const quoted = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;
async function throttledBuild(script: string, what: string): Promise<void> {
  if (process.platform !== 'darwin') blocked(`the replica draws on macOS only; this is ${process.platform}`);
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const r = await run(NODE, ['scripts/throttle.mjs', 'build', '--wait', '240', '--', '/bin/sh', '-c', script], env, 480 * MIN);
  if (r.code !== 0) blocked(`the build of ${what} failed (exit ${r.code}): ${r.out.slice(-2000)}`);
}
const drives = new Map<boolean, Promise<string>>();
export function driveBin(planted: boolean): Promise<string> {
  const copy = join(BIN, planted ? 'deep-drive-confirm-plants' : 'deep-drive-confirm');
  let built = drives.get(planted);
  if (!built) {
    const cargo = 'cargo build --locked -q -p deep-replica --bin deep-drive';
    const script = [`mkdir -p ${quoted(BIN)}`, `${cargo} --features ${planted ? 'env-plants,' : ''}deep-app/test-confirm`, `cp ${quoted(join(TARGET, 'debug', 'deep-drive'))} ${quoted(copy)}`].join(' && ');
    built = (fresh(copy) ? Promise.resolve() : throttledBuild(script, planted ? 'deep-drive with env-plants' : 'deep-drive')).then(() => copy);
    drives.set(planted, built);
  }
  return built;
}
let hook: Promise<void> | undefined;
function hookBuilt(): Promise<void> {
  return (hook ??= existsSync(join(TARGET, 'debug', 'deep-hook')) ? Promise.resolve() : throttledBuild('cargo build --locked -q -p deep-hook --bin deep-hook', 'deep-hook'));
}

class Conn {
  private buffer = '';
  private readonly replies = new Map<string, (line: Line) => void>();
  private ids = 0;
  private constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const raw = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let line: Line;
        try { line = JSON.parse(raw) as Line; } catch { continue; }
        const wake = typeof line.id === 'string' ? this.replies.get(line.id) : undefined;
        if (wake) { this.replies.delete(line.id); wake(line); }
        else if (line.role !== undefined) this.replies.get('hello')?.(line);
      }
    });
  }
  static async open(socket: string, token: string): Promise<Conn> {
    const sock = net.connect(socket);
    const conn = new Conn(sock);
    const hello = new Promise<Line>((resolve) => conn.replies.set('hello', resolve));
    await new Promise<void>((resolve, reject) => { sock.once('connect', () => resolve()); sock.once('error', reject); });
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
    const said = await Promise.race([hello, sleep(10_000).then(() => undefined)]);
    if (!said || said.role !== 'cli') blocked(`the hub refused the cli hello: ${JSON.stringify(said)}`);
    conn.replies.delete('hello');
    return conn;
  }
  call(method: string, params: unknown, timeoutMs = 60_000): Promise<Line> {
    const id = `${method}#${++this.ids}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.replies.delete(id); reject(Error(`no reply to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
      this.replies.set(id, (line) => { clearTimeout(timer); resolve(line); });
      this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    });
  }
  close(): void { this.sock.destroy(); }
}

export interface Changed { index: number; text: string; norm: string; line: number }
export interface Proposed { name: string; sync: string; ask: string; path: string; diff: string; changed: Changed[] }
export interface World { home: string; hubPid: number; socket: string; proposed: Proposed }

export const norm = (text: string): string => text.replace(/^[+-]/, '').trim();
export function changedOf(diff: string): Changed[] {
  const lines = diff.split('\n');
  const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(lines[2] ?? '');
  let [old, now] = [Number(hunk?.[1] ?? 1), Number(hunk?.[2] ?? 1)];
  const out: Changed[] = [];
  for (const text of lines.slice(3)) {
    if (text.startsWith('-')) out.push({ index: out.length + 1, text, norm: norm(text), line: old++ });
    else if (text.startsWith('+')) out.push({ index: out.length + 1, text, norm: norm(text), line: now++ });
  }
  return out;
}
export const lineName = (c: Changed): string => `${FILE} line ${c.line}`;

const YOURS = { theme: 'dark', mcpServers: { notes: { type: 'stdio', command: '/usr/bin/true' } } };
export const WIDE = { name: 'wide', transport: 'stdio', command: '/usr/bin/true', env: Object.fromEntries(Array.from({ length: CHANGED - 6 }, (_, i) => [`KEY_${String(i + 1).padStart(2, '0')}`, `value-${String(i + 1).padStart(2, '0')}`])) };
const LONG_HEAD = '        "LONG": "';
export const LONG = { name: 'long', transport: 'stdio', command: '/usr/bin/true', env: { LONG: 'abcdefghij'.repeat(400).slice(0, LONG_CHARS - LONG_HEAD.length - 1) } };

export async function makeWorld(server: typeof WIDE | typeof LONG): Promise<World> {
  if (!existsSync(CLI)) blocked('the CLI isn\'t built: run npm ci and npm run build --workspaces');
  await hookBuilt();
  const base = tempDir();
  const home = join(base, 'h');
  const bin = join(base, 'bin');
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  mkdirSync(bin);
  const versions = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions;
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "${versions.at(-1)} (Claude Code)"; exit 0; fi\nexit 0\n`);
  chmodSync(join(bin, 'claude'), 0o755);
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify(YOURS, null, 2)}\n`);
  const login = `${bin}:${dirname(NODE)}:/usr/bin:/bin`;
  writeFileSync(join(home, '.deepbuild', 'config.json'), JSON.stringify({ runner: { login_path: login } }));
  const confirm = join(base, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { PATH: login, DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_FORGE: 'http://127.0.0.1:9' }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-4000); });
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (!out.includes('\n')) return;
      clearTimeout(timer);
      try { resolve(JSON.parse(out.split('\n')[0]!) as Line); } catch { resolve(undefined); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) blocked(`the hub didn't start: ${out.slice(0, 300)} ${err}`);
  const token = readFileSync(join(home, '.deepbuild', 'control.token'), 'utf8').trim();
  const conn = await Conn.open(String(ready!.socket), token);
  try {
    const reply = await conn.call('agents.propose', { via: 'app', agents: ['claude-code'], server }, 120_000);
    if (reply.error) blocked(`agents.propose of ${server.name} was refused: ${said(reply.error, 800)}`);
    const p = reply.result as Line;
    const file = ((p.files ?? []) as Line[]).find((f) => String(f.diff ?? '').startsWith(`--- ${FILE}`)) ?? blocked(`agents.propose of ${server.name} plans no diff of ${FILE}: ${said(p, 800)}`);
    const proposed: Proposed = { name: server.name, sync: String(p.sync), ask: String(p.ask), path: String(file.path), diff: String(file.diff), changed: changedOf(String(file.diff)) };
    return { home, hubPid: child.pid!, socket: String(ready!.socket), proposed };
  } finally {
    conn.close();
  }
}

export interface SNode { role: string; name: string | null; value: unknown; id: string | null; bounds: number[]; children: SNode[] }
export interface Run { text: string; bounds: number[]; cut?: boolean }
export interface Item { id: string; value: Line }
export interface Snapshot { window: { size: number[]; scale: number }; tree: SNode; runs?: Run[]; items?: Item[] }
export interface Drawn { text: string; bounds: number[]; cut: boolean; whole: boolean; locator: Line }
export const flat = (n: SNode): SNode[] => [n, ...(n.children ?? []).flatMap(flat)];
export const byId = (s: Snapshot, id: string): SNode | undefined => flat(s.tree).find((n) => n.id === id);
const box = (s: Snapshot): number[] => [0, 0, s.window.size[0]! * s.window.scale, s.window.size[1]! * s.window.scale];
const inside = (b: number[], o: number[]): boolean => b[2]! > 0 && b[3]! > 0 && b[0]! >= o[0]! - 1 && b[1]! >= o[1]! - 1 && b[0]! + b[2]! <= o[0]! + o[2]! + 1 && b[1]! + b[3]! <= o[1]! + o[3]! + 1;
const meetsWindow = (b: number[], o: number[]): boolean => b[2]! > 0 && b[3]! > 0 && b[0]! < o[0]! + o[2]! && b[1]! < o[1]! + o[3]! && b[0]! + b[2]! > o[0]! && b[1]! + b[3]! > o[1]!;
const textOf = (n: SNode): string[] => [n.name ?? '', typeof n.value === 'string' ? n.value : ''].filter(Boolean);
const nodesIn = (s: Snapshot): SNode[] => flat(s.tree).filter((n) => inside(n.bounds, box(s)));

export function drawnOf(s: Snapshot): Drawn[] {
  const scale = s.window.scale;
  const runs = (s.runs ?? []).map((r) => ({ text: r.text, bounds: r.bounds, cut: r.cut === true || /…$/.test(r.text.trim()), whole: inside(r.bounds, box(s)), locator: { text: r.text } }));
  const labels = (s.items ?? [])
    .filter((i) => typeof i.value?.text === 'string' && Array.isArray(i.value.at) && Array.isArray(i.value.box))
    .map((i) => ({ bounds: [...(i.value.at as number[]), ...(i.value.box as number[])].map((v) => Math.round(v * scale)), text: String(i.value.text), cut: i.value.ellipsized === true, locator: { item: i.id } }))
    .map((d) => ({ ...d, whole: inside(d.bounds, box(s)) }));
  return [...runs, ...labels].filter((d) => meetsWindow(d.bounds, box(s)));
}
const spelled = (d: Drawn): string => (d.cut && 'item' in d.locator ? '' : d.text);
export const windowWords = (s: Snapshot): string => [...nodesIn(s).flatMap(textOf), ...drawnOf(s).filter((d) => d.whole).map(spelled)].filter(Boolean).join('\n');

export function shownLines(s: Snapshot, lines: readonly Changed[]): Map<number, Drawn> {
  const out = new Map<number, Drawn>();
  const drawn = drawnOf(s).filter((d) => d.whole && !d.cut);
  for (const c of lines) {
    const d = drawn.find((x) => norm(x.text) === c.norm);
    if (d) out.set(c.index, d);
  }
  return out;
}

export interface Fold { more: number; words: string; y: number; locator: Line }
const CONTROLS = ['button', 'link', 'disclosure_triangle', 'menu_item', 'tab', 'row', 'cell', 'list_item', 'tree_item'];
const moreOf = (words: string): number => Number(MORE.exec(words)![1]!.replaceAll(',', ''));
export function foldOf(s: Snapshot): Fold | undefined {
  for (const n of nodesIn(s)) {
    const words = textOf(n).find((t) => MORE.test(t));
    if (!words) continue;
    if (n.id) return { more: moreOf(words), words, y: n.bounds[1]!, locator: { id: n.id } };
    if (CONTROLS.includes(n.role) && n.name) return { more: moreOf(words), words, y: n.bounds[1]!, locator: { role: n.role, name: n.name } };
  }
  const d = drawnOf(s).find((x) => x.whole && MORE.test(spelled(x)));
  return d ? { more: moreOf(d.text), words: d.text, y: d.bounds[1]!, locator: d.locator } : undefined;
}

export const rowOf = (s: Snapshot, c: Changed): Drawn | undefined => drawnOf(s).find((d) => norm(d.text).startsWith(c.norm.slice(0, 24)));
export function wordsNear(s: Snapshot, row: Drawn): string {
  const [top, bottom] = [row.bounds[1]! + 1, row.bounds[1]! + 2 * row.bounds[3]! + 2];
  const meets = (b: number[]): boolean => b[3]! > 0 && b[1]! < bottom && b[1]! + b[3]! > top && b[3]! <= 3 * row.bounds[3]!;
  const nodes = nodesIn(s).filter((n) => meets(n.bounds)).flatMap(textOf);
  return [...nodes, ...drawnOf(s).filter((d) => meets(d.bounds)).map(spelled)].filter(Boolean).join('\n');
}

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Line) => void)[] = [];
  private exited = false;
  private err = '';
  t = 0;
  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const raw = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: Line;
        try { parsed = JSON.parse(raw) as Line; } catch { parsed = { unparsed: raw }; }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }
  static async on(w: World, plant?: string): Promise<Replica> {
    if (process.platform !== 'darwin') blocked(`the replica draws on macOS only; this is ${process.platform}`);
    const bin = await driveBin(plant !== undefined);
    const dir = tempDir();
    const out = join(dir, 'out');
    mkdirSync(out, { recursive: true });
    const confirm = join(dir, 'confirm');
    writeFileSync(confirm, 'confirmed\n');
    const child = spawn(bin, ['--out', out], { cwd: REPO, env: childEnv(w.home, { DEEP_HUB_PLANT: plant, DEEP_APP_TEST_CONFIRM: confirm }), stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    const r = new Replica(child);
    const ready = await r.next(600_000);
    if (ready.ready !== true) blocked(`deep-drive didn't say {"ready": true}: ${said(ready)} ${r.err.slice(-600)}`);
    await r.must('launching the replica on a copy of the world\'s record', { call: 'launch', launch: { from: 'record_copy', size: [WINDOW.width, WINDOW.height] } });
    await r.wait(1000);
    return r;
  }
  private next(ms: number): Promise<Line> {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  }
  async must(what: string, args: Line): Promise<Line> {
    const reply = this.next(600_000);
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) blocked(`deep-drive gave no JSON reply to ${String(args.call)}: ${said(got)} ${this.err.slice(-600)}`);
    if (typeof got.t === 'number') this.t = got.t;
    if (got.ok !== true) throw Error(`${what}: ${said(got.error ?? got, 400)}`);
    return got;
  }
  async wait(ms: number): Promise<void> {
    await this.must(`waiting ${ms} ms`, { call: 'wait_for', wait_for: { t: this.t + Math.round((ms * 705_600_000) / 1000) }, timeout: ms + 2000 });
  }
  async look(): Promise<{ s: Snapshot; hub: Line[] }> {
    const r = await this.must('see', { call: 'see' });
    return { s: r.snapshot as Snapshot, hub: (r.hub ?? []) as Line[] };
  }
  open(address: string): Promise<Line> { return this.must(`the open of ${address}`, { call: 'open', open: { address } }); }
  press(locator: Line, what: string): Promise<Line> { return this.must(what, { call: 'act', locator, act: { kind: 'click', source: 'hid' } }); }
  scroll(locator: Line, dy: number): Promise<Line> { return this.must(`the wheel over ${said(locator)}`, { call: 'act', locator, act: { kind: 'scroll', dx: 0, dy } }); }
  async screenshot(to: string): Promise<string> {
    const shot = await this.must('a screenshot of the window', { call: 'screenshot', screenshot: { target: 'window' } });
    copyFileSync(String(shot.path), to);
    return sha256(readFileSync(to));
  }
  async stop(): Promise<void> {
    try { this.child.stdin!.end(); } catch { this.exited = true; }
    const deadline = Date.now() + 5000;
    while (!this.exited && Date.now() < deadline) await sleep(20);
    if (!this.exited) try { process.kill(this.child.pid!, 'SIGKILL'); } catch { this.exited = true; }
  }
}

export const answersSent = (hub: readonly Line[], ask: string): Line[] => hub.filter((c) => c.method === 'ask.answer' && c.params?.ask === ask).map((c) => c.params as Line);

export async function reviewOn(r: Replica, w: World): Promise<string | undefined> {
  await r.open(AGENTS_PAGE);
  await r.wait(1500);
  const { s } = await r.look();
  const page = byId(s, AGENTS_PAGE);
  if (!page) return `the replica shows no Agents page (no node ${AGENTS_PAGE}) after the open of ${AGENTS_PAGE}`;
  const controls = flat(page).filter((n) => n.role === 'button' && (n.name ?? '').includes(w.proposed.name));
  const review = controls.find((n) => /review|diff/i.test(n.name ?? '')) ?? controls[0];
  if (!review) return `the Agents page (${AGENTS_PAGE}) in the replica draws no sync waiting for you to review: no control on it names ${w.proposed.name} (it reads ${said(flat(page).flatMap(textOf), 700)})`;
  await r.press(review.id ? { id: review.id } : { role: review.role, name: review.name }, `a press on "${review.name ?? ''}"`);
  await r.wait(500);
  return undefined;
}

export interface Reading { shown: Set<number>; fold: Fold | undefined; last: Snapshot }
export async function readToTheEnd(r: Replica, lines: readonly Changed[], o: { open: boolean; area: string; seen?: Set<number> }): Promise<Reading> {
  const shown = o.seen ?? new Set<number>();
  let { s } = await r.look();
  let fold: Fold | undefined;
  let before = '';
  const opened = new Set<string>();
  for (let turn = 0; turn < 60; turn++) {
    const now = shownLines(s, lines);
    for (const i of now.keys()) shown.add(i);
    fold = foldOf(s) ?? fold;
    if (shown.size === lines.length) break;
    const here = foldOf(s);
    if (here && o.open && !opened.has(here.words)) {
      opened.add(here.words);
      await r.press(here.locator, `a press on the row "${here.words}"`);
      await r.wait(500);
      s = (await r.look()).s;
      continue;
    }
    const key = [...now.entries()].map(([i, run]) => `${i}@${run.bounds[1]}`).join(' ') + `|${here?.words ?? ''}@${here?.y ?? ''}`;
    if (key === before) break;
    before = key;
    await r.scroll({ id: o.area }, 200);
    await r.wait(300);
    s = (await r.look()).s;
  }
  return { shown, fold, last: s };
}

export const screensDir = (): string => {
  const dir = process.env.DA1811_SCREENS ?? join(tempDir(), 'screens');
  mkdirSync(dir, { recursive: true });
  return dir;
};
