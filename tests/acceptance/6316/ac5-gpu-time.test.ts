import { loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeMachine } from '../../../scripts/benchmark.mjs';
import { look } from '../178/helpers.ts';
import { TIMEOUT, fmt, framesOf, inconclusive, judgeReading, num, runGpu, useDir, useGpu, type Drawn } from '../2773/helpers.ts';
import { hallOfCoatedSteel } from './fixtures.ts';
import { AC, mergeBaseGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const FRAMES = 40;
const KEPT = 30;
const PAIRS = 5;
const AT_MOST = 2;
const WHAT = 'a 1,920 × 1,080 frame of coated steel under one 1 × 1 m lamp, its GPU time over the merge base\'s';

const middleOf = (values: readonly number[]): number => { const sorted = [...values].sort((a, b) => a - b); const half = sorted.length / 2; return (sorted[Math.ceil(half) - 1]! + sorted[Math.floor(half)]!) / 2; };
function gpuMsAFrame(bin: string, out: string, hall: Drawn, what: string): number {
  const [reply] = runGpu(bin, out, [{ call: 'view3d', doc: hall.doc, look: look(), size: hall.size, frames: FRAMES, fps: 30, timings: true, capture: [] }]);
  const kept = framesOf(reply!, what).slice(FRAMES - KEPT).map((frame, k) => num(frame['gpu_ms'], `${what}: gpu_ms of kept frame ${k}`));
  expect([kept.length, kept.filter((ms) => ms > 0).length], `${what}: ${KEPT} frames kept, each drawn on the GPU`).toEqual([KEPT, KEPT]);
  return middleOf(kept);
}

describe(`${AC[5]} the GPU time of one 1 × 1 m lamp on a full 1080p frame of coated metal beside the merge base's`, () => {
  it(`${AC[5]} the frame takes at most twice the merge base's GPU time, the middle of five pairs that alternate`, () => {
    const machine = judgeMachine(fingerprint());
    const [mine, base] = [gpu(), mergeBaseGpu()];
    const out = dir(); const hall = hallOfCoatedSteel(out);
    const [loadBefore, mark] = [loadavg()[0]!, idleMark()];
    const [timeBase, timeMine] = [() => gpuMsAFrame(base, out, hall, 'the merge base'), () => gpuMsAFrame(mine, out, hall, 'this build')];
    const pairs = Array.from({ length: PAIRS }, (_, k) => (k % 2 === 0 ? { base: timeBase(), mine: timeMine() } : { mine: timeMine(), base: timeBase() }));
    const idleCores = idleSince(mark);
    const judged = judgeReading({ what: WHAT, value: middleOf(pairs.map((pair) => pair.mine / pair.base)), limit: AT_MOST, machine, idleCores });
    const told = `${judged.said}; pairs ${pairs.map((pair) => `${fmt(pair.mine)} over ${fmt(pair.base)} ms`).join(', ')}; 1-minute load ${loadBefore.toFixed(1)} to ${loadavg()[0]!.toFixed(1)}`;
    console.log(`${AC[5]}: ${judged.status} ${told}`);
    if (judged.status === 'INCONCLUSIVE') inconclusive(told);
    expect(judged.status, told).toBe('PASS');
  }, 2 * TIMEOUT);
});
