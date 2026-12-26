import { loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { HD, MAPPING, drawing, grid } from './fixtures.ts';
import { AC, arr, estimated, frameOf, inconclusive, isObject, none, obj, pricedByGeometryPixels, requireMetal, runGpu, shown, useBin, useDir } from './helpers.ts';

const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();
const RESAMPLE_MS = 0.3;
const FRAMES = 40;
const WARM = 10;
const RUNS = 5;
const NS_PER_PX = 10;
interface Verdict { status: string; reason?: string }

function resampleMs(): number {
  const out = dir();
  const [reply] = runGpu(gpu(), out, [drawing(out, grid({ mapping: MAPPING }), { frames: FRAMES, fps: 30, from: 0, capture: [], targets: [], timings: true })]);
  frameOf(reply!, 'the timed grid');
  const ms = arr(reply!['frames'], 'the timed frames').slice(WARM).map((f, i) => {
    const passes = Object.entries(obj(obj(f, `frames[${i}]`)['passes_ms'], `frames[${i}].passes_ms`)).filter(([name]) => /resample/.test(name));
    expect(passes.length, `frame ${i} times one resample pass: ${shown(passes)}`).toBe(1);
    return Number(passes[0]![1]);
  }).sort((a, b) => a - b);
  return ms[Math.floor(ms.length / 2)]!;
}

describe(`${AC[10]} what a mapped lens costs`, () => {
  it(`${AC[10]} the resample pass costs under 0.3 ms at 1080p, a reading that counts only on the reference Mac at rest`, () => {
    requireMetal();
    const runs: number[] = []; const loads: { start: number; end: number }[] = []; const idle: (number | null)[] = [];
    resampleMs();
    for (let k = 0; k < RUNS; k++) {
      const mark = idleMark(); const start = loadavg()[0]!;
      runs.push(resampleMs());
      idle.push(idleSince(mark)); loads.push({ start, end: loadavg()[0]! });
    }
    const verdict = judgeLimit({ limit: RESAMPLE_MS, runs, fingerprint: fingerprint(), loads, idle }) as Verdict;
    const said = `the resample pass at 1080p took ${runs.map((ms) => ms.toFixed(3)).join(', ')} ms against ${RESAMPLE_MS} ms, load ${loads.map((l) => l.end.toFixed(0)).join(', ')}`;
    console.log(`${AC[10]}: ${verdict.status} ${said}`);
    if (verdict.status === 'INCONCLUSIVE' || verdict.status === 'BLOCKED') inconclusive(`${said}: ${verdict.reason}`);
    expect(verdict.status, `${said}: ${verdict.reason ?? ''}`).toBe('PASS');
  });

  it(`${AC[10]} the estimate counts 1.83 times the frame's pixels for the flat view, and a document the flat view puts over its class is refused with the lens among its top three costs`, () => {
    const out = dir(); const coefficients = pricedByGeometryPixels(out, NS_PER_PX);
    const priced = (mapped: boolean, budget: { class: string; frame_gpu_ms?: number }): ReturnType<typeof estimated> =>
      estimated(show(), out, grid(mapped ? { mapping: MAPPING } : {}, { budget }), coefficients);
    const [flat, mapped] = [priced(false, { class: 'export' }), priced(true, { class: 'export' })];
    const frameMs = (NS_PER_PX * HD[0] * HD[1]) / 1e6;
    const counted = 1 + (mapped.gpuMs - flat.gpuMs) / frameMs;
    const cap = { class: 'export', frame_gpu_ms: flat.gpuMs + 0.4 * frameMs };
    const [under, over] = [priced(false, cap), priced(true, cap)];
    const refusal = over.errors.find((e) => e.code === 'over_budget');
    none([
      ...(flat.outcome === 'presented' && under.outcome === 'presented' ? [] : [`the flat grid is ${flat.outcome}, and ${under.outcome} under a cap 0.4 frames over its estimate: ${shown(under.reply)}`]),
      ...(Math.abs(counted - 1.83) <= 0.03 ? [] : [`the estimate counts ${counted.toFixed(3)} times the frame's pixels, not 1.83: ${mapped.gpuMs} ms mapped, ${flat.gpuMs} ms flat, ${frameMs} ms a frame of pixels`]),
      ...(over.outcome === 'refused' && refusal ? [] : [`the mapped grid is ${over.outcome} under the cap, with no over_budget: ${shown(over.reply)}`]),
      ...(refusal && refusal.ids.length <= 3 && refusal.ids.some((id) => /lens/i.test(id)) ? [] : [`the refusal's top costs are ${shown(refusal?.ids)}, with no lens among them`]),
      ...(isObject(refusal?.actual) && Number(refusal.actual['gpu_ms']) > cap.frame_gpu_ms ? [] : [`the refusal's estimate is ${shown(refusal?.actual)}, not over ${cap.frame_gpu_ms} ms of GPU`]),
    ], 'the estimate of the 96° stereographic grid');
  });
});
