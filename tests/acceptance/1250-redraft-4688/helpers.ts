import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
export const CORES = os.cpus().length;
export const PINNED_LOAD = 2 * CORES + 1;
Object.assign(os, { loadavg: (): number[] => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD] });
syncBuiltinESMExports();

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
export const SHOW_BIN = join(TARGET, 'release', 'deep-show');

export const FLICKS = 705_600_000;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const SIZE: [number, number] = [256, 192];
export const GIF_SCALE = 2;
export const DOC = `01JB1250${'0'.repeat(17)}1`;
export const PANEL = 'main';
export const PLAY_S = 40;
export const CLIP_S = 10;
export const CLIP_RATE = 30;
export const HOUR_STEPS = 60 * 60 * RATE;
export const MIB = 1024 * 1024;

export interface Load { start: number; end: number }
export interface IdleMark { at: number; ticks: unknown }
export interface Verdict { status: string; reason?: string; runs?: number[]; limit?: number; margin?: number }
export interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
export interface Bench {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
  references: Reference[];
}
export const bench = (): Promise<Bench> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Bench>;

export interface Reading { value: number; load: Load; idle: number | null; shown: string }
export async function timedRun(b: Bench, work: () => Promise<{ value: number; shown: string }>): Promise<Reading> {
  const start = os.loadavg()[0]!;
  const mark = b.idleMark();
  const { value, shown } = await work();
  const idle = b.idleSince(mark);
  const end = os.loadavg()[0]!;
  return { value, load: { start, end }, idle, shown };
}

export const UNLOADED: Load[] = [0, 1, 2, 3, 4].map(() => ({ start: 0, end: 0 }));
export const PINNED: Load[] = [0, 1, 2, 3, 4].map(() => ({ start: PINNED_LOAD, end: PINNED_LOAD }));
export function fitReference(b: Bench): Record<string, unknown> {
  const r = b.references[0]!;
  return { model: r.model, chip: r.chip, memoryBytes: r.memoryBytes, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: 'a reference build' };
}
export const shownReadings = (rs: Reading[], unit: string): string =>
  rs.map((r, k) => `run ${k + 1}: ${r.value.toFixed(unit === 'ms' ? 1 : 0)} ${unit} (${r.shown}), ${r.idle === null ? 'idle unread' : `${(r.idle / 1000).toFixed(2)} cores idle`}, 1-minute load ${r.load.start.toFixed(1)} to ${r.load.end.toFixed(1)}`).join('; ');

const made: string[] = [];
export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1250r-'));
  made.push(dir);
  return dir;
}
afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

let built = '';
export function releaseShow(): string {
  if (built) return built;
  const r = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: 900_000 }); // deadline: one release build of deep-show; a lane builds it before the file runs, so this is cargo finding it fresh
  if (r.status !== 0) throw Error(`BLOCKED: cargo build --locked --release -p deep-show --bin deep-show failed: ${(r.error?.message ?? '')}${(r.stderr ?? '').slice(-3000)}`);
  built = SHOW_BIN;
  return built;
}
beforeAll(() => { releaseShow(); }, 960_000); // deadline: the release build above, with a minute to spare

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
function put(evidence: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'The #1250 budget fixture.' };
const LOOK_ID = 'pixel-1250';
export const PALETTE_ROLES = ['ground', 'ink', 'muted', 'accent'];

function indexedLook(): Buffer {
  const clean = JSON.parse(readFileSync(join(REPO, 'crates/deep-canvas-marks/looks/clean.json'), 'utf8')) as JsonObject;
  const look: JsonObject = {
    ...clean, id: LOOK_ID, description: 'The #1250 budget fixture\'s look: the clean look\'s roles drawn on a 256 x 192 indexed basis.',
    basis: { indexed: { size: [...SIZE], scale: 1, palette: [...PALETTE_ROLES], tables: {}, protected: [], snap: 'integer' } },
    finish: [],
  };
  return Buffer.from(JSON.stringify(look));
}

export interface Fixture { evidence: string; document: JsonObject }
export function fixture(): Fixture {
  const evidence = tempDir();
  const program = put(evidence, readFileSync(join(REPO, 'crates/deep-show/gallery/marks2d_01_paddle.wasm')));
  const look = put(evidence, indexedLook());
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [160, 120, 0], view_width: 320 } },
    { id: 'stage', kind: 'rect@1', name: 'Stage', order: 'a01', params: { box: [0, 0, 320, 180], paint: { fill: { role: 'muted' } } } },
    { id: 'paddle', kind: 'rect@1', name: 'Paddle', order: 'a1', params: { box: [-24, 160, 48, 8], paint: { fill: { role: 'accent' } } } },
    { id: 'star', kind: 'star@1', name: 'Star', order: 'a2', params: { center: [0, 0], points: 5, outer_r: 8, inner_r: 4, paint: { fill: { role: 'ink' } } } },
    {
      id: 'game', kind: 'logic@1', name: 'Game', order: 'a9',
      params: { program, step_rate: RATE, reads: ['steer'], writes: { x: { type: 'f64' }, star_x: { type: 'f64' }, star_y: { type: 'f64' }, caught: { type: 'i32' }, won: { type: 'i32' } } },
    },
  ];
  const document: JsonObject = {
    format: 1, profile: 'figure', title: 'Paddle on a pixel look', description: 'The #1250 budget fixture: the gallery paddle game on a 256 x 192 indexed look at 60 steps a second.',
    size: [...SIZE], seed: 1250, camera: 'cam', look: { asset: `${LOOK_ID}@1`, theme: 'light' },
    transport: { span: '60s', frame_rate: [RATE, 1] },
    requires: { modules: { input: '^1', logic: '^1', marks2d: '^1' } },
    controls: { steer: { kind: 'slider', class: 'document', label: 'Steer', role: 'slider', range: [20, 300], default: 160, increment: 4 } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    drivers: {
      paddle_x: { target: 'items/paddle/at/pos/0', expr: 'x', vars: { x: 'game.x' } },
      star_x: { target: 'items/star/at/pos/0', expr: 'x', vars: { x: 'game.star_x' } },
      star_y: { target: 'items/star/at/pos/1', expr: 'y', vars: { y: 'game.star_y' } },
    },
    assets: { game_program: { sha256: program, license: LICENSE }, [LOOK_ID]: { sha256: look, license: LICENSE } },
  };
  return { evidence, document };
}

export const steerAt = (k: number): number => 160 + Math.round(120 * Math.sin((2 * Math.PI * k) / 240));
export const scriptedTrack = (steps: number): JsonObject[] =>
  Array.from({ length: steps }, (_, k) => ({ t: k * STEP, control: 'steer', value: steerAt(k), writer: 'you', player: 1 }));

export const KEY: JsonObject = { type: 'key', key: 'c', mods: ['cmd', 'shift'] };
export function scenario(fx: Fixture, state: string, calls: JsonObject[]): JsonObject {
  return {
    evidence: fx.evidence, state,
    sessions: { s1: { thread: 'thread-1250', name: 'Player', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { [PANEL]: { rect: [0, 0, 640, 480] } },
    docs: { [DOC]: { panel: PANEL } },
    clock: { refresh_hz: 120, lead: 1_411_200, check: 352_800 },
    calls,
  };
}
export const present = (fx: Fixture): JsonObject => ({ call: 'deep_show', session: 's1', doc: DOC, document: fx.document, at: 0 });
export const loadTrack = (entries: JsonObject[]): JsonObject => ({ call: 'track', doc: DOC, load: entries, at: 0 });
export const pressKey = (at: number): JsonObject => ({ call: 'input', panel: PANEL, event: KEY, at });
export const readCards = (at: number): JsonObject => ({ call: 'clips', panel: PANEL, at });

export interface Answer { reply: JsonObject; ms: number }
export class Show {
  private readonly child: ChildProcessWithoutNullStreams;
  private buffer = '';
  private readonly lines: string[] = [];
  private waiting: ((line: string | null) => void) | null = null;
  private err = '';
  private ended = false;
  constructor(bin: string) {
    this.child = spawn(bin, ['run'], { cwd: REPO });
    this.child.stdout.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        this.lines.push(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
      }
      this.wake();
    });
    this.child.stderr.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
    this.child.on('exit', () => { this.ended = true; this.wake(); });
  }
  private wake(): void {
    if (!this.waiting) return;
    const line = this.lines.shift();
    if (line !== undefined) { const w = this.waiting; this.waiting = null; w(line); } else if (this.ended) { const w = this.waiting; this.waiting = null; w(null); }
  }
  ask(line: JsonObject): Promise<Answer> {
    return new Promise((done, fail) => {
      const started = performance.now();
      const timer = setTimeout(() => { this.waiting = null; fail(Error(`BLOCKED: deep-show run gave no answer within 300 s; stderr ${this.err}`)); }, 300_000); // deadline: one scenario line; the slowest here loads an hour of track
      this.waiting = (text) => {
        clearTimeout(timer);
        const ms = performance.now() - started;
        if (text === null) { fail(Error(`BLOCKED: deep-show run ended before it answered; stderr ${this.err}`)); return; }
        try { done({ reply: JSON.parse(text) as JsonObject, ms }); } catch { fail(Error(`BLOCKED: deep-show answered a line that isn't JSON: ${text.slice(0, 500)}`)); }
      };
      this.child.stdin.write(`${JSON.stringify(line)}\n`);
      this.wake();
    });
  }
  close(): Promise<void> {
    return new Promise((done) => {
      if (this.ended) { done(); return; }
      const kill = setTimeout(() => this.child.kill('SIGKILL'), 30_000); // deadline: deep-show run exits once its input ends; a process still up by then is ended by its PID
      this.child.on('exit', () => { clearTimeout(kill); done(); });
      this.child.stdin.end();
    });
  }
}

export const shown = (v: unknown): string => JSON.stringify(v ?? null, (_, x: unknown) => (Array.isArray(x) && x.length > 8 ? `[${x.length} items]` : x)).slice(0, 1500);
export const repliesOf = (answer: JsonObject): JsonObject[] => (Array.isArray(answer['replies']) ? answer['replies'] as JsonObject[] : []);

export interface Gif { width: number; height: number; frames: number }
export function readGif(bytes: Buffer): Gif | string {
  if (bytes.length < 13 || bytes.subarray(0, 6).toString('latin1') !== 'GIF89a') return `not a GIF89a file (${bytes.subarray(0, 6).toString('latin1')})`;
  const width = bytes.readUInt16LE(6);
  const height = bytes.readUInt16LE(8);
  let at = 13;
  if (bytes[10]! & 0x80) at += 3 * (1 << ((bytes[10]! & 7) + 1));
  const blocks = (): void => {
    while (at < bytes.length && bytes[at] !== 0) at += bytes[at]! + 1;
    at += 1;
  };
  let frames = 0;
  while (at < bytes.length) {
    const kind = bytes[at];
    if (kind === 0x3b) return { width, height, frames };
    if (kind === 0x21) { at += 2; blocks(); continue; }
    if (kind !== 0x2c) return `an unknown block 0x${(kind ?? 0).toString(16)} at byte ${at}`;
    const packed = bytes[at + 9]!;
    at += 10;
    if (packed & 0x80) at += 3 * (1 << ((packed & 7) + 1));
    at += 1;
    blocks();
    frames += 1;
  }
  return `no trailer after ${frames} frames`;
}
