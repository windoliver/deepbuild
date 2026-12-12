import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { buildRender, liveRequest, makeStore, MOVES, readLive, REPO, spawnLive } from './helpers.ts';

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const realLoadavg = os.loadavg;
const PLANTED_LOAD = os.cpus().length * 2 + 1;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
afterAll(() => {
  os.loadavg = realLoadavg;
  syncBuiltinESMExports();
});

const LIMIT_MS = 3;
const ONE_CORE = 1000;

interface Load { start: number; end: number }
interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; margin?: number }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const benchmark = async (): Promise<Benchmark> => (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

const load = (): number => os.loadavg()[0] ?? Number.NaN;

function fitNow(bench: Benchmark, machine: Record<string, unknown>): Verdict {
  return bench.judgeLimit({
    limit: 1,
    runs: [1, 1, 1, 1, 1],
    fingerprint: machine,
    loads: Array.from({ length: 5 }, () => ({ start: 0, end: 0 })),
    idle: [2 * ONE_CORE, 2 * ONE_CORE, 2 * ONE_CORE, 2 * ONE_CORE, 2 * ONE_CORE],
  });
}

it('#1489.17043bb4 200 animations at 60 px keep UI-thread p99 under 3 ms: 200 looping 60 x 60 GIFs of 10 frames at 100 ms, each in its own 60 px tile of one 1280 x 640 live view drawn at 60 Hz for 600 frames, the UI thread time of those frames at p99 judged against 3 ms by judgeLimit on five runs after a warm-up', async (ctx) => {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: deep-canvas-render draws with GPUI's offscreen Metal renderer and the issue runs on the reference Mac; this is ${process.platform}`);
  const bench = await benchmark();
  const before = fitNow(bench, bench.fingerprint());
  if (before.status !== 'PASS') ctx.skip(`INCONCLUSIVE: this machine can't judge a budget now: ${before.reason ?? before.status}`);

  const built = buildRender();
  const scratch = mkdtempSync(join(tmpdir(), 'deep-1489-store-'));
  try {
    expect(built.error, 'deep-canvas-render builds in release').toBe('');
    const hashes = makeStore(scratch);
    const request = liveRequest(hashes, scratch);
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let n = 0; n <= 5; n++) {
      const what = n === 0 ? 'warm-up' : `run ${n}`;
      const start = load();
      const mark = bench.idleMark();
      const done = spawnLive(built.bin, request);
      const left = bench.idleSince(mark);
      const end = load();
      const reading = readLive(what, done);
      console.log(`#1489.17043bb4 ${what}: ${reading.moveFrames} move frames, UI thread p99 ${reading.p99.toFixed(3)} ms, worst ${reading.worst.toFixed(3)} ms, ${left === null ? 'idle cores unread' : `${(left / 1000).toFixed(3)} cores idle`}, planted load ${start}/${end}`);
      expect(reading.problems, `${what}: the 200 animations play in view on every one of the ${MOVES} frames`).toEqual([]);
      if (n === 0) continue;
      runs.push(reading.p99);
      loads.push({ start, end });
      idle.push(left);
    }
    const machine = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const shown = `UI-thread p99 ${runs.map((r) => r.toFixed(3)).join(', ')} ms against ${LIMIT_MS} ms; idle cores ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(3))).join(', ')}; planted one-minute load ${PLANTED_LOAD} on ${os.cpus().length} cores; ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(`#1489.17043bb4 ${shown}`);
    expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
    const counts = fitNow(bench, machine).status === 'PASS' && idle.every((c) => c !== null && c >= ONE_CORE);
    if (!counts) ctx.skip(`INCONCLUSIVE ${shown}`);
    expect(verdict.status, `on a fit reference Mac with a core or more idle over every run the judge decides: ${shown}`).toBe('PASS');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    if (built.dir) rmSync(built.dir, { recursive: true, force: true });
  }
},
// deadline: a release build of up to 14 min plus six live runs of about 15 s each, under the lane's 20 min cap
1_080_000);
