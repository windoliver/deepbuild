import { expect, test } from 'vitest';
import { AC, fill, gpuLevels, loadReading, mipsOf, sizes, worst, type Format, type Texel } from './helpers.ts';

const QUANTUM: Record<Format, number> = { rgba16float: 2 ** -11, rgba8unorm: 1 / 255 };

function disagreements(format: Format, w: number, h: number, texels?: Texel[]): string[] {
  const run = mipsOf({ format, w, h, ...(texels ? { texels } : {}) });
  const gpu = gpuLevels(run);
  const cpu = run.cpu.levels;
  const off: string[] = [];
  if (sizes(gpu) !== sizes(cpu)) off.push(`${format}: the GPU chain is ${sizes(gpu)}, the CPU reference's ${sizes(cpu)}`);
  gpu.forEach((l, k) => {
    const c = cpu[k];
    if (!c) return;
    const most = worst(l.values, c.values);
    const allowed = k * QUANTUM[format] + 1e-6;
    if (!(most <= allowed)) off.push(`${format} level ${k} (${l.w}x${l.h}): GPU and CPU differ by up to ${most.toFixed(6)}, over ${allowed.toFixed(6)}; GPU ${JSON.stringify(l.values.slice(0, 2))} CPU ${JSON.stringify(c.values.slice(0, 2).map((t) => t.map((v) => Number(v.toFixed(6)))))}`);
  });
  return off;
}

test(`${AC[5]} a 15x9 texture of a fixed pattern: the mips.wgsl chain and the CPU reference chain (interp.rs Image::mips) agree at every level within format quantization, in rgba16float and rgba8unorm`, () => {
  const off = [...disagreements('rgba16float', 15, 9), ...disagreements('rgba8unorm', 15, 9)];
  console.log(`${AC[5]} 15x9: ${off.length ? off.join('; ') : 'agree'}; ${loadReading()}`);
  expect(off).toEqual([]);
}, 1_800_000);

test(`${AC[5]} the 3x3 border texture (1.0 where x = 2 or y = 2): the mips.wgsl chain and the CPU reference chain agree at every level within format quantization, in rgba16float and rgba8unorm`, () => {
  const border = fill(3, 3, (x, y) => (x === 2 || y === 2 ? 1 : 0));
  const off = [...disagreements('rgba16float', 3, 3, border), ...disagreements('rgba8unorm', 3, 3, border)];
  console.log(`${AC[5]} 3x3: ${off.length ? off.join('; ') : 'agree'}; ${loadReading()}`);
  expect(off).toEqual([]);
}, 1_800_000);

test(`${AC[5]} a 16x16 texture of a fixed pattern: the mips.wgsl chain and the CPU reference chain agree at every level within format quantization, in rgba16float and rgba8unorm`, () => {
  const off = [...disagreements('rgba16float', 16, 16), ...disagreements('rgba8unorm', 16, 16)];
  console.log(`${AC[5]} 16x16: ${off.length ? off.join('; ') : 'agree'}; ${loadReading()}`);
  expect(off).toEqual([]);
}, 1_800_000);
