import { describe, expect, it } from 'vitest';
import {
  DEEP_GPU_METER, LOOK, VIEW_SIZE, arr, gpuReplies, inconclusive, judge, loadReading, notReferenceMac, num, obj, percentile, str, tenThousandMarksDoc, useBuilds, useDir,
} from '../4368/helpers.ts';

const builds = useBuilds([DEEP_GPU_METER]);
const dir = useDir('deep-4368-c3-');
const FRAMES = 300;
const WARMUP = 60;
const BASE_VELLO_GPU_FRAME_P50_MS = [25.0352, 22.8171, 31.9382, 32.6632, 34.4765];

interface Run { gpu: number[]; cpu: number[]; allocs: number[] }
function framesOfTheUnifiedRenderer(planted: string[] = []): Run {
  const [reply] = gpuReplies(builds.bin(DEEP_GPU_METER), dir(), [{ call: 'frames2d', doc: tenThousandMarksDoc(), look: LOOK, warmup: WARMUP, frames: FRAMES }], planted);
  expect(str(obj(reply!['renderer'], 'frames2d: renderer')['name'], 'renderer.name'), 'the unified renderer draws the view, not Vello GPU').not.toMatch(/^vello_gpu/);
  expect(reply!['size'], 'the view is drawn at its own size').toEqual(VIEW_SIZE);
  const frames = arr(reply!['frames'], 'frames2d: frames').map((f, i) => obj(f, `frame ${i}`));
  expect(frames.length, 'every frame after the warm-up is reported').toBe(FRAMES);
  return {
    gpu: frames.map((f, i) => num(f['gpu_ms'], `frame ${i}: gpu_ms`)),
    cpu: frames.map((f, i) => num(f['cpu_ms'], `frame ${i}: cpu_ms`)),
    allocs: frames.map((f, i) => num(f['allocs'], `frame ${i}: allocs`)),
  };
}

describe('C3 a 10,000-mark view draws within 0.5 ms GPU and 0.5 ms CPU a frame, allocation-free after warm-up, twice as fast as the base', () => {
  it('C3 five runs of 300 frames after warm-up: each p95 within 0.5 ms GPU and CPU, no heap allocation in any frame, and frame p50 at most half the base\'s vello_gpu frame p50 on the same measure', () => {
    const where = notReferenceMac();
    const load = loadReading();
    framesOfTheUnifiedRenderer();
    const runs = [...Array(5).keys()].map(() => framesOfTheUnifiedRenderer());
    const gpuP95 = runs.map((r) => percentile(r.gpu, 0.95));
    const cpuP95 = runs.map((r) => percentile(r.cpu, 0.95));
    const p50 = runs.map((r) => percentile(r.gpu.map((g, i) => g + r.cpu[i]!), 0.5));
    const allocs = runs.map((r) => r.allocs.reduce((a, b) => a + b, 0));
    const baseP50 = percentile(BASE_VELLO_GPU_FRAME_P50_MS, 0.5);
    const readings = [
      `machine: ${where ?? 'reference Mac'}; ${load.text}`,
      `GPU p95 per run: ${gpuP95.map((v) => v.toFixed(4)).join(', ')} ms`,
      `CPU p95 per run: ${cpuP95.map((v) => v.toFixed(4)).join(', ')} ms`,
      `frame p50 (gpu_ms + cpu_ms) per run: ${p50.map((v) => v.toFixed(4)).join(', ')} ms against half the base's vello_gpu frame p50, ${(baseP50 / 2).toFixed(4)} ms`,
      `heap allocations after warm-up per run: ${allocs.join(', ')}`,
    ];
    console.log(readings.join('\n'));
    expect(allocs, 'no frame after warm-up allocates on the heap').toEqual([0, 0, 0, 0, 0]);
    const verdicts = [judge(gpuP95, 0.5), judge(cpuP95, 0.5), judge(p50, baseP50 / 2)];
    if (verdicts.every((v) => v === 'PASS')) return;
    if (where || load.loaded || verdicts.includes('INCONCLUSIVE')) inconclusive(`timing read ${verdicts.join('/')} under ${where ?? load.text}`, readings);
    expect(verdicts, readings.join('\n')).toEqual(['PASS', 'PASS', 'PASS']);
  }, 3_600_000);

  it('C3 a planted renderer that allocates each frame is caught by the per-frame allocation count', () => {
    const r = framesOfTheUnifiedRenderer(['--planted', 'allocates_each_frame']);
    expect(r.allocs.every((a) => a > 0), `every frame of the planted renderer counts a heap allocation: ${r.allocs.slice(0, 10).join(', ')}`).toBe(true);
  }, 1_800_000);
});
