import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { afterAll, expect } from 'vitest';
import { arithmeticProblems, readingOf, type Gauge, type Reading } from '../1431/helpers.ts';
import { decodePng } from '../1413/helpers.ts';

const REPO = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
export const MIN = 60_000;
export const MB = 1_000_000;
const MIB = 1 << 20;
export const ID = { pictures: '#3526.3fc3c50f', unaccounted: '#3526.7714021b' } as const;
export const CARDS = 200;
const SIDE = 512;
const PICTURE_BUDGET = 64 * MIB;
const UNACCOUNTED_WITHIN = 10 * MB;
export const HOLDER = 'DECODED';
export const PLANT = { givesEvicted: 'decoded-gives-evicted' } as const;
export const PLANTED_TEXTURE = 32 * MB;

type Line = Record<string, any>;
const said = (v: unknown, n = 400): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
export const mb = (bytes: number): string => `${(bytes / MB).toFixed(1)} MB`;
const mib = (bytes: number): string => `${(bytes / MIB).toFixed(1)} MiB`;
const blocked = (why: string): never => expect.fail(`BLOCKED: ${why}`);
const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

const made: string[] = [];
const owned = new Set<ChildProcess>();
afterAll(() => {
  for (const child of owned) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function scratch(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(existsSync('/tmp') ? '/tmp' : tmpdir(), prefix)));
  made.push(dir);
  return dir;
}

const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const q = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;
const SOURCES = ['Cargo.toml', 'Cargo.lock', '.cargo', 'rust-toolchain.toml', 'crates', 'vendor', 'contracts'];
function newestMtime(path: string): number {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs;
  return readdirSync(path).filter((n) => n !== 'target' && n !== 'node_modules').reduce((m, n) => Math.max(m, newestMtime(join(path, n))), s.mtimeMs);
}
let built: string | undefined;
function driveBin(): string {
  if (process.platform !== 'darwin') inconclusive(`the replica draws with Metal, on macOS only; this is ${process.platform}`);
  if (built) return built;
  const copy = join(TARGET, 'debug', 'deep-drive-env-plants');
  const sources = Math.max(...SOURCES.map((p) => newestMtime(join(REPO, p))));
  if (!existsSync(copy) || statSync(copy).mtimeMs <= sources) {
    const script = `cargo build --locked -q -p deep-replica --bin deep-drive --features env-plants && cp ${q(join(TARGET, 'debug', 'deep-drive'))} ${q(copy)}`;
    const r = spawnSync(process.execPath, ['scripts/throttle.mjs', 'build', '--wait', '120', '--', '/bin/sh', '-c', script], {
      cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
    });
    if (r.status !== 0 || !existsSync(copy)) blocked(`the build of deep-drive with env-plants under a build grant didn't finish (exit ${r.status}): ${(r.stderr || r.stdout || '').slice(-2000)}`);
  }
  built = copy;
  return copy;
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Buffer): number => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}
type Rgb = [number, number, number];
const tone = (k: number): Rgb => [24 + (k % 8) * 32, 24 + (Math.floor(k / 8) % 5) * 52, 24 + Math.floor(k / 40) * 52];
const tonesOf = (card: number): { top: Rgb; bottom: Rgb } => ({ top: tone(card), bottom: tone((card * 37 + 11) % CARDS) });
function picturePng(card: number): Buffer {
  const { top, bottom } = tonesOf(card);
  const line = (c: Rgb): Buffer => { const b = Buffer.alloc(SIDE * 4 + 1); for (let x = 0; x < SIDE; x++) b.set([...c, 255], 1 + x * 4); return b; };
  const [a, b] = [line(top), line(bottom)];
  const raw = Buffer.concat(Array.from({ length: SIDE }, (_, y) => (y < SIDE / 2 ? a : b)));
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(SIDE, 0); ihdr.writeUInt32BE(SIDE, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');
function put(home: string, bytes: Buffer): string {
  const hash = sha256(bytes);
  const dir = join(home, '.deepbuild', 'evidence', hash.slice(0, 2));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, hash.slice(2)), bytes);
  return hash;
}
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulid(ts: number, n: number): string {
  let time = '';
  for (let t = ts, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32]! + time;
  let rest = '';
  for (let v = n + 1, i = 0; i < 16; i++, v = Math.floor(v / 32)) rest = CROCKFORD[(v + i * 7) % 32]! + rest;
  return time + rest;
}

const NOW = 1_800_000_000_000;
const SESSIONS = 10;
interface Card { index: number; handle: string; sha: string }
export interface World { home: string; fixture: string; cards: Card[] }
export function tasteWorld(): World {
  const home = scratch('d3526-home-');
  const lines: Line[] = [];
  let pos = 0;
  let n = 0;
  const event = (session: string, kind: string, ts: number, data: Line, writer = 'app'): string => {
    const id = ulid(ts, n++);
    lines.push({ session_id: session, event: { v: 1, id, kind, writer, actor: 'you', scope: 'you', data, ts, log_pos: ++pos } });
    return id;
  };
  const first = NOW - (CARDS + 60) * MIN;
  const sessions = Array.from({ length: SESSIONS }, (_, s) => ulid(first + s * 1000, 10_000 + s));
  for (const [s, session] of sessions.entries()) event(session, 'session.start', first + s * 1000, { agent: 'claude-code', worktree: `~/src/shop-${s}`, branch: 'main', thread: ulid(first + s * 1000, 20_000 + s) }, 'hook');
  const cards: Card[] = [];
  for (let i = 0; i < CARDS; i++) {
    const sha = put(home, picturePng(i));
    const manifest = put(home, Buffer.from(JSON.stringify({ pictures: [{ sha256: sha, size: [SIDE, SIDE] }] })));
    const ts = first + 30 * MIN + i * MIN / 4;
    const question = `Does screen ${i + 1} of 200 look right?`;
    const id = event(sessions[i % SESSIONS]!, 'ask.created', ts, {
      kind: 'taste', question,
      options: [{ id: 'looks-right', label: 'Looks right', decision: 'none' }, { id: 'send-back', label: 'Send back', decision: 'none' }],
      recommended: 'looks-right', deadline: NOW + 3 * 86_400_000, fallback: 'you', default: 'looks-right', provisional: false, owner: 'you',
      key: sha256(`taste:${question}`), pinned_to: { kind: 'evidence', ref: manifest },
    });
    cards.push({ index: i, handle: `ask:${id}`, sha });
  }
  const fixture = join(home, 'taste-cards.events.jsonl');
  writeFileSync(fixture, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  return { home, fixture, cards };
}

const FLICKS = 705_600_000;
class Replica {
  private buffer = '';
  private readonly waiting: ((line: Line) => void)[] = [];
  private exited = false;
  private err = '';
  t = 0;
  readonly out: string;
  private constructor(private readonly child: ChildProcess, out: string) {
    this.out = out;
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let line: Line;
        try { line = JSON.parse(text) as Line; } catch { line = { unparsed: text.slice(0, 2000) }; }
        this.waiting.shift()?.(line);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }
  static async launch(w: World, plant?: string): Promise<Replica> {
    const out = join(scratch('d3526-out-'), 'out');
    mkdirSync(out, { recursive: true });
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('DEEP_') && k !== 'NODE_OPTIONS') env[k] = v;
    Object.assign(env, { HOME: w.home, XDG_CONFIG_HOME: join(w.home, '.config') }, plant ? { DEEP_HUB_PLANT: plant } : {});
    const child = spawn(driveBin(), ['--out', out], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] });
    owned.add(child);
    const r = new Replica(child, out);
    const ready = await r.next(600_000);
    if (ready.ready !== true) blocked(`deep-drive didn't say {"ready": true}: ${said(ready)} ${r.err.slice(-600)}`);
    await r.must('launching the replica on the taste cards fixture', { call: 'launch', launch: { from: 'fixture', fixture: w.fixture, size: [1512, 982] } });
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
  async call(args: Line): Promise<Line> {
    const reply = this.next(600_000);
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) blocked(`deep-drive gave no JSON reply to ${String(args.call)}: ${said(got)} ${this.err.slice(-600)}`);
    if (typeof got.t === 'number') this.t = got.t;
    return got;
  }
  async must(what: string, args: Line): Promise<Line> {
    const reply = await this.call(args);
    if (reply.ok !== true) expect.fail(`${what}: ${said(reply.error ?? reply)}`);
    return reply;
  }
  wait(ms: number): Promise<Line> {
    return this.must(`waiting ${ms} ms`, { call: 'wait_for', wait_for: { t: this.t + Math.round((ms * FLICKS) / 1000) }, timeout: ms + 2000 });
  }
  async reading(what: string): Promise<Reading> {
    const reply = await this.must(`the app's reading (${what})`, { call: 'footprint' });
    return readingOf(reply.reading, `the app's reading (${what})`);
  }
  async stop(): Promise<void> {
    this.child.stdin!.end();
    const deadline = Date.now() + 15_000;
    while (!this.exited && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    if (!this.exited) this.child.kill('SIGKILL');
  }
}

interface Seen { card: Card; shown: number | null; top: Rgb | null; bottom: Rgb | null; reading: Reading; decoded: Gauge | undefined }
export interface CardsRun { start: Reading; seen: Seen[]; end: Reading }

function mean(img: ReturnType<typeof decodePng>, fx: number, fy: number): Rgb {
  const [cx, cy] = [Math.floor(img.width * fx), Math.floor(img.height * fy)];
  const sum: Rgb = [0, 0, 0];
  let n = 0;
  for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 4; x <= cx + 4; x++) {
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
    const o = (y * img.width + x) * 4;
    for (let c = 0; c < 3; c++) sum[c] = sum[c]! + img.rgba[o + c]!;
    n++;
  }
  return sum.map((v) => Math.round(v / Math.max(1, n))) as Rgb;
}
const far = (a: Rgb, b: Rgb): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const MATCH = 3 * 24 ** 2;
function whoseTones(top: Rgb, bottom: Rgb): number | null {
  let best = -1;
  let d = Infinity;
  for (let k = 0; k < CARDS; k++) {
    const t = tonesOf(k);
    const e = far(top, t.top) + far(bottom, t.bottom);
    if (e < d) { d = e; best = k; }
  }
  return d <= 2 * MATCH ? best : null;
}

async function pictureShot(r: Replica, card: Card): Promise<Buffer | null> {
  for (let tries = 0; tries < 30; tries++) {
    const reply = await r.call({ call: 'screenshot', screenshot: { target: 'locator', locator: { id: `picture:${card.sha}` } } });
    if (reply.ok === true) return readFileSync(String(reply.path));
    if (reply.error?.code !== 'locate.none') expect.fail(`a screenshot of card ${card.index + 1}'s picture: ${said(reply.error ?? reply)}`);
    await r.wait(100);
  }
  return null;
}

export async function showCards(w: World, o: { plant?: string; afterCard?: (r: Replica, card: Card) => Promise<void> } = {}): Promise<CardsRun> {
  const r = await Replica.launch(w, o.plant);
  try {
    const start = await r.reading('at the start');
    const seen: Seen[] = [];
    for (const card of w.cards) {
      await r.must(`opening card ${card.index + 1}`, { call: 'open', open: { address: `ask/${card.handle.slice('ask:'.length)}` } });
      const shot = await pictureShot(r, card);
      const img = shot ? decodePng(shot) : null;
      const top = img ? mean(img, 0.5, 0.25) : null;
      const bottom = img ? mean(img, 0.5, 0.75) : null;
      const shown = top && bottom ? whoseTones(top, bottom) : null;
      const reading = await r.reading(`card ${card.index + 1} shown`);
      seen.push({ card, shown, top, bottom, reading, decoded: reading.gauges.find((g) => g.name === HOLDER) });
      if (o.afterCard) await o.afterCard(r, card);
    }
    const end = await r.reading(`after the ${w.cards.length} cards`);
    return { start, seen, end };
  } finally {
    await r.stop();
  }
}

export function ownPictureProblems(run: CardsRun): string[] {
  return run.seen.flatMap(({ card, shown, top, bottom }) => {
    const at = `card ${card.index + 1} (${card.handle})`;
    if (!top || !bottom) return [`${at} draws no picture:${card.sha}`];
    if (shown === null) return [`${at} shows none of the run's pictures: rgb ${top.join(',')} over rgb ${bottom.join(',')}`];
    return shown === card.index ? [] : [`${at} shows card ${shown + 1}'s picture, not its own`];
  });
}

export function pictureGaugeProblems(run: CardsRun): string[] {
  const missing = run.seen.filter((s) => !s.decoded);
  if (missing.length) {
    const grew = (run.end.heap ?? 0) - (run.seen[0]!.reading.heap ?? 0);
    const n = run.seen.length;
    const held = Math.min(n, 1 + Math.floor(grew / MIB));
    return [`${HOLDER}: the app's reading names no gauge ${HOLDER} after ${missing.length} of the ${n} cards, and its heap grew ${mib(grew)} from the first card to the last, each card one 1 MiB picture: ${HOLDER} holds ${held === n ? `all ${n}` : `as many as ${held} of ${n}`}`];
  }
  const out: string[] = [];
  const bound = run.seen[0]!.decoded!.bound;
  if (!bound || bound.bytes === null || bound.bytes > PICTURE_BUDGET) out.push(`${HOLDER}'s byte bound is ${said(bound)}, not within the picture budget of ${mib(PICTURE_BUDGET)} (#2682)`);
  const over = run.seen.filter(({ decoded: g }) => (g!.bound?.bytes != null && (g!.bytes ?? Infinity) > g!.bound.bytes) || (g!.bound?.entries != null && (g!.entries ?? Infinity) > g!.bound.entries));
  if (over.length) {
    const most = over.reduce((a, b) => ((b.decoded!.bytes ?? 0) > (a.decoded!.bytes ?? 0) ? b : a));
    out.push(`${HOLDER} passes its bound (${said(most.decoded!.bound)}) after ${over.length} of the ${run.seen.length} cards, first after card ${over[0]!.card.index + 1}; at most it holds ${most.decoded!.entries} pictures, ${mib(most.decoded!.bytes ?? 0)}, after card ${most.card.index + 1}`);
  }
  const empty = run.seen.filter(({ decoded: g, top }) => top && ((g!.entries ?? 0) < 1 || (g!.bytes ?? 0) < SIDE * SIDE * 4));
  if (empty.length) out.push(`${HOLDER} reads less than the shown 1 MiB picture while ${empty.length} cards show it, first card ${empty[0]!.card.index + 1}: ${empty[0]!.decoded!.entries} entries, ${empty[0]!.decoded!.bytes} B`);
  return out;
}

export function unaccountedProblems(run: CardsRun): { problems: string[]; moved: number | null } {
  const problems = [...arithmeticProblems(run.start, 'the reading at the start'), ...arithmeticProblems(run.end, 'the reading after the cards')];
  if (run.start.unaccounted === null || run.end.unaccounted === null) {
    return { problems: [...problems, `unaccounted is unknown (${said([...run.start.unknown, ...run.end.unknown])}), so it can't be judged`], moved: null };
  }
  const moved = run.end.unaccounted - run.start.unaccounted;
  if (Math.abs(moved) > UNACCOUNTED_WITHIN) problems.push(`unaccounted moved ${mb(moved)}, from ${mb(run.start.unaccounted)} at the start to ${mb(run.end.unaccounted)} after the ${run.seen.length} taste cards, past ${mb(UNACCOUNTED_WITHIN)}`);
  return { problems, moved };
}
