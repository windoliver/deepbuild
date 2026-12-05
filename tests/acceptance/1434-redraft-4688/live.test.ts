import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';

const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CORES = os.cpus().length;
const PINNED = CORES + 8;
Object.defineProperty(os, 'loadavg', { value: (): number[] => [PINNED, PINNED, PINNED], writable: true, configurable: true });
syncBuiltinESMExports();

interface IdleMark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Judged;
}
type Obj = Record<string, unknown>;

const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

const RUNS = 5;
const FRAMES = 90;
const SKIPPED = 10;
const BUILD = ['build', '--locked', '--release', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'chrome-fixture'];
const GROUND: [number, number, number] = [236, 238, 242];
const GRADIENT = { gradient: [[40, 90, 200], [220, 120, 60]] };

const dir = mkdtempSync(join(os.tmpdir(), 'deep-1434-4688-'));
const app = join(dir, 'deep-app');
let built = 'not built: the live window runs on macOS only';
let written = 0;

beforeAll(
  () => {
    if (process.platform !== 'darwin') return;
    const r = spawnSync('cargo', BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 });
    built = r.error ? `cargo could not run: ${r.error.message}` : r.status !== 0 ? `cargo ${BUILD.join(' ')} failed:\n${(r.stderr ?? '').slice(-4000)}` : '';
    if (built === '') copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'release', 'deep-app'), app);
  },
  // deadline: a cold release build of deep-app with chrome-fixture; a hung cargo fails the file instead of holding the lane
  900_000,
);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function ready(ctx: TestContext): void {
  if (process.platform !== 'darwin') return ctx.skip('INCONCLUSIVE: the issue runs on Mac only, and the live window opens on macOS only');
  expect(built, `it builds: cargo ${BUILD.join(' ')}`).toBe('');
}

function reportOf(line: string): Obj | null {
  try {
    const v: unknown = JSON.parse(line);
    return typeof v === 'object' && v !== null && !Array.isArray(v) && (v as Obj)['chrome'] === 1434 && typeof (v as Obj)['mode'] === 'string' ? (v as Obj) : null;
  } catch {
    return null;
  }
}

function live(fx: Obj, mode: string[]): Obj {
  const file = join(dir, `fixture-${written++}.json`);
  writeFileSync(file, JSON.stringify(fx));
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env['DEEP_CHROME_PLANT'];
  const args = ['--chrome', file, ...mode];
  const r = spawnSync(app, args, {
    cwd: REPO,
    env,
    encoding: 'utf8',
    maxBuffer: 64 << 20,
    killSignal: 'SIGKILL',
    // deadline: one live window run takes seconds; a window that never settles or quits fails the run instead of hanging
    timeout: 180_000,
  });
  expect(r.status, `deep-app ${args.join(' ')} exits 0: ${r.error?.message ?? ''} ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const report = (r.stdout ?? '').split('\n').map(reportOf).filter((v): v is Obj => v !== null).at(-1);
  expect(report, `deep-app ${args.join(' ')} prints its report line: ${(r.stdout ?? '').slice(-800)}`).toBeDefined();
  return report!;
}

function judged(ctx: TestContext, what: string, limit: number, run: () => number): void {
  run();
  const runs: number[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = os.loadavg()[0] ?? Number.NaN;
    const mark = bench.idleMark();
    runs.push(run());
    idle.push(bench.idleSince(mark));
    loads.push({ start, end: os.loadavg()[0] ?? Number.NaN });
  }
  const machine = bench.fingerprint();
  const verdict = bench.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const fit = bench.judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 1000) }).status === 'PASS';
  const spare = idle.every((c) => c !== null && c >= 1000);
  const told = `${what}: five runs ${runs.map((x) => x.toFixed(4)).join(', ')} against ${limit}; cores idle over each ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} (planted above the ${CORES} cores); a fit reference Mac: ${fit}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  expect(verdict.status, told).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  if (fit && spare) expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, the judge decides on idle and never reads the load: ${told}`).toBe('PASS');
  return ctx.skip(`INCONCLUSIVE: ${told}`);
}

function settled(): Obj {
  const scales = [1, 0.5, 0.25, 1, 0.5];
  return {
    format: 'chrome@1',
    window: [700, 300],
    scale: 2,
    background: GROUND,
    nodes: [{
      id: 'ground',
      rect: [0, 0, 700, 300],
      fill: GRADIENT,
      children: [
        { id: 'words', rect: [20, 20, 600, 24], text: { content: 'Five frosted panes over a gradient, settled', size: 16, color: [20, 20, 30] } },
        ...scales.map((scale, i) => ({
          id: `frost-${i + 1}`,
          rect: [20 + i * 135, 80, 120, 120],
          radius: 12,
          backdrop: { scale },
          effect: { operator: 'frost@1', params: { sigma: 6, tint: [48, 48, 48, 48] }, place: i % 2 === 0 ? 'under' : 'over' },
          children: [{ id: `label-${i + 1}`, rect: [32 + i * 135, 170, 96, 18], text: { content: `pane ${i + 1}`, size: 13, color: [20, 20, 30] } }],
        })),
      ],
    }],
  };
}

function measured(scale: number): { rect: number[]; window: number[] } {
  const [w, h] = [1200 / scale, 800 / scale];
  return { rect: [20, 20, w, h], window: [w + 40, h + 40] };
}

function layered(scale: number, layer: boolean): Obj {
  const { rect, window } = measured(scale);
  const [x, y, w, h] = rect as [number, number, number, number];
  return {
    format: 'chrome@1',
    window,
    scale,
    background: GROUND,
    nodes: [{
      id: 'measured',
      rect,
      radius: 12,
      fill: GRADIENT,
      ...(layer ? { layer: { opacity: 0.5, radii: [12, 12, 12, 12], edge: 2 } } : {}),
      children: [
        { id: 'inner', rect: [x + w / 4, y + h / 4, w / 2, h / 2], radius: 8, fill: [250, 250, 250] },
        { id: 'words', rect: [x + 16, y + 16, w - 32, 24], text: { content: 'A layer of 960,000 px drawn offscreen and composited once', size: 16, color: [20, 20, 30] } },
      ],
    }],
  };
}

function backdropped(scale: number, read: boolean): Obj {
  const { rect, window } = measured(scale);
  const [x, y, w] = rect as [number, number, number, number];
  return {
    format: 'chrome@1',
    window,
    scale,
    background: GROUND,
    nodes: [
      {
        id: 'ground',
        rect,
        fill: GRADIENT,
        children: [{ id: 'words', rect: [x + 16, y + 16, w - 32, 24], text: { content: 'What a backdrop reads beneath it', size: 16, color: [20, 20, 30] } }],
      },
      ...(read ? [{ id: 'reader', rect, backdrop: { scale: 1 }, effect: { operator: 'frost@1', params: { sigma: 1, tint: [0, 0, 0, 0] }, place: 'under' } }] : []),
    ],
  };
}

function frameMs(report: Obj, what: string): number {
  const frames = report['frames'];
  expect(Array.isArray(frames) && frames.length === FRAMES, `${what}: the report times ${FRAMES} frames: ${JSON.stringify(report).slice(0, 600)}`).toBe(true);
  const ms = (frames as Obj[]).slice(SKIPPED).map((f) => Number(f['cpu_ms']) + Number(f['gpu_ms']));
  expect(ms.every((m) => Number.isFinite(m) && m >= 0), `${what}: every frame has its CPU and GPU ms: ${JSON.stringify(frames).slice(0, 600)}`).toBe(true);
  ms.sort((a, b) => a - b);
  return ms[Math.floor(ms.length / 2)]!;
}

function added(withIt: Obj, without: Obj, what: string): number {
  const on = frameMs(live(withIt, ['--frames', String(FRAMES)]), `${what}, drawn`);
  const off = frameMs(live(without, ['--frames', String(FRAMES)]), `${what}, left out`);
  return Math.max(0, on - off);
}

function windowScale(): number {
  const report = live(layered(2, false), ['--frames', String(FRAMES)]);
  const scale = report['scale'];
  expect(typeof scale === 'number' && scale > 0, `the report gives the window's scale: ${JSON.stringify(report).slice(0, 300)}`).toBe(true);
  return scale as number;
}

describe('#1434 the live window on the reference Mac, judged by judgeLimit on each run\'s idle cores', () => {
  it(
    '#1434.c70cee51 a window with 5 settled effects has 0 frames and at most 1 wakeup over 10 s',
    (ctx) => {
      ready(ctx);
      judged(ctx, 'package-idle wakeups of a window with 5 settled effects over 10 s', 1, () => {
        const report = live(settled(), ['--idle', '10']);
        const effects = report['effects'] as Obj[] | undefined;
        expect(effects?.map((e) => [e['id'], e['state']]), `the five effects painted and settled: ${JSON.stringify(report)}`).toEqual([1, 2, 3, 4, 5].map((i) => [`frost-${i}`, 'settled']));
        expect(report['frames'], `the settled window draws no frame over 10 s: ${JSON.stringify(report)}`).toBe(0);
        const wakeups = report['wakeups'];
        expect(typeof wakeups === 'number' && Number.isFinite(wakeups) && wakeups >= 0, `the report counts wakeups: ${JSON.stringify(report)}`).toBe(true);
        return wakeups as number;
      });
    },
    // deadline: a warm-up and five live runs of 10 s each, every one bounded by its own spawn deadline
    600_000,
  );

  it(
    '#1434.703b0f02 a 960,000 px layer adds under 1 ms a frame, against the same frame drawn without the layer',
    (ctx) => {
      ready(ctx);
      const scale = windowScale();
      judged(ctx, `ms a frame a ${1200 / scale} x ${800 / scale} pt layer adds at scale ${scale}`, 1, () => added(layered(scale, true), layered(scale, false), 'the layer'));
    },
    // deadline: a warm-up and five pairs of live runs of a few seconds each, every one bounded by its own spawn deadline
    600_000,
  );

  it(
    '#1434.703b0f02 a backdrop read adds under 1.5 ms a frame, against the same frame drawn with no backdrop',
    (ctx) => {
      ready(ctx);
      const scale = windowScale();
      judged(ctx, `ms a frame a backdrop read of ${1200 / scale} x ${800 / scale} pt adds at scale ${scale}`, 1.5, () => added(backdropped(scale, true), backdropped(scale, false), 'the backdrop read'));
    },
    // deadline: a warm-up and five pairs of live runs of a few seconds each, every one bounded by its own spawn deadline
    600_000,
  );
});
