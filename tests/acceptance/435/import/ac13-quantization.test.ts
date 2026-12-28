import { describe, it } from 'vitest';
import { failsNaming, none, useDir, useGpu } from '../../423/helpers.ts';
import { QUANT_SCALE, SHORTS, quantizedGlb } from './fixtures.ts';
import { AC, TIMEOUT, admittedMesh, arr, num, probeOne, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

const dequantized = SHORTS.map((s) => QUANT_SCALE * Math.max(s / 32767, -1));
const WANT = [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => pick(...dequantized.filter((_, i) => i % 3 === k))));

function boundsFailures(planted?: Planted): string[] {
  const entry = probeOne(gpu(), dir(), quantizedGlb(), 'the quantized pebble', planted);
  if (entry['code'] !== undefined) return [`the probe refuses the quantized pebble (${String(entry['code'])}: ${String(entry['what'])}) where it reads it without convert`];
  const mesh = admittedMesh(entry, 'the quantized pebble');
  const got = arr(mesh['bounds'], 'probe.mesh.bounds').map((corner, c) => arr(corner, `bounds[${c}]`).map((v, k) => num(v, `bounds[${c}][${k}]`)));
  const failures: string[] = [];
  WANT.forEach((corner, c) => corner.forEach((want, k) => {
    const have = got[c]?.[k];
    if (have === undefined || Math.abs(have - want) > 2.4e-7 * Math.abs(want) + 1e-12) failures.push(`the pebble's bounds[${c}][${k}] read ${have} m, not the dequantized ${want} m within f32 rounding`);
  }));
  return failures;
}

describe(`${AC[13]} KHR_mesh_quantization's int16 normalized positions are read by the probe without convert`, () => {
  it(`${AC[13]} a .glb requiring KHR_mesh_quantization with int16 normalized positions under a node scale reads its positions as the dequantized floats`, () => {
    none(boundsFailures(), 'the probe reads the int16 normalized positions as their dequantized floats');
  }, TIMEOUT);

  it(`${AC[13]} a planted probe that reads the shorts unnormalized makes the mesh 32,767 times too large and fails`, () => {
    failsNaming(boundsFailures('quantized_unnormalized'), ['bounds'], 'the pebble under quantized_unnormalized');
  }, TIMEOUT);
});
