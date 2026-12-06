import { expect, test } from 'vitest';
import { AC, fill, gpuLevels, loadReading, mipsOf, sizes, type Level } from './helpers.ts';

const C = 0.3;

function offBy(levels: Level[], c: number): string[] {
  const off: string[] = [];
  levels.forEach((l, k) => l.values.forEach((t, i) => t.forEach((v, ch) => {
    if (!(Math.abs(v - c) <= 1e-4)) off.push(`level ${k} (${l.w}x${l.h}) texel ${i % l.w},${Math.floor(i / l.w)} channel ${ch} reads ${v}`);
  })));
  return off;
}

test(`${AC[2]} a 5x3 rgba16float texture holding c in every texel: every level of the mips.wgsl chain (5x3, 2x1, 1x1) reads c within 1e-4`, () => {
  const run = mipsOf({ format: 'rgba16float', w: 5, h: 3, texels: fill(5, 3, () => C) });
  const c = run.level0.values[0]![0]!;
  const levels = gpuLevels(run);
  console.log(`${AC[2]} GPU: c stored ${c}; levels ${sizes(levels)}; ${levels.map((l) => JSON.stringify(l.values)).join(' | ')}; ${loadReading()}`);
  expect(sizes(levels)).toBe('5x3 2x1 1x1');
  expect(offBy(levels, c)).toEqual([]);
}, 1_800_000);

test(`${AC[2]} a 5x3 texture holding c in every texel: every level of the CPU reference chain (interp.rs Image::mips) reads c within 1e-4`, () => {
  const run = mipsOf({ format: 'rgba16float', w: 5, h: 3, texels: fill(5, 3, () => C), gpu: false });
  const c = run.level0.values[0]![0]!;
  const levels = run.cpu.levels;
  console.log(`${AC[2]} CPU: c ${c}; levels ${sizes(levels)}; ${levels.map((l) => JSON.stringify(l.values)).join(' | ')}`);
  expect(sizes(levels)).toBe('5x3 2x1 1x1');
  expect(offBy(levels, c)).toEqual([]);
}, 1_800_000);
