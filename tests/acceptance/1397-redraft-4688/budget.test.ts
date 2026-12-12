import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REPO, SIZE, baseShow, mergeBase, ownShow, renders, type Rendered } from './helpers.ts';

const os = createRequire(import.meta.url)('node:os') as { cpus(): unknown[]; loadavg(): number[]; tmpdir(): string };
const CORES = os.cpus().length;
const PLANTED = 2 * CORES + 1;
os.loadavg = () => [PLANTED, PLANTED, PLANTED];
syncBuiltinESMExports();

const LIMIT_MS = 0.2;
const FRAMES = 8;
const RUNS = 5;

interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
interface Verdict { status: string; reason?: string }
interface IdleMark { at: number; ticks: unknown }
interface Benchmark {
  references: { name: string; model: string; chip: string; memoryBytes: number }[];
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: { start: number; end: number }[]; idle: (number | null)[] }): Verdict;
}

let dir = '';
const built = { own: 'not built', base: 'not built', sha: '' };
const own = (): string => join(dir, 'deep-show');
const base = (): string => join(dir, 'deep-show-merge-base');

beforeAll(() => {
  dir = mkdtempSync(join(os.tmpdir(), 'deep-1397-redraft-4688-bin-'));
  built.own = ownShow(own());
  const read = mergeBase();
  built.sha = read.sha;
  built.base = read.error !== '' ? read.error : baseShow(read.sha, base());
},
// deadline: two release builds of deep-show, this checkout's and the merge base's, get 30 minutes before the file fails
1_800_000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

function unfit(bench: Benchmark, machine: Machine): string | null {
  const off: string[] = [];
  if (!bench.references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)) off.push(`${machine.model} / ${machine.chip} / ${machine.memoryBytes} bytes is none of ${bench.references.map((r) => r.name).join(', ')}`);
  if (machine.power !== 'ac') off.push(`power is ${machine.power}, not mains`);
  if (machine.lowPowerMode !== false) off.push(`Low Power Mode is ${machine.lowPowerMode}`);
  if (machine.thermalState !== 'nominal') off.push(`thermal state is ${machine.thermalState}`);
  if (!machine.macosBuild) off.push('the macOS build is missing');
  return off.length ? off.join('; ') : null;
}

const mean = (xs: (number | null)[]): number => xs.reduce<number>((s, x) => s + (x ?? Number.NaN), 0) / xs.length;

function sideBySide(label: string): { mine: Rendered; then: Rendered } {
  const mine = renders(own(), FRAMES, `${label}: this build`, true);
  const then = renders(base(), FRAMES, `${label}: the merge base ${built.sha.slice(0, 12)}`, false);
  return { mine, then };
}

function held(label: string, pair: { mine: Rendered; then: Rendered }): void {
  expect(pair.mine.problems, `${label}: each 1080p render-back of this build settles a frame with no non-finite value and reads its count's GPU time`).toEqual([]);
  expect(pair.then.problems, `${label}: the merge base's release deep-show draws the same render-backs`).toEqual([]);
  expect(new Set(pair.mine.hashes).size, `${label}: this build's ${FRAMES} render-backs of one frame settle with one pixel hash: ${pair.mine.hashes.join(', ')}`).toBe(1);
  expect(pair.mine.hashes, `${label}: this build's frames settle with the merge base's pixel hash`).toEqual(pair.then.hashes);
}

describe('#1397.e8a0dc87 the frames.finite count on a settled 1080p frame, beside the merge base', () => {
  it('#1397.e8a0dc87 a frame with no non-finite value settles with the same pixel hash as on the merge base, and the count costs at most 0.2 ms of GPU at 1080p on the reference Mac', async (ctx) => {
    expect(built.own, 'this checkout\'s release deep-show builds').toBe('');
    expect(built.base, `the merge base's release deep-show builds (${built.sha || 'no merge base'})`).toBe('');
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    console.log(`the merge base: ${built.sha} (git merge-base HEAD origin/main); the one-minute load the judge can read is planted at ${PLANTED} on ${CORES} cores`);

    const warm = sideBySide('the warm-up');
    if (warm.mine.unsupported || warm.then.unsupported) ctx.skip(`INCONCLUSIVE ${warm.mine.unsupported || warm.then.unsupported}`);
    held('the warm-up', warm);
    console.log(`the warm-up: pixel hash ${warm.mine.hashes[0]} on both; the count's GPU time ${warm.mine.gpuMs.map((x) => x?.toFixed(4)).join(', ')} ms; the merge base's ${warm.then.gpuMs.map((x) => (x === null ? 'none' : x.toFixed(4))).join(', ')}`);

    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = os.loadavg()[0]!;
      const mark = bench.idleMark();
      const pair = sideBySide(`run ${k + 1}`);
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: os.loadavg()[0]! });
      held(`run ${k + 1}`, pair);
      runs.push(mean(pair.mine.gpuMs));
    }

    const machine = bench.fingerprint();
    const v = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `the count's GPU time at ${SIZE[0]} x ${SIZE[1]}, the mean of ${FRAMES} render-backs a run, beside the merge base ${built.sha.slice(0, 12)}: ${runs.map((x) => x.toFixed(4)).join(', ')} ms against ${LIMIT_MS} ms; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} on ${CORES} cores: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(told);
    expect(v.status, told).not.toBe('BLOCKED');
    expect(v.status, told).not.toBe('FAIL');
    if (v.status === 'PASS') return;
    const machineOff = unfit(bench, machine);
    const loaded = idle.flatMap((c, k) => (c === null || c < 1000 ? [`run ${k + 1} left ${c === null ? 'unread' : c / 1000} cores idle`] : []));
    if (machineOff === null && loaded.length === 0) expect(v.status, `on a fit reference Mac with every run leaving a core or more idle, the judge decides on the runs, never on the planted load: ${told}`).toBe('PASS');
    ctx.skip(`INCONCLUSIVE ${machineOff ?? loaded.join('; ')}: ${told}`);
  },
  // deadline: the warm-up and five runs of two deep-show processes each get 15 minutes before the test fails
  900_000);
});
