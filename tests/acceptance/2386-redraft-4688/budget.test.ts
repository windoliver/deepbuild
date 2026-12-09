import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';
import { bothSides, CHUNK, CHUNKS, FRAMES, ROWS, type Sides } from './rows.ts';

const ID = '#2386.b3f6fe16';
const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const LIMIT_MS = 0.1;
const RUNS = 5;

interface Kernel { loadavg: () => number[]; cpus: () => unknown[] }
const kernel = createRequire(import.meta.url)('node:os') as Kernel;
const PLANTED_LOAD = 4 * kernel.cpus().length + 8;
kernel.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
  fingerprint(): Record<string, unknown>;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: { model: string }[];
}

function buildRelease(into: string): string {
  const args = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
  const built = spawnSync('cargo', args, {
    cwd: REPO, env: { ...process.env, RUSTC_WRAPPER: '' }, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: the release deep-show build, warm on a reference Mac; a cold one past this is BLOCKED, not judged
    timeout: 600_000,
  });
  if (built.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} exited ${built.status}${built.error ? ` (${built.error.message})` : ''}: ${(built.stderr ?? '').slice(-3000)}`);
  const bin = join(into, 'deep-show');
  copyFileSync(join(REPO, 'target', 'release', 'deep-show'), bin);
  return bin;
}

const cores = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

// deadline: a warm release build, one warm-up and five runs of two deep-show processes each, under the lane's 20-minute cap
test(`${ID} Budgets, on the reference Mac in the local preflight: the 10,000 rows with draw add under 0.1 ms a frame over the same set without draw`, { timeout: 900_000 }, async (ctx) => {
  const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;
  const before = bench.fingerprint();
  if (!bench.references.some((r) => r.model === before['model'])) {
    ctx.skip(`INCONCLUSIVE: ${String(before['model'])} is none of the reference Macs (${bench.references.map((r) => r.model).join(', ')}); the budget is not timed here`);
    return;
  }
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-2386-redraft-')));
  try {
    const bin = buildRelease(dir);
    const sides = (k: number): Sides => {
      const evidence = join(dir, `evidence-${k}`);
      mkdirSync(evidence, { recursive: true });
      const read = bothSides(bin, REPO, evidence, k % 2 === 0);
      rmSync(evidence, { recursive: true, force: true });
      return read;
    };
    sides(0);
    const runs: number[] = [];
    const idle: (number | null)[] = [];
    const loads: Load[] = [];
    const read: Sides[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const start = kernel.loadavg()[0]!;
      const mark = bench.idleMark();
      const s = sides(k);
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: kernel.loadavg()[0]! });
      read.push(s);
      runs.push(s.added);
    }
    const machine = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `${ROWS} rows, median frame_ms of ${FRAMES} frames a side in ${CHUNKS} alternating runs of ${CHUNK}, each run's first left out, with draw over without, ms a frame: ${runs.map((r) => r.toFixed(4)).join(', ')} (with ${read.map((s) => s.withDraw.toFixed(3)).join(', ')}; without ${read.map((s) => s.without.toFixed(3)).join(', ')}) against ${LIMIT_MS}; cores idle over each run ${cores(idle)}; planted one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} on ${kernel.cpus().length} cores; ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(`${ID} ${told}`);
    expect(verdict.status, `FAIL ${told}`).not.toBe('FAIL');
    const fit = bench.judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle });
    const unloaded = idle.every((c) => c !== null && c >= 1000);
    if (fit.status === 'PASS' && unloaded) {
      const within = bench.judgeLimit({ limit: LIMIT_MS, runs: runs.map(() => 0), fingerprint: machine, loads, idle });
      expect(within.status, `on a fit reference Mac with a core or more idle over every run, five runs within ${LIMIT_MS} under the planted loads must read PASS, yet read ${within.status}${within.reason ? ` (${within.reason})` : ''}: ${told}`).toBe('PASS');
    }
    if (verdict.status === 'PASS') return;
    ctx.skip(`INCONCLUSIVE ${told}; this machine now: ${fit.status}${fit.reason ? ` (${fit.reason})` : ''}${unloaded ? '' : ', a run left under one core idle or its idle was not read'}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
