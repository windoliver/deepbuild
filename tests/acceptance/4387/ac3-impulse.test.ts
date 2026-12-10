import { expect, test } from 'vitest';
import { AC, fill, gpuLevels, loadReading, mipsOf, sizes, type Level } from './helpers.ts';

const ask = { format: 'rgba16float' as const, w: 15, h: 9, texels: fill(15, 9, (x, y) => (x === 14 && y === 8 ? 1 : 0)) };

function energies(levels: Level[]): number[][] {
  return levels.slice(1).map((l) => [0, 1, 2, 3].map((ch) => l.values.reduce((s, t) => s + t[ch]!, 0) * (135 / (l.w * l.h))));
}

function energyOff(levels: Level[]): string[] {
  const off: string[] = [];
  energies(levels).forEach((e, k) => e.forEach((v, ch) => {
    if (!(Math.abs(v - 1) <= 1e-3)) off.push(`level ${k + 1} (${levels[k + 1]!.w}x${levels[k + 1]!.h}) channel ${ch} holds energy ${v.toFixed(6)}`);
  }));
  return off;
}

test(`${AC[3]} a 15x9 rgba16float texture with a unit impulse at (14, 8): the 1x1 level of the mips.wgsl chain reads 1/135 within 1e-4`, () => {
  const levels = gpuLevels(mipsOf(ask));
  const last = levels[levels.length - 1]!;
  console.log(`${AC[3]} GPU: levels ${sizes(levels)}; 1x1 reads ${JSON.stringify(last.values)} against 1/135 = ${(1 / 135).toFixed(6)}; ${loadReading()}`);
  expect(sizes(levels)).toBe('15x9 7x4 3x2 1x1');
  for (const v of last.values[0]!) expect(Math.abs(v - 1 / 135), `1x1 reads ${v}`).toBeLessThanOrEqual(1e-4);
}, 1_800_000);

test(`${AC[3]} a 15x9 rgba16float texture with a unit impulse at (14, 8): the energy of each level of the mips.wgsl chain below the first (7x4, 3x2, 1x1), its texels' sum times the 135 level-0 texels each level's texel count stands for, equals 1.0 within 1e-3`, () => {
  const levels = gpuLevels(mipsOf(ask));
  console.log(`${AC[3]} GPU energy: levels ${sizes(levels)}; ${JSON.stringify(energies(levels).map((e) => e[0]))}; ${loadReading()}`);
  expect(sizes(levels)).toBe('15x9 7x4 3x2 1x1');
  expect(energyOff(levels)).toEqual([]);
}, 1_800_000);

test(`${AC[3]} a 15x9 texture with a unit impulse at (14, 8): the 1x1 level of the CPU reference chain (interp.rs Image::mips) reads 1/135 within 1e-4`, () => {
  const levels = mipsOf({ ...ask, gpu: false }).cpu.levels;
  const last = levels[levels.length - 1]!;
  console.log(`${AC[3]} CPU: levels ${sizes(levels)}; 1x1 reads ${JSON.stringify(last.values)}`);
  expect(sizes(levels)).toBe('15x9 7x4 3x2 1x1');
  for (const v of last.values[0]!) expect(Math.abs(v - 1 / 135), `1x1 reads ${v}`).toBeLessThanOrEqual(1e-4);
}, 1_800_000);

test(`${AC[3]} a 15x9 texture with a unit impulse at (14, 8): the energy of each level of the CPU reference chain below the first (7x4, 3x2, 1x1) equals 1.0 within 1e-3`, () => {
  const levels = mipsOf({ ...ask, gpu: false }).cpu.levels;
  console.log(`${AC[3]} CPU energy: levels ${sizes(levels)}; ${JSON.stringify(energies(levels).map((e) => e[0]))}`);
  expect(sizes(levels)).toBe('15x9 7x4 3x2 1x1');
  expect(energyOff(levels)).toEqual([]);
}, 1_800_000);
