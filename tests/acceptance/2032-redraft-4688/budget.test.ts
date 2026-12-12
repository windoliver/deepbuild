import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';

const ID = 'AC8 #2032.1a4ae9f6';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const kernel = createRequire(import.meta.url)('node:os') as { cpus(): unknown[]; loadavg(): number[] };
const CORES = kernel.cpus().length;
const PINNED = 2 * CORES + 1;
Object.defineProperty(kernel, 'loadavg', { value: (): number[] => [PINNED, PINNED, PINNED], configurable: true, writable: true });
syncBuiltinESMExports();

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };
interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string; margin?: number }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}

const W = 1920;
const H = 1080;
const LIMIT_MS = 2;
const FRAMES = 120;
const FPS = 60;
const RUNS = 5;
const CORNERS = 64;
const OUTLINES = 64;
const ROLES = ['ground', 'accent', 'focus'];
const LOOK = 'clean';

const eighth = (v: number): number => Math.round(v * 8) / 8;
const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);

function outline(k: number): [number, number][] {
  const [cx, cy] = [120 + 240 * (k % 8), 67.5 + 135 * Math.floor(k / 8)];
  return Array.from({ length: CORNERS }, (_, i): [number, number] => {
    const a = (2 * Math.PI * i) / CORNERS;
    const r = 34 + 10 * Math.cos(5 * a + k);
    return [eighth(cx + r * Math.cos(a)), eighth(cy + r * Math.sin(a))];
  });
}
const POLYS = Array.from({ length: OUTLINES }, (_, k) => outline(k));
const pathOf = (poly: [number, number][]): string => `${poly.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' ')} Z`;

const POINTS: Obj[] = Array.from({ length: 15 }, (_, k): Obj => ({
  at: [240 + 480 * (k % 4), 135 + 270 * Math.floor(k / 4)], color: ROLES[k % ROLES.length]!, energy: 0.4, range: 420,
}));
const SUN: Obj = { kind: 'sun', angle: 30, color: 'ground', energy: 0.3 };
const LIGHTS: Obj[] = [...POINTS, SUN];

const item = (id: string, kind: string, order: string, params: Obj, extra: Obj = {}): Obj => ({ id, kind, layer: 'main', name: id, order, params, ...extra });

function scene(id: string, lit: boolean, occlude: boolean): Obj {
  const items: Obj[] = [
    item('lamps', 'group@1', 'a0', lit ? { light: { ambient: 0.25, lights: LIGHTS } } : {}),
    item('floor', 'rect@1', 'a1', { box: [0, 0, W, H], paint: { fill: { role: 'ground' } } }, { parent: 'lamps' }),
    ...POLYS.map((p, k) => item(`wall-${String(k).padStart(2, '0')}`, 'path@1', `b${String(k).padStart(2, '0')}`,
      { d: pathOf(p), paint: { fill: { role: 'focus' } }, ...(occlude ? { occlude: true } : {}) }, { parent: 'lamps' })),
    item('tick', 'rect@1', 'c0', { box: [0, 0, 8, 8], paint: { fill: { role: 'accent' } } }),
  ];
  return {
    format: 1, id, profile: 'figure', title: `Shadows ${id}`, description: `An acceptance document for shadows in a lit group: ${id}.`, size: [W, H],
    budget: { class: 'figure' }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    transport: { span: '2s' },
    channels: { 'tick-x': { target: 'items/tick/params/box/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '2s', value: W - 20, interp: 'linear' } } } },
  };
}
const SHADOWED = scene('shadow-budget', true, true);
const UNLIT = scene('shadow-budget-unlit', false, false);
const UNSHADOWED = scene('shadow-budget-unshadowed', true, false);

const COUNTS = {
  size: [W, H],
  lights: LIGHTS.length,
  suns: LIGHTS.filter((l) => l['kind'] === 'sun').length,
  occluding: Object.values(SHADOWED['items'] as Obj).filter((i) => ((i as Obj)['params'] as Obj)['occlude'] === true).length,
  segments: POLYS.reduce((sum, p) => sum + p.length, 0),
};

let bin = '';
let binDir = '';
let buildError = '';
beforeAll(() => {
  if (process.platform !== 'darwin') return;
  const args = ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
  const built = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, RUSTC_WRAPPER: '' } });
  if (built.error || built.status !== 0) {
    buildError = `cargo ${args.join(' ')} failed: ${built.error?.message ?? ''}${(built.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
    return;
  }
  binDir = mkdtempSync(join(tmpdir(), 'deep-2032-4688-bin-'));
  bin = join(binDir, 'deep-gpu');
  copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'release', 'deep-gpu'), bin);
  // deadline: a cold release build of deep-gpu-layer on a reference Mac takes minutes; the folder stays under the lane's 20-minute cap
}, 900_000);
afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); });

interface Frame { gpuMs: number; hash: string }
type Skip = (why: string) => never;

function play(docs: Obj[], skip: Skip): Frame[][] {
  const out = mkdtempSync(join(tmpdir(), 'deep-2032-4688-out-'));
  try {
    const calls = docs.map((doc) => ({ call: 'film2d', doc, look: LOOK, fps: FPS, from: 0, frames: FRAMES, hash: true }));
    const run = spawnSync(bin, ['run'], {
      cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
      // deadline: one release deep-gpu process plays at most three 120-frame films; ten minutes bounds a hung process
      timeout: 600_000,
    });
    if (run.error) throw Error(`deep-gpu run: ${run.error.message}`);
    const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
    const answer = (lines.length === 1 ? JSON.parse(lines[0]!) : null) as Obj | null;
    if (answer?.['code'] === 'unsupported_platform') skip('deep-gpu reports unsupported_platform: the GPU layer draws on macOS\'s Metal device');
    expect([run.status, lines.length, answer?.['ok']], `deep-gpu run exits 0 with one answer that is ok: ${(run.stdout ?? '').slice(0, 1500)} ${(run.stderr ?? '').slice(-3000)}`).toEqual([0, 1, true]);
    const replies = answer!['replies'];
    expect(Array.isArray(replies) && replies.length === docs.length, `one reply per film: ${shown(replies)}`).toBe(true);
    return (replies as Obj[]).map((reply, i) => {
      const what = `film2d of ${String(docs[i]!['id'])}`;
      if (reply['code'] === 'unsupported_platform') skip(`${what} reports unsupported_platform`);
      expect(reply['code'], `${what} is drawn, not refused: ${shown(reply)}`).toBeUndefined();
      const rows = reply['frames'];
      expect(Array.isArray(rows) && rows.length === FRAMES, `${what}: one row per frame, ${FRAMES} frames`).toBe(true);
      return (rows as Obj[]).map((row, n) => {
        expect([typeof row['gpu_ms'], typeof row['pixel_hash']], `${what}: frame ${n} gives gpu_ms and pixel_hash: ${shown(row)}`).toEqual(['number', 'string']);
        return { gpuMs: row['gpu_ms'] as number, hash: row['pixel_hash'] as string };
      });
    });
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

interface Run { cost: number; shadowed: number; unlit: number; idle: number | null; load: Load }

function timed(b: Benchmark, k: number, skip: Skip): Run {
  const flip = k % 2 === 1;
  const start = kernel.loadavg()[0] ?? Number.NaN;
  const mark = b.idleMark();
  const films = play(flip ? [UNLIT, SHADOWED] : [SHADOWED, UNLIT], skip);
  const idle = b.idleSince(mark);
  const end = kernel.loadavg()[0] ?? Number.NaN;
  const [shadowedFilm, unlitFilm] = flip ? [films[1]!, films[0]!] : [films[0]!, films[1]!];
  expect(shadowedFilm[0]!.hash, `run ${k + 1}: the shadowed scene's first frame is not the unlit scene's`).not.toBe(unlitFilm[0]!.hash);
  const shadowed = median(shadowedFilm.map((f) => f.gpuMs));
  const unlit = median(unlitFilm.map((f) => f.gpuMs));
  return { cost: Math.max(0, shadowed - unlit), shadowed, unlit, idle, load: { start, end } };
}

describe(`${ID} the budget of 16 lights and 4,096 occluder segments at 1920 × 1080`, () => {
  it(`${ID} 16 lights and 4,096 occluder segments at 1920 × 1080 cost under 2 ms of GPU time a frame, on the reference Mac, judged on each run's idle cores`, async (ctx: TestContext) => {
    const skip: Skip = (why) => {
      console.log(`${ID} INCONCLUSIVE: ${why}`);
      ctx.skip(`INCONCLUSIVE: ${why}`);
      throw Error(`INCONCLUSIVE: ${why}`);
    };
    expect(COUNTS, 'the scene: 1920 × 1080, 16 lights of which one is a sun, 64 occluding outlines of 64 segments each').toEqual({ size: [1920, 1080], lights: 16, suns: 1, occluding: 64, segments: 4096 });
    if (process.platform !== 'darwin') skip(`the GPU layer draws on macOS's Metal device; this is ${process.platform}`);
    expect(buildError, 'the release deep-gpu builds').toBe('');
    const b = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

    const [shadowedFilm, unlitFilm, unshadowedFilm] = play([SHADOWED, UNLIT, UNSHADOWED], skip);
    const warm = `warm-up: shadowed ${median(shadowedFilm!.map((f) => f.gpuMs)).toFixed(3)} ms, unlit ${median(unlitFilm!.map((f) => f.gpuMs)).toFixed(3)} ms, lit without occluders ${median(unshadowedFilm!.map((f) => f.gpuMs)).toFixed(3)} ms a frame (medians of ${FRAMES} frames)`;
    console.log(`${ID} ${warm}`);
    expect(shadowedFilm![0]!.hash, 'the lights draw: the shadowed scene\'s first frame is not the unlit scene\'s').not.toBe(unlitFilm![0]!.hash);
    expect(shadowedFilm![0]!.hash, 'the occluders cast shadows: the shadowed scene\'s first frame is not the same lights\' with occlude off').not.toBe(unshadowedFilm![0]!.hash);

    const runs = Array.from({ length: RUNS }, (_, k) => timed(b, k, skip));
    const machine = b.fingerprint();
    const costs = runs.map((r) => r.cost);
    const loads = runs.map((r) => r.load);
    const idle = runs.map((r) => r.idle);
    const verdict = b.judgeLimit({ limit: LIMIT_MS, runs: costs, fingerprint: machine, loads, idle });
    const control = b.judgeLimit({ limit: LIMIT_MS, runs: costs, fingerprint: machine, loads: loads.map(() => ({ start: 0, end: 0 })), idle });
    const told = `the lights' and occluders' GPU ms a frame: ${runs.map((r) => `${r.cost.toFixed(3)} (${r.shadowed.toFixed(3)} − ${r.unlit.toFixed(3)})`).join(', ')} against ${LIMIT_MS}; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute load pinned at ${PINNED} on ${CORES} cores; on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}; the same runs beside a load of 0: ${control.status}${control.reason ? ` (${control.reason})` : ''}`;
    console.log(`${ID} ${told}`);
    expect(verdict.status, `FAIL ${told}`).not.toBe('FAIL');
    if (verdict.status === 'PASS') return;
    if (control.status !== 'INCONCLUSIVE') expect(verdict.status, `the judge read the one-minute load: on a fit reference Mac with every run's idle cores at one or more, the five runs read ${control.status} beside a load of 0 and ${verdict.status} beside the pinned load; ${told}`).toBe(control.status);
    skip(told);
    // deadline: the warm-up and five runs are six deep-gpu processes of two or three 2 s films each, about a minute on a reference Mac
  }, 480_000);
});
