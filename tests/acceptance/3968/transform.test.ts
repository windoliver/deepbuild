import { describe, it } from 'vitest';
import { type F32, failsNaming, none, requireGpu, useBins, useOut, writeF32 } from '../464/helpers.ts';
import { AC, type Cube, LIFT, SAMPLES, cube, deepGpu, pin, samples, statusUntouched, tetrahedral, tone, toned } from './helpers.ts';

const bins = useBins(['deep-gpu']);
const out = useOut();

function offReference(where: string, output: F32, lut: Cube, input: Float32Array): string[] {
  const problems: string[] = [];
  for (let i = 0; i < SAMPLES[0] * SAMPLES[1]; i++) {
    const rgb = [0, 1, 2].map((c) => input[i * 4 + c]!);
    const want = tetrahedral(lut, rgb);
    for (let c = 0; c < 3; c++) {
      const got = output.rgba[i * 4 + c]!;
      const d = Math.abs(got - want[c]!);
      if (!(d <= 1e-4)) problems.push(`${where}: triplet ${i} (${rgb.map((v) => v.toFixed(6)).join(', ')}) channel ${c}: ${got} where the f64 tetrahedral reference gives ${want[c]!.toFixed(7)}, ${d.toExponential(2)} apart`);
    }
  }
  return problems;
}

describe(`${AC[1]} a pinned 33³ .cube LUT matches the f64 tetrahedral reference and leaves protected status pixels byte-for-byte`, () => {
  it(`${AC[1]} the 33³ LUT over 1,000 seeded linear triplets matches the f64 tetrahedral reference within 1e-4 on the GPU and on the CPU renderer`, () => {
    requireGpu();
    const dir = out();
    const lut = cube(33, LIFT, 'lift');
    const pinned = pin(dir, 'lift.cube', lut.text);
    const rgba = samples();
    const input = writeF32(dir, 'samples.f32', rgba);
    const [gpu] = deepGpu(bins.bin('deep-gpu'), [{ out: dir, calls: [tone(input, pinned, 'gpu')] }])[0]!;
    const [cpu] = deepGpu(bins.bin('deep-gpu'), [{ out: dir, calls: [tone(input, pinned, 'cpu')] }], { backend: 'noop' })[0]!;
    const problems = [
      ...offReference('on the GPU', toned(dir, gpu!, 'the tone call on the GPU'), lut, rgba),
      ...offReference('on the CPU renderer', toned(dir, cpu!, 'the tone call on the CPU renderer, with no GPU'), lut, rgba),
    ];
    none(problems, `${AC[1]} the LUT against the f64 tetrahedral reference (${problems.length} channels off)`);
  });

  it(`${AC[1]} the bound film drawn through the 33³ LUT keeps every protected status pixel byte-for-byte`, () => {
    requireGpu();
    none(statusUntouched(bins.bin('deep-gpu'), out()), `${AC[1]} protected status pixels`);
  });
});

describe(`${AC[4]} a transform applied after status-mark compositing fails criterion 1`, () => {
  it(`${AC[4]} the planted transform_after_status_marks fails criterion 1 on the status pixel hash`, () => {
    requireGpu();
    failsNaming(statusUntouched(bins.bin('deep-gpu'), out(), 'transform_after_status_marks'), ['status pixel hash'], 'transform_after_status_marks');
  });
});
