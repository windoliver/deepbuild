import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOX, CELL, REPO, ROWS, SIDE, buildHere, buildMergeBase, film, frameAtlas, frameDoc, median, putAsset,
  type Built, type JsonObject, type Played,
} from './helpers.ts';

const ID = '#2039.2e193c48';
const LIMIT_MS = 0.2;
const RUNS = 5;
const FRAMES = 120;

const kernel = createRequire(import.meta.url)('node:os') as { cpus(): unknown[]; loadavg: () => number[] };
const CORES = kernel.cpus().length;
const PLANTED_LOAD = CORES + 8;
kernel.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

function fitNow(bench: Benchmark, machine: Record<string, unknown>): Verdict {
  return bench.judgeLimit({
    limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine,
    loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => 1000 * CORES),
  });
}

const cores = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

describe(`${ID} the budget of 500 nine-part frame rows from one atlas, against the merge base`, () => {
  it(`${ID} 500 sliced free rows from one atlas add under 0.2 ms a frame over the merge base's frame, release builds, judged by judgeLimit on five runs with each run's idle cores`, async (ctx) => {
    if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: the budget is timed on the reference Mac's Metal window; this is ${process.platform}`);
    const bench = await benchmark();
    const gate = fitNow(bench, bench.fingerprint());
    if (gate.status !== 'PASS') ctx.skip(`INCONCLUSIVE: this machine can't judge a budget now, by judgeLimit's own fingerprint checks: ${gate.reason ?? gate.status}`);
    console.log(`${ID}: the one-minute load the judge reads is planted at ${PLANTED_LOAD} on ${CORES} cores; the cores' ticks stay the kernel's`);

    const dir = mkdtempSync(join(tmpdir(), 'deep-2039-redraft-4688-'));
    try {
      const here = buildHere(dir);
      expect(typeof here === 'string' ? here : '', 'this checkout\'s release deep-gpu builds').toBe('');
      const base = buildMergeBase(dir);
      if (typeof base === 'string') throw Error(base);
      const mine = here as Built;
      console.log(`${ID}: the merge base: ${base.rev} (git merge-base HEAD origin/main)`);

      const store = join(dir, 'store');
      mkdirSync(store);
      const asset = putAsset(store, frameAtlas());
      const framed = frameDoc('framed', asset);
      const plain = frameDoc('plain', null);

      let outs = 0;
      const out = (): string => { outs += 1; const o = join(dir, `out-${outs}`); mkdirSync(o); return o; };
      const play = (bin: string, docs: JsonObject[]): Played[] => {
        const got = film(bin, out(), store, docs, FRAMES);
        if (Array.isArray(got)) return got;
        ctx.skip(`INCONCLUSIVE: ${got.unsupported}`);
        return [];
      };

      const [warmFramed, warmPlain] = play(mine.bin, [framed, plain]);
      const [warmBase] = play(base.bin, [plain]);
      console.log(`${ID}: warm-up: this build with the ${ROWS} rows ${median(warmFramed!.ms).toFixed(4)} ms a frame, without them ${median(warmPlain!.ms).toFixed(4)}; the merge base without them ${median(warmBase!.ms).toFixed(4)} (median of ${FRAMES} frames, gpu_ms + cpu_ms)`);
      expect(warmFramed!.firstHash, `the ${ROWS} rows of ${CELL} × ${CELL} px cells sliced ${SIDE} on each side, ${BOX[0]} × ${BOX[1]} u each, draw: the frame with them hashes apart from the frame without them`).not.toBe(warmPlain!.firstHash);

      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      const readings: string[] = [];
      for (let k = 0; k < RUNS; k++) {
        const start = kernel.loadavg()[0]!;
        const mark = bench.idleMark();
        let theirs = 0;
        let ours = 0;
        if (k % 2 === 0) {
          theirs = median(play(base.bin, [plain])[0]!.ms);
          ours = median(play(mine.bin, [framed])[0]!.ms);
        } else {
          ours = median(play(mine.bin, [framed])[0]!.ms);
          theirs = median(play(base.bin, [plain])[0]!.ms);
        }
        idle.push(bench.idleSince(mark));
        loads.push({ start, end: kernel.loadavg()[0]! });
        runs.push(Math.max(0, ours - theirs));
        readings.push(`run ${k + 1}: ${ours.toFixed(4)} with the rows, ${theirs.toFixed(4)} at the merge base`);
      }

      const machine = bench.fingerprint();
      const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      const line = `${ID} what the ${ROWS} rows add a frame over the merge base ${base.rev.slice(0, 12)}: ${runs.map((r) => r.toFixed(4)).join(', ')} ms against ${LIMIT_MS} (${readings.join('; ')}), cores idle over each run ${cores(idle)}, one-minute loads read ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
      console.log(line);
      expect(verdict.status, `FAIL ${line}`).not.toBe('FAIL');
      const fit = fitNow(bench, machine).status === 'PASS';
      const counted = idle.every((c) => c !== null && c >= 1000);
      if (fit && counted) {
        expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, the judge reads PASS or FAIL; INCONCLUSIVE here read the planted load: ${line}`).toBe('PASS');
        return;
      }
      if (verdict.status !== 'PASS') ctx.skip(`INCONCLUSIVE ${fit ? 'a run left under one core idle' : 'this machine went unfit for a budget'}: ${line}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  // deadline: two release builds of deep-gpu (this checkout's and the merge base's, each bounded at an hour) and twelve films of 120 frames
  9_000_000);
});
