import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { afterAll, expect } from 'vitest';

const REPO = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
export const MIN = 60_000;
export const MB = 1_000_000;
export const ID = '#3526.7714021b';
export const CARDS = 200;
const SIDE = 512;
export const WITHIN = 10 * MB;
export const PLANTED_PER_CARD = 100_000;

type Line = Record<string, any>;
const said = (v: unknown, n = 400): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
export const mb = (bytes: number): string => `${(bytes / MB).toFixed(1)} MB`;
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
const SOURCES = ['Cargo.toml', 'Cargo.lock', '.cargo', 'rust-toolchain.toml', 'crates', 'vendor', 'contracts'];
function newestMtime(path: string): number {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs;
  return readdirSync(path).filter((n) => n !== 'target' && n !== 'node_modules').reduce((m, n) => Math.max(m, newestMtime(join(path, n))), s.mtimeMs);
}
let built: string | undefined;
function driveBin(): string {
  if (process.platform !== 'darwin') inconclusive(`the replica's footprint and device reads are macOS reads; this is ${process.platform}`);
  if (built) return built;
  const binary = join(TARGET, 'debug', 'deep-drive');
  const copy = join(TARGET, 'debug', 'deep-drive-3526-ac6');
  const sources = Math.max(...SOURCES.map((p) => newestMtime(join(REPO, p))));
  if (!existsSync(copy) || statSync(copy).mtimeMs <= sources) {
    const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'], {
      cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, DEEP_LEASE_WAIT: '120', CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
    });
    if (r.status !== 0 || !existsSync(binary)) blocked(`the build of deep-drive with env-plants under a build grant didn't finish (exit ${r.status}): ${(r.stderr || r.stdout || '').slice(-2000)}`);
    copyFileSync(binary, copy);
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
function picturePng(card: number): Buffer {
  const [top, bottom] = [tone(card), tone((card * 37 + 11) % CARDS)];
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
  const home = scratch('d3526ac6-home-');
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

export interface Reading { footprint: number | null; heap: number | null; device: number | null; unaccounted: number | null; gauges: { name: string; bytes: number | null }[]; unknown: unknown[] }
const bytesOrNull = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isInteger(v));
function readingOf(v: unknown, what: string): Reading {
  const r = (v ?? {}) as Line;
  const bad = ['footprint', 'heap', 'device', 'unaccounted'].filter((f) => !bytesOrNull(r[f]));
  if (bad.length || !Array.isArray(r.gauges) || !Array.isArray(r.unknown)) expect.fail(`${what}: the reading isn't {footprint, heap, device, unaccounted, gauges, unknown}: ${said(r, 800)}`);
  return { footprint: r.footprint, heap: r.heap, device: r.device, unaccounted: r.unaccounted, gauges: r.gauges.map((g: Line) => ({ name: String(g.name), bytes: bytesOrNull(g.bytes) ? g.bytes : null })), unknown: r.unknown };
}

const FLICKS = 705_600_000;
class Replica {
  private buffer = '';
  private readonly waiting: ((line: Line) => void)[] = [];
  private exited = false;
  private err = '';
  t = 0;
  private constructor(private readonly child: ChildProcess) {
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
  static async launch(w: World): Promise<Replica> {
    const out = join(scratch('d3526ac6-out-'), 'out');
    mkdirSync(out, { recursive: true });
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('DEEP_') && k !== 'NODE_OPTIONS') env[k] = v;
    Object.assign(env, { HOME: w.home, XDG_CONFIG_HOME: join(w.home, '.config') });
    const child = spawn(driveBin(), ['--out', out], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] });
    owned.add(child);
    const r = new Replica(child);
    const ready = await r.next(600_000);
    if (ready.ready !== true) blocked(`deep-drive didn't say {"ready": true}: ${said(ready)} ${r.err.slice(-600)}`);
    await r.must('launching the replica on the taste cards fixture', { call: 'launch', launch: { from: 'fixture', fixture: w.fixture, size: [1512, 982] } });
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

async function pictureDrawn(r: Replica, card: Card): Promise<boolean> {
  for (let tries = 0; tries < 30; tries++) {
    const reply = await r.call({ call: 'screenshot', screenshot: { target: 'locator', locator: { id: `picture:${card.sha}` } } });
    if (reply.ok === true) return true;
    if (reply.error?.code !== 'locate.none') expect.fail(`a screenshot of card ${card.index + 1}'s picture: ${said(reply.error ?? reply)}`);
    await r.wait(100);
  }
  return false;
}

export const REST_READINGS = 15;
async function readingsAtRest(r: Replica, what: string): Promise<Reading[]> {
  const seen: Reading[] = [];
  for (let s = 0; s < REST_READINGS; s++) {
    if (s) await new Promise((wake) => setTimeout(wake, 1000));
    seen.push(await r.reading(`${what}, ${s} s with nothing drawn`));
  }
  return seen;
}
const leastOf = (seen: Reading[]): Reading => seen.find((s) => s.unaccounted === null) ?? seen.reduce((a, b) => (b.unaccounted! < a.unaccounted! ? b : a));

export interface Run { launched: Reading; startSeen: Reading[]; start: Reading; after: Reading[]; undrawn: number[]; endSeen: Reading[]; end: Reading; planted: number }
type Planting = (r: Replica) => Promise<number>;

export const plantUngaugedTexture = (bytes: number): Planting => async (r) => {
  const reply = await r.must(`a planted texture of ${bytes} B with no gauge`, { call: 'texture', texture: { bytes, gauge: false } });
  return Number(reply.texture?.device_bytes ?? 0);
};

export async function runCards(w: World, plantEachCard?: Planting): Promise<Run> {
  const r = await Replica.launch(w);
  try {
    await r.wait(1000);
    const launched = await r.reading('at launch, before the replica draws on its device');
    await r.must('the first frame drawn on the device, a capture of the window at launch', { call: 'screenshot', screenshot: { target: 'window' } });
    const startSeen = await readingsAtRest(r, 'at the start, its first frame drawn on its device');
    const after: Reading[] = [];
    const undrawn: number[] = [];
    let planted = 0;
    for (const card of w.cards) {
      await r.must(`opening card ${card.index + 1}`, { call: 'open', open: { address: `ask/${card.handle.slice('ask:'.length)}` } });
      if (!(await pictureDrawn(r, card))) undrawn.push(card.index + 1);
      if (plantEachCard) planted += await plantEachCard(r);
      after.push(await r.reading(`card ${card.index + 1} shown`));
    }
    const endSeen = await readingsAtRest(r, `after the ${w.cards.length} cards`);
    return { launched, startSeen, start: leastOf(startSeen), after, undrawn, endSeen, end: leastOf(endSeen), planted };
  } finally {
    await r.stop();
  }
}

function sumProblems(r: Reading, what: string): string[] {
  const parts = [r.footprint, r.heap, ...r.gauges.map((g) => g.bytes)];
  if (parts.some((p) => p === null)) return r.unaccounted === null ? [] : [`${what}: unaccounted is ${r.unaccounted} B though a part of it couldn't be read`];
  const expected = r.footprint! - r.heap! - r.gauges.reduce((s, g) => s + g.bytes!, 0);
  return r.unaccounted === expected ? [] : [`${what}: unaccounted is ${r.unaccounted} B, not footprint less heap less the gauges, ${expected} B`];
}

export function unaccountedProblems(run: Run): { problems: string[]; moved: number | null } {
  const problems = [...sumProblems(run.start, 'the reading at the start'), ...sumProblems(run.end, 'the reading after the cards')];
  if (run.undrawn.length) problems.push(`${run.undrawn.length} of the ${CARDS} cards never drew their picture, first card ${run.undrawn[0]}, so the run isn't the one the criterion names`);
  if (run.start.unaccounted === null || run.end.unaccounted === null) {
    return { problems: [...problems, `unaccounted is unknown (${said([...run.start.unknown, ...run.end.unknown])}), so it can't be judged`], moved: null };
  }
  const moved = run.end.unaccounted - run.start.unaccounted;
  if (Math.abs(moved) > WITHIN) problems.push(`unaccounted moved ${mb(moved)}, past ${mb(WITHIN)}: ${runSummary(run)}`);
  return { problems, moved };
}

const orUnknown = (b: number | null | undefined): string => (b == null ? 'unknown' : mb(b));
const gauged = (r: Reading): number | null => (r.gauges.some((g) => g.bytes === null) ? null : r.gauges.reduce((s, g) => s + g.bytes!, 0));
export function runSummary(run: Run): string {
  const u = (r: Reading | undefined): string => orUnknown(r?.unaccounted);
  const span = (seen: Reading[]): string => seen.map(u).join(', ');
  const most = Math.max(...run.after.map((r) => r.unaccounted ?? -Infinity));
  const moved = (f: (r: Reading) => number | null): string => {
    const [a, b] = [f(run.start), f(run.end)];
    return a === null || b === null ? 'unknown' : `${mb(a)} to ${mb(b)}`;
  };
  return `unaccounted ${u(run.launched)} at launch; at the start, the least of ${REST_READINGS} readings a second apart with nothing drawn after its first frame on its device, ${u(run.start)} (${span(run.startSeen)}); while drawing ${u(run.after[0])} after card 1, ${u(run.after[CARDS / 2 - 1])} after card ${CARDS / 2}, at most ${orUnknown(Number.isFinite(most) ? most : null)}; after the ${CARDS} taste cards, the least of ${REST_READINGS} readings likewise, ${u(run.end)} (${span(run.endSeen)}); from the start to the end footprint ${moved((r) => r.footprint)}, heap ${moved((r) => r.heap)}, gauges ${moved(gauged)}, device ${moved((r) => r.device)}${run.planted ? `; ${mb(run.planted)} planted on the device with no gauge` : ''}`;
}
