import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, type TestContext } from 'vitest';

const os = createRequire(import.meta.url)('node:os') as { cpus: () => unknown[]; loadavg: () => number[] };
export const CORES = os.cpus().length;
export const PINNED_LOAD = CORES + 8;
os.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

export const ID = '#173.f5914d9c';
const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const RUNS = 5;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
export function obj(v: Json | undefined, what: string): JsonObject {
  expect(typeof v === 'object' && v !== null && !Array.isArray(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: Json | undefined, what: string): Json[] {
  expect(Array.isArray(v), `${what} is a list, got ${shown(v)}`).toBe(true);
  return v as Json[];
}
export function num(v: Json | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${shown(v)}`).toBe(true);
  return v as number;
}
export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

interface Bench {
  fingerprint: () => Record<string, unknown>;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: Record<string, unknown>) => { status: string; reason?: string };
}
const BENCH = join(REPO, 'scripts', 'benchmark.mjs');
let loaded: Bench | undefined;
async function bench(): Promise<Bench> {
  loaded ??= (await import(BENCH)) as Bench;
  return loaded;
}
let machine: Record<string, unknown> | undefined;

export const onMac = (): boolean => process.platform === 'darwin';
export function skipOffMac(ctx: TestContext): void {
  if (!onMac()) ctx.skip(`INCONCLUSIVE: the GPU layer draws these frames on macOS's Metal device, and every budget counts only on a reference Mac; this is ${process.platform}`);
}

export function useGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    if (!onMac()) return;
    dir = mkdtempSync(join(tmpdir(), 'deep-173r-bin-'));
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const built = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-gpu'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (built.error) error = `cargo could not run: ${built.error.message}`;
    else if (built.status !== 0) error = `cargo build --locked --bin deep-gpu failed:\n${(built.stderr ?? '').slice(-4000)}`;
    else copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  },
  // deadline: a cold build of deep-gpu and its GPU stack; the lane's 20-minute cap stays the bound
  900_000);
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  return () => {
    expect(error, 'deep-gpu builds from this checkout').toBe('');
    return join(dir, 'deep-gpu');
  };
}

export function useDir(): () => string {
  const made: string[] = [];
  afterAll(() => {
    for (const d of made) rmSync(d, { recursive: true, force: true });
  });
  return () => {
    const d = mkdtempSync(join(tmpdir(), 'deep-173r-'));
    made.push(d);
    return d;
  };
}

export function writeJson(dir: string, name: string, value: Json): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO,
    input: `${JSON.stringify({ out, calls })}\n`,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024,
    killSignal: 'SIGKILL',
    // deadline: turns a hung deep-gpu into a failure; one run draws a few hundred frames in seconds
    timeout: 600_000,
  });
  expect(r.error, `deep-gpu run finished: ${r.error?.message ?? ''}`).toBeUndefined();
  expect(r.status, `deep-gpu run exited 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `deep-gpu run answers one line: ${(r.stdout ?? '').slice(0, 1500)}`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as Json, 'the answer');
  expect(answer['ok'], `deep-gpu run took the calls: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'replies').map((x, i) => obj(x, `replies[${i}]`));
  expect(replies.length, 'one reply per call').toBe(calls.length);
  for (const [i, reply] of replies.entries()) expect(reply['code'], `call ${i} (${String(calls[i]!['call'])}) was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return replies;
}

export interface Timed<T> { result: T; idle: number | null; load: { start: number; end: number } }

export async function timedRuns<T>(once: () => T): Promise<Timed<T>[]> {
  const b = await bench();
  const all: Timed<T>[] = [];
  for (let k = 0; k <= RUNS; k++) {
    const start = os.loadavg()[0]!;
    const mark = b.idleMark();
    const result = once();
    const idle = b.idleSince(mark);
    all.push({ result, idle, load: { start, end: os.loadavg()[0]! } });
  }
  return all.slice(1);
}

export async function decide(ctx: TestContext, what: string, limit: number, unit: string, runs: number[], timed: Timed<unknown>[]): Promise<void> {
  const b = await bench();
  machine ??= b.fingerprint();
  const loads = timed.map((t) => t.load);
  const idle = timed.map((t) => t.idle);
  const verdict = b.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const line = `${ID} ${what}: runs ${runs.map((r) => r.toFixed(3)).join(', ')} ${unit} against ${limit} ${unit}; cores idle over each run ${idle.map((i) => (i === null ? 'unread' : (i / 1000).toFixed(2))).join(', ')}; one-minute load read ${loads.map((l) => `${l.start}/${l.end}`).join(', ')} on ${CORES} cores; ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(line);
  const fit = b.judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => CORES * 1000) });
  const spare = idle.every((i) => typeof i === 'number' && i >= 1000);
  if (fit.status === 'PASS' && spare) {
    const read = b.judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads, idle });
    expect(read.status, `a fit reference Mac whose every run left a core or more idle is judged, whatever the one-minute load reads: five readings of 0 against 1 under this run's loads and idle cores read ${read.status}${read.reason ? ` (${read.reason})` : ''}; ${line}`).toBe('PASS');
  }
  expect(verdict.status, `FAIL ${line}`).not.toBe('FAIL');
  expect(verdict.status, `BLOCKED ${line}`).not.toBe('BLOCKED');
  if (verdict.status === 'PASS') return;
  ctx.skip(`INCONCLUSIVE ${line}`);
}

export const LOOK: JsonObject = {
  id: 'look-173-redraft', format: 1, basis: 'physical', license: 'Apache-2.0',
  description: 'The #173 budget look: flat roles, tone map none at the exposure whose scale is 1, no finish.',
  palette: { white: '#ffffff', graphite: '#1b1d22', slate: '#8b8f97', black: '#000000', lagoon: '#1aa3c8', orange: '#ff8000' },
  roles: { ground: 'black', ink: 'graphite', muted: 'slate', accent: 'lagoon', warm: 'orange', line: 'white' },
  themes: { light: {}, dark: {} },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' },
  legend: 'auto',
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none',
  exposure: -Math.log2(1.2),
  finish: [],
  deband: 'none',
};

export const DISPLAY: [number, number] = [1920, 1080];

export function boxesDoc(title: string, moving: boolean): JsonObject {
  const items: JsonObject = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', target: [0, 1, 0], orbit: { azimuth: 30, elevation: 25, distance: 14 }, fov: 40 } },
  };
  for (let i = 0; i < 48; i++) {
    items[`box-${i}`] = {
      id: `box-${i}`, kind: 'mark.box@1', name: `Box ${i}`, order: `b${String(i).padStart(4, '0')}`,
      params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: [(i % 8) * 1.5 - 5, 0.5, Math.floor(i / 8) * 1.5 - 5] },
    };
  }
  const doc: JsonObject = {
    format: 1, profile: 'scene', title, description: `${title}: a #173 budget fixture.`, size: DISPLAY, camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, transport: { span: '60s' }, items,
  };
  if (moving) doc['channels'] = { orbit: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 30, interp: 'linear' }, k1: { t: '60s', value: 390, interp: 'linear' } } } };
  return doc;
}

export function liveCall(doc: string, history: JsonObject | null, frames: number, report: string[]): JsonObject {
  return {
    call: 'live',
    look: history ? { ...LOOK, history } : LOOK,
    sessions: [{ session: 's-0', writer: 'agent:budget-173', doc }],
    frames,
    fps: 60,
    report,
  };
}

export interface View { drawn: boolean; history: number; scale: number; upscale: string; rung: string }
export function viewOf(frame: JsonObject, what: string): View {
  const views = arr(frame['views'], `${what}: views`).map((v, i) => obj(v, `${what}: views[${i}]`));
  expect(views.length, `${what}: one view`).toBe(1);
  const v = views[0]!;
  return {
    drawn: v['drawn'] === true,
    history: num(v['history_frames'], `${what}: history_frames`),
    scale: num(v['internal_scale'], `${what}: internal_scale`),
    upscale: String(v['upscale']),
    rung: String(v['rung']),
  };
}
export const passNames = (frame: JsonObject): string[] =>
  (Array.isArray(frame['passes']) ? frame['passes'] : []).map((p) => String((p as JsonObject)['name']));
