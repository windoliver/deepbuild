import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FAMILIES, FLAT_GROUND, PAPER_GROUND, TARGET_READS, declaredBytes, doc2d, doc3d, film2d, layersCall, lookOf, still2d, view3d } from './fixtures.ts';
import {
  ID, RUNS, TEST_LIMIT_MS, benchmark, frameTimes, isObject, judgeEach, settle, shown, timedRun, unfitBecause, useDir, useGpu, writeJson,
  type JsonObject, type JsonValue, type Load, type Timed,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();

const SHOWPIECE_GPU_MS = 10;
const FRAMES = 10;
const SETTLED = 2;
const PAPER_GPU_MS = 0.2;
const PAPER_FRAMES = 64;
const PAPER_SETTLED = 8;

type Skip = (note?: string) => never;

async function machineOrSkip(skip: Skip): Promise<Awaited<ReturnType<typeof benchmark>>> {
  if (process.platform !== 'darwin') skip(`INCONCLUSIVE: budgets are judged on a reference Mac's Metal GPU; this is ${process.platform}; this is not a pass`);
  const b = await benchmark();
  const unfit = unfitBecause(b, b.fingerprint());
  if (unfit !== null) skip(`INCONCLUSIVE: ${unfit}, so the five runs aren't taken; this is not a pass`);
  return b;
}

function fiveRuns(take: (run: number, out: string) => Timed, out: string): { idle: (number | null)[]; loads: Load[] } {
  const idle: (number | null)[] = [];
  const loads: Load[] = [];
  for (let run = 1; run <= RUNS; run++) {
    const folder = join(out, `run-${run}`);
    const t = take(run, folder);
    idle.push(t.idle);
    loads.push(t.load);
    rmSync(folder, { recursive: true, force: true });
  }
  return { idle, loads };
}

describe(`${ID} budgets on the reference Mac, judged by the perf lane's rule on each run's idle cores`, () => {
  it(
    `${ID} each family's fixture plays within the showpiece class's 10 ms of frame GPU at 1920 × 1080, in a 2D and a 3D drawing look, on five runs after a warm-up`,
    async (ctx) => {
      const skip: Skip = (note) => ctx.skip(note);
      const b = await machineOrSkip(skip);
      const gpu = bin();
      const out = dir();
      const names: string[] = [];
      const calls: JsonObject[] = [];
      for (const family of FAMILIES) {
        const look = lookOf(family);
        names.push(`the ${family} family in 2D`);
        calls.push(film2d(doc2d(family), look, FRAMES));
        names.push(`the ${family} family in 3D`);
        calls.push(view3d(writeJson(out, `${family}-3d`, doc3d(family)), look, FRAMES));
      }
      const read = (t: Timed, run: string): number[] => names.map((name, k) => frameTimes(t.replies[k]!, FRAMES, SETTLED, `${name}, ${run}`));
      const warm = read(timedRun(b, gpu, join(out, 'warm'), calls, 'the warm-up'), 'the warm-up');
      console.log(`${ID} the warm-up's median frame GPU, ms: ${names.map((n, k) => `${n} ${warm[k]!.toFixed(3)}`).join('; ')}`);
      const readings = new Map<string, number[]>(names.map((n) => [n, []]));
      const { idle, loads } = fiveRuns((run, folder) => {
        const t = timedRun(b, gpu, folder, calls, `run ${run}`);
        read(t, `run ${run}`).forEach((ms, k) => readings.get(names[k]!)!.push(ms));
        return t;
      }, out);
      const machine = b.fingerprint();
      const judged = judgeEach(b, machine, () => SHOWPIECE_GPU_MS, readings, idle, loads);
      settle(skip, `each family's fixture, the median frame GPU of frames ${SETTLED} to ${FRAMES - 1} per run, against the showpiece class's ${SHOWPIECE_GPU_MS} ms at 1920 × 1080`, judged, idle, loads, unfitBecause(b, machine));
    },
    // deadline: twenty films and scenes played six times; a hung run fails the test inside the lane's 20-minute stop
    TEST_LIMIT_MS,
  );

  it(
    `${ID} paper adds under 0.2 ms of GPU a frame at 1920 × 1080: the paper family's fixture on its paper against the same fixture on a flat ground, in 2D and 3D, on five runs after a warm-up`,
    async (ctx) => {
      const skip: Skip = (note) => ctx.skip(note);
      const b = await machineOrSkip(skip);
      const gpu = bin();
      const out = dir();
      const paper = lookOf('paper', PAPER_GROUND);
      const flat = lookOf('paper', FLAT_GROUND);
      const scene = writeJson(out, 'paper-3d', doc3d('paper'));
      const sides = (paperFirst: boolean, extra: (dim: string) => JsonObject): { calls: JsonObject[]; at: Record<string, number> } => {
        const two = (dim: string, call: (look: JsonObject) => JsonObject): JsonObject[] => (paperFirst ? [call(paper), call(flat)] : [call(flat), call(paper)]).map((c) => ({ ...c, ...extra(dim) }));
        const calls = [...two('2D', (look) => film2d(doc2d('paper'), look, PAPER_FRAMES)), ...two('3D', (look) => view3d(scene, look, PAPER_FRAMES))];
        const at = paperFirst ? { 'paper 2D': 0, 'flat 2D': 1, 'paper 3D': 2, 'flat 3D': 3 } : { 'flat 2D': 0, 'paper 2D': 1, 'flat 3D': 2, 'paper 3D': 3 };
        return { calls, at };
      };
      const added = (t: Timed, at: Record<string, number>, run: string): { '2D': number; '3D': number } => {
        const ms = (side: string): number => frameTimes(t.replies[at[side]!]!, PAPER_FRAMES, PAPER_SETTLED, `the paper fixture, ${side}, ${run}`);
        return { '2D': ms('paper 2D') - ms('flat 2D'), '3D': ms('paper 3D') - ms('flat 3D') };
      };

      const warm = sides(true, (dim) => (dim === '2D' ? { hash: true } : { capture: [0] }));
      const first = timedRun(b, gpu, join(out, 'warm'), warm.calls, 'the warm-up');
      const hash = (side: string): JsonValue | undefined => {
        const rows = first.replies[warm.at[side]!]!['frames'];
        const row = Array.isArray(rows) ? rows[0] : undefined;
        return isObject(row) ? row['pixel_hash'] : undefined;
      };
      for (const dim of ['2D', '3D']) {
        const [p, f] = [hash(`paper ${dim}`), hash(`flat ${dim}`)];
        expect(typeof p === 'string' && typeof f === 'string', `the warm-up's first ${dim} frames on paper and on a flat ground carry their pixel hashes: ${shown(p)}, ${shown(f)}`).toBe(true);
        expect(p, `the paper is drawn: the ${dim} fixture's first frame on paper differs from the same frame on a flat ground`).not.toBe(f);
      }
      console.log(`${ID} the warm-up's frame GPU the paper adds, ms: ${shown(added(first, warm.at, 'the warm-up'))}`);

      const readings = new Map<string, number[]>([['the paper in 2D', []], ['the paper in 3D', []]]);
      const raw: { '2D': number; '3D': number }[] = [];
      const { idle, loads } = fiveRuns((run, folder) => {
        const { calls, at } = sides(run % 2 === 1, () => ({}));
        const t = timedRun(b, gpu, folder, calls, `run ${run}`);
        const a = added(t, at, `run ${run}`);
        raw.push(a);
        readings.get('the paper in 2D')!.push(Math.max(0, a['2D']));
        readings.get('the paper in 3D')!.push(Math.max(0, a['3D']));
        return t;
      }, out);
      console.log(`${ID} the frame GPU the paper adds per run, ms, before a saving reads as 0: ${shown(raw)}`);
      const machine = b.fingerprint();
      const judged = judgeEach(b, machine, () => PAPER_GPU_MS, readings, idle, loads);
      settle(skip, `the frame GPU the paper adds, the median of frames ${PAPER_SETTLED} to ${PAPER_FRAMES - 1} on paper less the same on a flat ground per run, against ${PAPER_GPU_MS} ms at 1920 × 1080`, judged, idle, loads, unfitBecause(b, machine));
    },
    // deadline: four films and scenes played six times; a hung run fails the test inside the lane's 20-minute stop
    TEST_LIMIT_MS,
  );

  it(
    `${ID} each collection target costs no more than its declared bytes: the crayon collection's color, coverage, pressure and height targets at full and half 1080p, with and without mips, on five runs after a warm-up`,
    async (ctx) => {
      const skip: Skip = (note) => ctx.skip(note);
      const b = await machineOrSkip(skip);
      const gpu = bin();
      const out = dir();
      const look = lookOf('targets');
      const doc = still2d('targets');
      const calls = [layersCall(doc, look), layersCall(doc, look)];
      const name = (r: (typeof TARGET_READS)[number]): string => `the crayon collection's ${r.output} target at ${r.resolution} resolution${r.mips ? ' with mips' : ''}`;
      const drawn = (t: Timed, run: string): void => t.replies.forEach((reply, k) => {
        const layers = reply['layers'];
        const sides = (Array.isArray(layers) ? layers : []).map((l) => {
          const by = isObject(l) ? l['drawn'] : undefined;
          return isObject(by) ? by['gpu_layer'] : undefined;
        });
        expect(sides.length, `${run}, layers call ${k + 1}: the document's writer layer is listed: ${shown(layers)}`).toBeGreaterThanOrEqual(1);
        expect(sides.filter((s) => !isObject(s) || s['code'] !== undefined || typeof s['png'] !== 'string'), `${run}, layers call ${k + 1}: the GPU layer draws each writer layer, refusing none`).toEqual([]);
      });
      const held = (t: Timed, run: string): number[] => TARGET_READS.map((r) => {
        const want = declaredBytes(r.resolution, r.mips);
        let most = 0;
        t.replies.forEach((reply, k) => {
          const listed = reply['target_costs'];
          const list: JsonValue[] = Array.isArray(listed) ? listed : [];
          const rows = list.filter((row): row is JsonObject => isObject(row) && row['collection'] === 'crayon' && row['output'] === r.output);
          expect(rows.length, `${run}, layers call ${k + 1}: target_costs lists ${name(r)}: ${shown(listed)}`).toBeGreaterThanOrEqual(1);
          for (const row of rows) {
            expect([row['width'], row['height'], row['mips'], row['format'], row['declared_bytes']], `${run}, layers call ${k + 1}: ${name(r)} declares ${want.width} × ${want.height} rgba16float, 8 bytes a texel${r.mips ? ' over its full mip chain' : ''}: ${shown(row)}`)
              .toEqual([want.width, want.height, r.mips, 'rgba16float', want.bytes]);
            const bytes = row['bytes'];
            expect(typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0, `${run}, layers call ${k + 1}: ${name(r)} reports the bytes the device holds for it: ${shown(row)}`).toBe(true);
            most = Math.max(most, bytes as number);
          }
        });
        return most;
      });

      const first = timedRun(b, gpu, join(out, 'warm'), calls, 'the warm-up');
      drawn(first, 'the warm-up');
      const warm = held(first, 'the warm-up');
      console.log(`${ID} the warm-up's held bytes: ${TARGET_READS.map((r, k) => `${name(r)} ${warm[k]} of ${declaredBytes(r.resolution, r.mips).bytes} declared`).join('; ')}`);
      const readings = new Map<string, number[]>(TARGET_READS.map((r) => [name(r), []]));
      const { idle, loads } = fiveRuns((run, folder) => {
        const t = timedRun(b, gpu, folder, calls, `run ${run}`);
        held(t, `run ${run}`).forEach((bytes, k) => readings.get(name(TARGET_READS[k]!))!.push(bytes));
        return t;
      }, out);
      const limits = new Map(TARGET_READS.map((r) => [name(r), declaredBytes(r.resolution, r.mips).bytes]));
      const machine = b.fingerprint();
      const judged = judgeEach(b, machine, (n) => limits.get(n)!, readings, idle, loads);
      settle(skip, 'the bytes the device holds for each collection target, the most of two layers calls per run, against its declared bytes', judged, idle, loads, unfitBecause(b, machine));
    },
    // deadline: twelve layers calls at 1080p; a hung run fails the test inside the lane's 20-minute stop
    TEST_LIMIT_MS,
  );
});
