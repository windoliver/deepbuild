import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';

const ID = '#2390.c523bc27';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CORES = os.cpus().length;
const PLANTED_LOAD = CORES + 1;
Object.defineProperty(os, 'loadavg', { value: () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD], configurable: true, writable: true });
syncBuiltinESMExports();

const DOC = '01JB2390R00000000000000001';
const ATLAS = [160, 120] as const;
const CELL = 8;
const PER_ROW = ATLAS[0] / CELL;
const CELLS = 300;
const PAGE = 256;
const CALLS = 20;
const NO_WORK_CALLS = 100;
const RUNS = 5;
const ADDED_LIMIT_MS = 20;
const NO_WORK_LIMIT = 1.05;
const BUILD_MS = 420_000;
const SHOW_MS = 120_000;
const GIT_MS = 120_000;
const ADDED_TEST_MS = 600_000;
const NO_WORK_TEST_MS = 660_000;

type Json = { [key: string]: unknown };
interface IdleMark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Judged { status: string; reason?: string }
interface Bench {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Judged;
}

const dir = mkdtempSync(join(os.tmpdir(), 'deep-2390-budget-'));
const baseRoots: string[] = [];
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  for (const root of baseRoots) rmSync(root, { recursive: true, force: true });
});

let bench: Bench | undefined;
async function benchmark(): Promise<Bench> {
  bench ??= (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
  return bench;
}

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
function png(width: number, height: number, color: (x: number, y: number) => number[]): Buffer {
  const crc = (b: Buffer): number => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const t = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    t.copy(out, 4);
    out.writeUInt32BE(crc(t), 8 + data.length);
    return out;
  };
  const raw = Buffer.alloc((4 * width + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) Buffer.from(color(x, y)).copy(raw, y * (4 * width + 1) + 1 + 4 * x);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const cellColor = (k: number): number[] => [4 + 8 * (k % 32), 4 + 8 * Math.floor(k / 32), 200, 255];
const ATLAS_PNG = png(ATLAS[0], ATLAS[1], (x, y) => cellColor(Math.floor(y / CELL) * PER_ROW + Math.floor(x / CELL)));
const ATLAS_SHA = sha256(ATLAS_PNG);

function store(evidence: string): void {
  mkdirSync(join(evidence, ATLAS_SHA.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, ATLAS_SHA.slice(0, 2), ATLAS_SHA.slice(2)), ATLAS_PNG);
}

const column = (dtype: 'f32' | 'u16', values: number[]): Json => ({
  dtype, len: values.length, data: Buffer.from((dtype === 'f32' ? Float32Array.from(values) : Uint16Array.from(values)).buffer).toString('base64'),
});
function film(): Json {
  const size = [64, 32];
  const tiles = { id: 'tiles', kind: 'marks@1', name: 'Tiles', order: 'a1', params: {
    mark: 'image', n: 1, place: 'free', atlas: { asset: ATLAS_SHA, cell: [CELL, CELL] }, grid: { shape: 'square', cell: [16, 16] },
    columns: { x: column('f32', [32]), y: column('f32', [16]), tile: column('u16', [0]) } } };
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [size[0]! / 2, size[1]! / 2, 0], view_width: size[0] } };
  const license = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'The #2390 budget fixture.' };
  return { format: 1, id: 'three-hundred-cells', profile: 'film', title: 'Three hundred cells', description: 'An atlas of 160 x 120 px in cells of 8 px: 300 cells.', size, seed: 2390,
    camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] }, items: { cam, tiles }, assets: { atlas: { sha256: ATLAS_SHA, license } } };
}

const CELLS_ASK: Json = { call: 'deep_show', session: 's1', doc: DOC, mode: 'atlas_cells', item: 'tiles', include: ['issues', 'pixels'] };
const plainAsk = (size: [number, number]): Json => ({ call: 'render_back', session: 's1', doc: DOC, t: 0, rev: 1, size });
const asks = (ask: Json, n: number): Json[] => Array.from({ length: n }, () => ask);
const shown = (value: unknown): string => JSON.stringify(value)?.slice(0, 1500) ?? 'nothing';

function show(bin: string, calls: Json[]): { ms: number; replies: Json[] } {
  const evidence = mkdtempSync(join(dir, 'evidence-'));
  try {
    store(evidence);
    const line = {
      evidence, sessions: { s1: { thread: 'thread-2390', name: 'budget', process: { pid: 4100, start: 1000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }], panels: { p1: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'p1' } },
      calls: [{ call: 'deep_show', session: 's1', doc: DOC, document: film(), include: ['issues', 'pixels'] }, ...calls],
    };
    const input = `${JSON.stringify(line)}\n`;
    const at = performance.now();
    // deadline: one deep-show run of 21 calls, stopped by its own PID if it hangs
    const out = spawnSync(bin, ['run'], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: SHOW_MS, killSignal: 'SIGKILL' });
    const ms = performance.now() - at;
    const last = (out.stdout ?? '').trim().split('\n').at(-1) ?? '';
    let answer: Json = {};
    try {
      answer = JSON.parse(last) as Json;
    } catch {
      answer = {};
    }
    const replies = listed(answer['replies']) as Json[];
    expect([out.status, replies.length, replies[0]?.['outcome']], `${bin} run answers the document and ${calls.length} calls: ${shown(answer)} ${(out.stderr ?? '').slice(-1500)}`).toEqual([0, calls.length + 1, 'presented']);
    return { ms, replies: replies.slice(1) };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function cargo(cwd: string, target: string): string {
  // deadline: one release build of deep-show; a build past it is BLOCKED, never a pass
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'], { cwd, env: { ...process.env, CARGO_TARGET_DIR: target }, encoding: 'utf8', maxBuffer: 64 << 20, timeout: BUILD_MS });
  return built.status === 0 ? '' : `cargo build --locked --release -p deep-show in ${cwd} exited ${String(built.status)} ${String(built.error ?? '')}: ${(built.stderr ?? '').slice(-3000)}`;
}

let mineBin = '';
function mine(): string {
  if (mineBin) return mineBin;
  const error = cargo(REPO, TARGET);
  if (error) throw Error(`BLOCKED: this checkout's release deep-show doesn't build: ${error}`);
  mineBin = join(TARGET, 'release', 'deep-show');
  return mineBin;
}

function git(...args: string[]): string {
  // deadline: a local git read
  const run = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', timeout: GIT_MS });
  if (run.status !== 0) throw Error(`BLOCKED: git ${args.join(' ')} failed: ${(run.stderr ?? '').trim()}`);
  return run.stdout.trim();
}
let baseRead: { sha: string; how: string } | undefined;
function mergeBase(): { sha: string; how: string } {
  if (baseRead) return baseRead;
  const head = git('rev-parse', 'HEAD');
  const base = git('merge-base', 'HEAD', 'origin/main');
  baseRead = base !== head ? { sha: base, how: 'git merge-base HEAD origin/main' } : { sha: git('rev-parse', 'HEAD^1'), how: 'HEAD^1, since HEAD is on origin/main' };
  console.log(`${ID} the merge base: ${baseRead.sha} (${baseRead.how})`);
  return baseRead;
}

let baseBuilt = '';
function baseBin(): string {
  if (baseBuilt) return baseBuilt;
  const { sha } = mergeBase();
  const root = join(TARGET, 'acceptance-2390', sha.slice(0, 12));
  rmSync(root, { recursive: true, force: true });
  baseRoots.push(root);
  const src = join(root, 'src');
  const target = join(root, 'target');
  mkdirSync(src, { recursive: true });
  mkdirSync(target, { recursive: true });
  // deadline: exporting the merge base's tree
  const unpacked = spawnSync('bash', ['-c', 'set -o pipefail; git -C "$1" archive --format=tar "$2" | tar -x -C "$3"', 'bash', REPO, sha, src], { encoding: 'utf8', timeout: GIT_MS });
  if (unpacked.status !== 0) throw Error(`BLOCKED: exporting the merge base ${sha} failed: ${(unpacked.stderr ?? '').slice(-1500)}`);
  // deadline: cloning this checkout's release target so the merge base reuses its registry crates
  const cloned = spawnSync('cp', ['-cR', join(TARGET, 'release'), join(target, 'release')], { encoding: 'utf8', timeout: GIT_MS });
  if (cloned.status !== 0) throw Error(`BLOCKED: cloning ${join(TARGET, 'release')} failed: ${(cloned.stderr ?? '').slice(-1500)}`);
  const error = cargo(src, target);
  if (error) throw Error(`BLOCKED: the merge base's release deep-show doesn't build: ${error}`);
  baseBuilt = join(target, 'release', 'deep-show');
  return baseBuilt;
}

const listed = (value: unknown): unknown[] => (Array.isArray(value) ? (value as unknown[]) : []);
const drawnCount = (replies: Json[]): number => replies.reduce((n, reply) => n + listed(reply['drawn']).length, 0);
function snapshotSize(reply: Json): [number, number] {
  const first = listed(reply['snapshots'])[0] as Json | undefined;
  const [w, h] = [first?.['w'], first?.['h']];
  expect([typeof w, typeof h], `the atlas cells reply carries its snapshot's size: ${shown(reply)}`).toEqual(['number', 'number']);
  return [w as number, h as number];
}
function cellsPage(): [number, number] {
  const { replies } = show(mine(), [CELLS_ASK]);
  const page = replies[0] ?? {};
  const drawn = listed(page['drawn']) as Json[];
  expect([page['outcome'] === 'refused', page['cells'], drawn.map((row) => row['index'])], `the first reply of atlas_cells on 300 cells: ${shown(page)}`)
    .toEqual([false, CELLS, Array.from({ length: PAGE }, (_, k) => k)]);
  return snapshotSize(page);
}

async function fitNow(): Promise<{ fit: boolean; why: string; fingerprint: unknown }> {
  const b = await benchmark();
  const fingerprint = b.fingerprint();
  const v = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint, loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => CORES * 1000) });
  return { fit: v.status === 'PASS', why: v.reason ?? v.status, fingerprint };
}

async function five(run: (k: number) => number): Promise<{ runs: number[]; loads: Load[]; idle: (number | null)[] }> {
  const b = await benchmark();
  const runs: number[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = os.loadavg()[0]!;
    const mark = b.idleMark();
    runs.push(run(k));
    idle.push(b.idleSince(mark));
    loads.push({ start, end: os.loadavg()[0]! });
  }
  return { runs, loads, idle };
}

async function decide(ctx: TestContext, name: string, limit: number, measured: { runs: number[]; loads: Load[]; idle: (number | null)[] }): Promise<void> {
  const b = await benchmark();
  const machine = await fitNow();
  const v = b.judgeLimit({ limit, runs: measured.runs, fingerprint: machine.fingerprint, loads: measured.loads, idle: measured.idle });
  const cores = measured.idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');
  const loads = measured.loads.map((l) => `${l.start.toFixed(1)}-${l.end.toFixed(1)}`).join(', ');
  const told = `${name}: five runs ${measured.runs.map((x) => x.toFixed(4)).join(', ')} against ${limit}, cores idle over each ${cores}, one-minute loads read (planted above the ${CORES} cores) ${loads}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(`${ID} ${told}`);
  expect(v.status, told).not.toBe('FAIL');
  if (v.status === 'PASS') return;
  const unloaded = measured.idle.every((c) => c !== null && c >= 1000);
  if (machine.fit && unloaded) expect(v.reason ?? '', `${told}: on a fit reference Mac with a core or more idle over every run the judge reads no run loaded`).not.toMatch(/loaded|a reading, not a budget result/);
  ctx.skip(`INCONCLUSIVE ${told}${machine.fit ? '' : `; the machine: ${machine.why}`}`);
}

describe(`${ID} budgets on the reference Mac, release deep-show, judged by judgeLimit on each run's idle cores`, () => {
  it(`${ID} a reply of 256 cells adds under 20 ms to a render-back snapshot of the same size`, async (ctx) => {
    const bin = mine();
    const size = cellsPage();
    const plain = show(bin, asks(plainAsk(size), CALLS));
    expect(plain.replies.every((r) => listed(r['snapshots']).length > 0),`each render-back with no mode at ${size.join(' x ')} gives a snapshot: ${shown(plain.replies[0])}`).toBe(true);
    const machine = await fitNow();
    if (!machine.fit) return ctx.skip(`INCONCLUSIVE not timed: a budget counts only on a fit reference Mac: ${machine.why}`);
    show(bin, asks(CELLS_ASK, CALLS));
    const measured = await five((k) => {
      const order = k % 2 === 0 ? ['cells', 'plain'] : ['plain', 'cells'];
      const ms: { [side: string]: number } = {};
      for (const side of order) ms[side] = show(bin, side === 'cells' ? asks(CELLS_ASK, CALLS) : asks(plainAsk(size), CALLS)).ms;
      return Math.max(0, (ms['cells']! - ms['plain']!) / CALLS);
    });
    await decide(ctx, `ms a 256-cell atlas_cells reply adds over a render-back of ${size.join(' x ')} px with no mode, ${CALLS} calls a side in one process each`, ADDED_LIMIT_MS, measured);
  // deadline: the release build of deep-show and twelve timed processes
  }, ADDED_TEST_MS);

  it(`${ID} a render-back with no mode gains no work against the merge base`, async (ctx) => {
    const bin = mine();
    const size = cellsPage();
    const plain = show(bin, asks(plainAsk(size), CALLS));
    expect(drawnCount(plain.replies), `${CALLS} render-backs with no mode list no atlas cells: ${shown(plain.replies[0])}`).toBe(0);
    const machine = await fitNow();
    if (!machine.fit) return ctx.skip(`INCONCLUSIVE not timed: a budget counts only on a fit reference Mac: ${machine.why}`);
    const base = baseBin();
    const then = show(base, asks(plainAsk(size), NO_WORK_CALLS));
    expect(then.replies.length, `the merge base's deep-show answers ${NO_WORK_CALLS} render-backs`).toBe(NO_WORK_CALLS);
    show(bin, asks(plainAsk(size), NO_WORK_CALLS));
    const measured = await five((k) => {
      const order = k % 2 === 0 ? [bin, base] : [base, bin];
      const ms = new Map<string, number>();
      for (const side of order) ms.set(side, show(side, asks(plainAsk(size), NO_WORK_CALLS)).ms);
      return ms.get(bin)! / ms.get(base)!;
    });
    await decide(ctx, `a run of ${NO_WORK_CALLS} render-backs with no mode at ${size.join(' x ')} px, this build's time over the merge base ${mergeBase().sha.slice(0, 12)}'s`, NO_WORK_LIMIT, measured);
  // deadline: the merge base's release build of deep-show and twelve timed processes
  }, NO_WORK_TEST_MS);
});
