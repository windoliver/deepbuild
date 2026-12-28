import { cpus, loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { AC3, liveCall, median, notReference, operatorPassesByFrame, postChainDoc, runGpu, useBuild, useDir, useGpu, writeJson, type Size } from './helpers.ts';

const build = useBuild();
const gpu = useGpu(build);
const dir = useDir();
const HD: Size = [1920, 1080];
const FRAMES = 46;
const WARM = 6;
const CUT = 0.4;

function chainNsPerFrame(reply: Parameters<typeof operatorPassesByFrame>[0], session: string, what: string): number[] {
  const frames = operatorPassesByFrame(reply, session, what).slice(WARM);
  expect(frames.length, `${what}: at least 20 frames after the warm-up report the chain's GPU passes`).toBeGreaterThanOrEqual(20);
  return frames.map((passes, k) => {
    const ns = passes.reduce((sum, p) => sum + p.ns, 0);
    expect(Number.isFinite(ns) && ns > 0, `${what}, frame ${WARM + k}: the chain's passes have GPU timestamps (${ns} ns)`).toBe(true);
    return ns;
  });
}

describe('#4429 the five-operator post chain fused against unfused, timed on the GPU', () => {
  it(`${AC3} at 1920 × 1080 on the reference Mac the fused chain's GPU time at p50 is at least 40% under the unfused chain's`, (ctx) => {
    const off = notReference();
    if (off) return ctx.skip(`INCONCLUSIVE: ${off}; this is not a pass`);
    const bin = gpu();
    const out = dir();
    const cores = cpus().length;
    const loadBefore = loadavg()[0]!;
    const replies = runGpu(bin, out, [
      liveCall(writeJson(out, 'unfused-live', postChainDoc('chain-4429-unfused', HD, 'none', true)), HD, 'unfused', FRAMES),
      liveCall(writeJson(out, 'fused-live', postChainDoc('chain-4429-fused', HD, 'pixel_wise', true)), HD, 'fused', FRAMES),
    ]);
    const load = Math.max(loadBefore, loadavg()[0]!);
    const unfused = median(chainNsPerFrame(replies[0]!, 'unfused', 'the chain unfused'));
    const fused = median(chainNsPerFrame(replies[1]!, 'fused', 'the chain fused'));
    const cut = 1 - fused / unfused;
    const reading = `fused p50 ${(fused / 1e6).toFixed(3)} ms vs unfused p50 ${(unfused / 1e6).toFixed(3)} ms, a ${(100 * cut).toFixed(1)}% cut (line ${100 * CUT}%), one-minute load ${load.toFixed(2)} on ${cores} cores`;
    console.log(`${AC3}: ${reading}`);
    if (cut >= CUT) return;
    if (load >= cores / 2) expect.fail(`INCONCLUSIVE: ${AC3}: ${reading}: under the line with the load at or above half the cores; this is not a pass`);
    expect.fail(`${AC3}: ${reading}: the fused chain cuts its GPU time by less than 40% at p50`);
  }, 3_600_000);
});
