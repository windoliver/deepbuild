import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, fmt, none, runSampler, useDir, useGpu, type Planted } from './helpers.ts';
import { samplerValue } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const EXACT = (Math.E - 1) * Math.sin(1);
const integrand = (u: number, v: number): number => Math.exp(u) * Math.cos(v);
const PIXELS: [number, number][] = Array.from({ length: 1024 }, (_, k) => [k % 32, Math.floor(k / 32)]);

function rmsFall(planted?: Planted): number {
  const value = runSampler(gpu(), dir(), { seed: 178, frame: 3, pixels: PIXELS, samples: 256, groups: 1 }, planted);
  const rms = (n: number): number => {
    let sq = 0;
    PIXELS.forEach((_, p) => {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += integrand(value(p, i, 0, 0) / 2 ** 32, value(p, i, 0, 1) / 2 ** 32);
      sq += (sum / n - EXACT) ** 2;
    });
    return Math.sqrt(sq / PIXELS.length);
  };
  return rms(16) / rms(256);
}

describe(`${AC[18]} the sampler converges faster than independent samples and equals its CPU reference`, () => {
  it(`${AC[18]} on e^u cos v over the unit square, RMS error over 1,024 pixels falls at least 8× from 16 to 256 samples`, () => {
    const fall = rmsFall();
    expect(fall, `RMS error fell ${fmt(fall)}× from 16 to 256 samples`).toBeGreaterThanOrEqual(8);
  }, TIMEOUT);

  it(`${AC[18]} the GPU sampler equals the CPU reference bit for bit over 4,096 invocations`, () => {
    const seed = 2 ** 40 + 12_345; const frame = 27;
    const pixels: [number, number][] = Array.from({ length: 16 }, (_, k) => [3 + 97 * k, 1 + 61 * k]);
    const value = runSampler(gpu(), dir(), { seed, frame, pixels, samples: 256, groups: 2 });
    const failures: string[] = [];
    pixels.forEach(([x, y], p) => {
      for (let i = 0; i < 256; i++) for (let g = 0; g < 2; g++) for (const d of [0, 1] as const) {
        const want = samplerValue(seed, frame, x, y, i, g, d); const got = value(p, i, g, d);
        if (got !== want) failures.push(`pixel (${x}, ${y}) sample ${i} group ${g} dimension ${d}: ${got.toString(16)} on the GPU, ${want.toString(16)} on the CPU`);
      }
    });
    none(failures, 'the GPU sampler against the CPU reference');
  }, TIMEOUT);

  it(`${AC[18]} planted sampler_hash_per_sample falls about 4× and fails`, () => {
    const fall = rmsFall('sampler_hash_per_sample');
    expect(fall, `the per-sample hash's RMS error fell ${fmt(fall)}×`).toBeLessThan(8);
    expect(fall, `the per-sample hash's RMS error fell ${fmt(fall)}×, about 4×`).toBeGreaterThan(2.5);
  }, TIMEOUT);
});
