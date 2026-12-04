import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export const ID = '#177.707c9022';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CORES = os.cpus().length;
export const PINNED_LOAD = CORES * 2 + 1;

Object.defineProperty(os, 'loadavg', { value: () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD], configurable: true, writable: true });
syncBuiltinESMExports();

export type Obj = { [key: string]: unknown };
export type Load = { start: number; end: number };
export type Verdict = { status: string; reason?: string; runs: number[]; limit: number; margin?: number };
type Bench = {
  fingerprint(): Obj;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(o: { limit: number; runs: number[]; fingerprint: Obj; loads: Load[]; idle: (number | null)[] }): Verdict;
};

let benchModule: Bench | undefined;
export async function bench(): Promise<Bench> {
  benchModule ??= (await import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href)) as Bench;
  return benchModule;
}

const made: string[] = [];
export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(os.tmpdir(), prefix));
  made.push(dir);
  return dir;
}
afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export const APP_BUILD = ['build', '--locked', '--release', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'hdr-fixture'];
let appBinary = '';
let buildError = 'not built';
export function useApp(): () => string {
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    const r = spawnSync(process.execPath, [join(REPO, 'scripts/throttle.mjs'), 'build', '--', 'cargo', ...APP_BUILD], {
      cwd: REPO,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      // deadline: one release build of deep-app, queued behind the machine's build slot
      timeout: 900_000,
    });
    const built = join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'release/deep-app');
    if (r.status !== 0 || !existsSync(built)) {
      buildError = `cargo ${APP_BUILD.join(' ')} failed (${r.status ?? r.signal}): ${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking waiting|Finished/.test(l)).join('\n').slice(-3000)}`;
      return;
    }
    const dir = tempDir('deep-177r-bin-');
    appBinary = join(dir, 'deep-app');
    copyFileSync(built, appBinary);
    buildError = '';
  // deadline: the build above, with room for the throttle's queue
  }, 1_000_000);
  return () => {
    expect(buildError, `deep-app builds: cargo ${APP_BUILD.join(' ')}`).toBe('');
    return appBinary;
  };
}

const STATUS: Obj = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: Obj = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const FONTS: Obj = {
  body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
};

export function look(id: string, toneMap: string): Obj {
  return {
    id, format: 1, basis: 'physical', license: 'Apache-2.0', description: `The #177 redraft look ${id}.`,
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', white: '#ffffff' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', flare: 'white' },
    themes: { light: {}, dark: {} }, fonts: FONTS,
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    tone_map: toneMap, exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
  };
}

type V3 = [number, number, number];
const material = (params: Obj): Obj => ({ kind: 'material@1', params });
const box = (size: V3, pos: V3, mat: string): Obj => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });

export function sceneDoc(id: string): Obj {
  const items: Record<string, Obj> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 1, 6], target: [0, 0.5, 0], fov: 50, near: 0.1, far: 500 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0.02, 0.02, 0.02], ambient_low: [0.01, 0.01, 0.01] } },
    glow: material({ base_color: [0, 0, 0, 1], emission: [1, 1, 1], emission_strength: 8, roughness: 1 }),
    grey: material({ base_color: [0.18, 0.18, 0.18, 1], roughness: 0.6 }),
    floor: box([12, 0.1, 12], [0, -0.05, 0], 'grey'),
    block: box([1.2, 1.2, 1.2], [-1.6, 0.6, 0], 'grey'),
    lamp: box([1.4, 1.4, 0.2], [0.8, 1.2, 0.5], 'glow'),
  };
  const withIds: Obj = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #177 redraft fixture.`, size: [800, 500], camera: 'cam', seed: 177,
    transport: { span: '10s' }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}

export interface Scenario {
  look: Obj;
  doc: Obj;
  window: [number, number];
  hdr: 'auto' | 'off';
  frames: number;
  posts?: { frame: number; headroom: number }[];
  readPeak?: boolean;
}
export interface Row { frame: number; state: string; headroom: number; cpu_ms: number; gpu_ms: number; size: [number, number]; peak?: number }
export interface Report { scale: number; potential: number; rows: Row[]; reads: number; posts: number }
export type Ran = { report: Report } | { inconclusive: string };

export function runApp(bin: string, sc: Scenario): Ran {
  const dir = tempDir('deep-177r-run-');
  const out = join(dir, 'out');
  mkdirSync(out);
  const docFile = join(dir, 'doc.json');
  writeFileSync(docFile, JSON.stringify(sc.doc));
  const file = join(dir, 'scenario.json');
  writeFileSync(file, JSON.stringify({
    format: 'hdr-fixture@1', out, doc: docFile, look: sc.look, window: sc.window, page: [240, 240, 240],
    view: [0, 0, sc.window[0], sc.window[1]], hdr: sc.hdr, frames: sc.frames, posts: sc.posts ?? [],
    captures: false, read_peak: sc.readPeak === true,
  }));
  const env = { ...process.env };
  delete env['DEEP_HDR_PLANT'];
  const r = spawnSync(bin, ['--hdr', file], {
    cwd: REPO, env, encoding: 'utf8', killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024,
    // deadline: one window of a few hundred frames; the fixture itself quits after 20 s without a frame
    timeout: 180_000,
  });
  rmSync(dir, { recursive: true, force: true });
  if (r.status === 3) return { inconclusive: `deep-app --hdr got no frames: ${(r.stderr ?? '').trim().slice(-300)}` };
  expect(r.status, `deep-app --hdr exits 0 (${r.signal ?? 'no signal'}): ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const line = (r.stdout ?? '').split('\n').reverse().map((l) => { try { return JSON.parse(l) as unknown; } catch { return null; } })
    .find((v): v is Obj => typeof v === 'object' && v !== null && (v as Obj)['hdr'] === 177);
  expect(line, `deep-app --hdr prints its report line: ${(r.stdout ?? '').slice(-800)}`).toBeDefined();
  const display = (line!['display'] ?? {}) as Obj;
  return {
    report: {
      scale: Number(line!['scale']),
      potential: Number(display['potential_headroom']),
      rows: (line!['frames'] ?? []) as Row[],
      reads: Number(line!['headroom_reads']),
      posts: Number(line!['display_posts']),
    },
  };
}

export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export interface Timed<T> { value: T; load: Load; idle: number | null; ms: number }
export async function timedRun<T>(work: () => T): Promise<Timed<T>> {
  const b = await bench();
  const start = os.loadavg()[0]!;
  const mark = b.idleMark();
  const t0 = performance.now();
  const value = work();
  const ms = performance.now() - t0;
  const idle = b.idleSince(mark);
  return { value, load: { start, end: os.loadavg()[0]! }, idle, ms };
}

export async function machineFit(): Promise<{ fit: boolean; why: string; fingerprint: Obj }> {
  const b = await bench();
  const fingerprint = b.fingerprint();
  const probe = b.judgeLimit({
    limit: 1, runs: [0, 0, 0, 0, 0], fingerprint,
    loads: Array.from({ length: 5 }, () => ({ start: 0, end: 0 })),
    idle: Array.from({ length: 5 }, () => CORES * 1000),
  });
  return { fit: probe.status === 'PASS', why: probe.reason ?? probe.status, fingerprint };
}

export async function judge(limit: number, runs: Timed<number>[], fingerprint: Obj): Promise<{ verdict: Verdict; idleOk: boolean; shown: string }> {
  const b = await bench();
  const verdict = b.judgeLimit({ limit, runs: runs.map((r) => r.value), fingerprint, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
  const idleOk = runs.every((r) => r.idle !== null && r.idle >= 1000);
  const shown = runs.map((r, k) => `run ${k + 1}: ${r.value.toFixed(4)} (idle ${r.idle ?? 'unread'} thousandths over ${r.ms.toFixed(0)} ms, load ${r.load.start}/${r.load.end})`).join('; ');
  return { verdict, idleOk, shown };
}
