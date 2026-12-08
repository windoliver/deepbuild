import { describe, expect, it } from 'vitest';
import {
  AC3, OPERATORS, operatorPassesByFrame, liveCall, postChainDoc, preTone, requireMetal, runGpu, useBuild, useDir, useGpu, view3dCall, writeJson,
  type F32Image, type Size,
} from './helpers.ts';

const build = useBuild();
const gpu = useGpu(build);
const dir = useDir();
const SIZE: Size = [240, 120];

function offPixels(a: F32Image, b: F32Image, by: number): { count: number; worst: number; first: string } {
  let count = 0;
  let worst = 0;
  let first = '';
  for (let y = 0; y < SIZE[1]; y++) {
    for (let x = 0; x < SIZE[0]; x++) {
      const p = a.at(x, y);
      const q = b.at(x, y);
      const d = Math.max(...p.map((v, i) => (Number.isFinite(v) && Number.isFinite(q[i]!) ? Math.abs(v - q[i]!) : Infinity)));
      worst = Math.max(worst, d);
      if (d > by) {
        count++;
        if (!first) first = `pixel (${x}, ${y}): fused (${p.map((v) => v.toFixed(5)).join(', ')}) vs unfused (${q.map((v) => v.toFixed(5)).join(', ')})`;
      }
    }
  }
  return { count, worst, first };
}

describe('#4429 the five-operator post chain fused on the GPU renderer', () => {
  it(`${AC3} the chain runs as at most 2 full-screen passes, down from 5 unfused, and its pre_tone is within 1/255 of the unfused chain's on every channel of every pixel`, () => {
    requireMetal();
    const bin = gpu();
    const out = dir();
    const replies = runGpu(bin, out, [
      view3dCall(writeJson(out, 'fused', postChainDoc('chain-4429-fused', SIZE, 'pixel_wise', false)), SIZE),
      view3dCall(writeJson(out, 'unfused', postChainDoc('chain-4429-unfused', SIZE, 'none', false)), SIZE),
      liveCall(writeJson(out, 'fused-live', postChainDoc('chain-4429-fused', SIZE, 'pixel_wise', true)), SIZE, 'fused', 2),
      liveCall(writeJson(out, 'unfused-live', postChainDoc('chain-4429-unfused', SIZE, 'none', true)), SIZE, 'unfused', 2),
    ]);
    const fused = preTone(out, replies[0]!, SIZE, 'the chain, fused');
    const unfused = preTone(out, replies[1]!, SIZE, 'the chain, unfused');
    const fusedPasses = operatorPassesByFrame(replies[2]!, 'fused', 'the chain fused, live')[0] ?? [];
    const unfusedPasses = operatorPassesByFrame(replies[3]!, 'unfused', 'the chain unfused, live')[0] ?? [];
    const off = offPixels(fused, unfused, 1 / 255);
    const shown = (passes: { operators: string[] }[]): string => JSON.stringify(passes.map((p) => p.operators));
    console.log(`${AC3}: fused passes ${shown(fusedPasses)}; unfused passes ${shown(unfusedPasses)}; fused vs unfused worst ${(off.worst * 255).toFixed(3)}/255 on ${off.count} of ${SIZE[0] * SIZE[1]} px past 1/255`);
    const problems: string[] = [];
    if (JSON.stringify(unfusedPasses.map((p) => p.operators)) !== JSON.stringify(OPERATORS.map((op) => [op]))) problems.push(`the unfused chain runs ${shown(unfusedPasses)}, not the five operators one pass each`);
    if (fusedPasses.length === 0 || fusedPasses.length > 2) problems.push(`the fused chain runs ${fusedPasses.length} full-screen passes, not 1 or 2: ${shown(fusedPasses)}`);
    if (JSON.stringify(fusedPasses.flatMap((p) => p.operators)) !== JSON.stringify(OPERATORS)) problems.push(`the fused chain's passes run ${shown(fusedPasses)}, not the five operators once each in order`);
    if (off.count > 0) problems.push(`fused is more than 1/255 from unfused on ${off.count} px, worst ${(off.worst * 255).toFixed(3)}/255; first ${off.first}`);
    expect(problems, problems.join('\n')).toEqual([]);
  }, 3_600_000);
});
