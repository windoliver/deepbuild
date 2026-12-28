import { cpus, loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { PLAIN_LOOK, type JsonObject, type Size } from '../4392/helpers.ts';
import { AC3, median, notReference, postChainDoc, runGpu, useBuild, useDir, useGpu, writeJson } from '../4429/helpers.ts';

const build = useBuild();
const gpu = useGpu(build);
const dir = useDir();
const HD: Size = [1920, 1080];
const ROUNDS = 26;
const WARM = 3;
const CUT = 0.4;

const timedView = (doc: string): JsonObject => ({ call: 'view3d', look: PLAIN_LOOK, doc, size: HD, frames: 1, fps: 30, timings: true, capture: [] });

function chainMs(reply: JsonObject, what: string): number {
  expect(reply['code'], `${what} was drawn, not refused: ${JSON.stringify(reply).slice(0, 1500)}`).toBeUndefined();
  const frame = (reply['frames'] as JsonObject[] | undefined)?.find((f) => f['frame'] === 0);
  expect(frame, `${what}: frame 0 is reported`).toBeDefined();
  const passes = (frame!['passes_ms'] ?? {}) as Record<string, number>;
  const ops = Object.entries(passes).filter(([name]) => name.startsWith('op.'));
  const ms = ops.reduce((sum, [, v]) => sum + v, 0);
  expect(ops.length > 0 && Number.isFinite(ms) && ms > 0, `${what}: passes_ms times the chain's operator passes above 0 ms (${JSON.stringify(passes)})`).toBe(true);
  return ms;
}

describe('#4429 the five-operator post chain fused against unfused, each drawn and timed by its own view3d call', () => {
  it(`${AC3} at 1920 × 1080 on the reference Mac the fused chain's operator-pass GPU time at p50 is at least 40% under the unfused chain's`, (ctx) => {
    const off = notReference();
    if (off) return ctx.skip(`INCONCLUSIVE: ${off}; this is not a pass`);
    const bin = gpu();
    const out = dir();
    const cores = cpus().length;
    const loadBefore = loadavg()[0]!;
    const docs = [
      writeJson(out, 'unfused', postChainDoc('chain-4429-unfused', HD, 'none', false)),
      writeJson(out, 'fused', postChainDoc('chain-4429-fused', HD, 'pixel_wise', false)),
    ];
    const replies = runGpu(bin, out, Array.from({ length: ROUNDS }, () => docs.map(timedView)).flat());
    const load = Math.max(loadBefore, loadavg()[0]!);
    const kept = Array.from({ length: ROUNDS - WARM }, (_, k) => WARM + k);
    const unfused = median(kept.map((r) => chainMs(replies[2 * r]!, `the chain unfused, round ${r}`)));
    const fused = median(kept.map((r) => chainMs(replies[2 * r + 1]!, `the chain fused, round ${r}`)));
    const cut = 1 - fused / unfused;
    const reading = `fused p50 ${fused.toFixed(4)} ms vs unfused p50 ${unfused.toFixed(4)} ms over ${ROUNDS - WARM} rounds each, a ${(100 * cut).toFixed(1)}% cut (line ${100 * CUT}%), one-minute load ${load.toFixed(2)} on ${cores} cores`;
    console.log(`${AC3}: ${reading}`);
    if (cut >= CUT) return;
    if (load >= cores / 2) expect.fail(`INCONCLUSIVE: ${AC3}: ${reading}: under the line with the load at or above half the cores; this is not a pass`);
    expect.fail(`${AC3}: ${reading}: the fused chain cuts its GPU time by less than 40% at p50`);
  }, 3_600_000);
});
