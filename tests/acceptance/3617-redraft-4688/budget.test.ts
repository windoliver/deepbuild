import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const ID = '#3617.ff2c540d';
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const SCENE = join(REPO, 'tests', 'acceptance', '3617', 'fixtures', 'parity', 'gpu', 'one-pass.scene');
const FRAMES = 300;
const SIZE = '1936x1584';
// deadline: a cold release build of deep-gpu on a reference Mac, inside the folder's 18-minute bound
const BUILD_MS = 780_000;
// deadline: six deep-gpu processes of 330 frames each, seconds apiece; the child's own runs stop at five minutes each
const MEASURE_MS = 240_000;
// deadline: the build, the probe and the measuring child together, under the lane's 20-minute cap
const TEST_MS = 1_050_000;

interface Verdict { status: string; reason?: string }
interface Load { start: number; end: number }
interface RunSummary { p95: number | null; frames: number; missing: (number | null)[]; paths: string[]; sizes: string[]; exit: number | null; problem: string }
interface Check { fit: boolean; reason: string; cores: number; pinned: number }
interface Measured extends Check { limit: number; warm: RunSummary; runs: RunSummary[]; loads: Load[]; idle: (number | null)[]; verdict: Verdict }

function child(args: string[], limitMs: number): unknown {
  const run = spawnSync(process.execPath, ['--import', pathToFileURL(join(HERE, 'pin-load.mjs')).href, join(HERE, 'measure.mjs'), ...args], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    killSignal: 'SIGKILL',
    // deadline: limitMs, the caller's bound for this child
    timeout: limitMs,
  });
  expect(run.status, `measure.mjs ${args[0] ?? ''} ran: ${run.error?.message ?? ''} ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const last = (run.stdout ?? '').split('\n').filter((l) => l.trim() !== '').at(-1) ?? 'null';
  return JSON.parse(last) as unknown;
}

function releaseGpu(dir: string): string {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    killSignal: 'SIGKILL',
    // deadline: BUILD_MS, a cold release build
    timeout: BUILD_MS,
  });
  expect(built.status, `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu: ${built.error?.message ?? ''} ${(built.stderr ?? '').slice(-4000)}`).toBe(0);
  const bin = join(dir, 'deep-gpu');
  copyFileSync(join(TARGET, 'release', 'deep-gpu'), bin);
  return bin;
}

const cores = (c: number | null): string => (c === null ? 'unread' : (c / 1000).toFixed(2));

describe(`${ID} the one-pass fixture's draw-and-finish time on the zero-copy path, judged by judgeLimit on each run's idle cores`, () => {
  it(`${ID} with the one-pass fixture at 1936 x 1584 on the zero-copy path, the draw-and-finish time is under 0.5 ms at p95 over five runs of 300 frames on a reference Mac`, (ctx: TestContext) => {
    if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: the zero-copy handoff and the reference Macs are macOS's; this is ${process.platform}`);
    const before = child(['probe', REPO], MEASURE_MS) as Check;
    if (!before.fit) return ctx.skip(`INCONCLUSIVE: this machine can't count a budget now: ${before.reason}`);
    const dir = mkdtempSync(join(tmpdir(), 'deep-3617-redraft-'));
    try {
      const bin = releaseGpu(dir);
      const m = child(['measure', REPO, bin, SCENE, dir], MEASURE_MS) as Measured;
      const runs = [m.warm, ...m.runs];
      expect(runs.map((r, k) => ({ run: k === 0 ? 'warm-up' : `run ${k}`, problem: r.problem, frames: r.frames, missing: r.missing.slice(0, 10), paths: r.paths, sizes: r.sizes, timed: r.p95 !== null })),
        'every run answers 300 drawn frames on the zero-copy path at 1936 x 1584, each with its draw-and-finish time (draw_ms)')
        .toEqual(runs.map((_, k) => ({ run: k === 0 ? 'warm-up' : `run ${k}`, problem: '', frames: FRAMES, missing: [], paths: ['zero_copy'], sizes: [SIZE], timed: true })));
      const told = `the one-pass fixture's draw-and-finish p95 in ms over ${FRAMES} frames, five runs ${m.runs.map((r) => (r.p95 ?? Number.NaN).toFixed(4)).join(', ')} against ${m.limit}, cores idle over each ${m.idle.map(cores).join(', ')} of ${m.cores}, one-minute load pinned at ${m.pinned} (read ${m.loads.map((l) => `${l.start}-${l.end}`).join(', ')}): ${m.verdict.status}${m.verdict.reason ? ` (${m.verdict.reason})` : ''}`;
      console.log(told);
      expect(m.verdict.status, `FAIL ${told}`).not.toBe('FAIL');
      const counted = m.fit && m.idle.every((c) => c !== null && c >= 1000);
      if (m.verdict.status === 'INCONCLUSIVE' && !counted) return ctx.skip(`INCONCLUSIVE ${told}${m.fit ? '' : `; ${m.reason}`}`);
      expect(m.verdict.status, `${counted ? 'a fit reference Mac with one core or more idle over every run must count it: ' : ''}${told}`).toBe('PASS');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    // deadline: TEST_MS, the build, the probe and the measuring child together
  }, TEST_MS);
});
