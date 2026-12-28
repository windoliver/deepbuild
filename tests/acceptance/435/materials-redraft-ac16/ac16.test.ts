import { describe, expect, it } from 'vitest';
import { none, requireMetal, useDir, useGpu } from '../../428/helpers.ts';
import { AC16, checkSamples, fetchSample, singleLobeTextures, type Fetched } from './helpers.ts';
import { SAMPLES } from './samples.ts';

const bin = useGpu();
const dir = useDir();

describe(`${AC16} lobe textures in six Khronos samples`, () => {
  it(`${AC16} IridescenceLamp, AnisotropyBarnLamp, SpecularTest, AttenuationTest, TransmissionTest and SheenChair, fetched by hash on first use, import with an empty dropped and render within 1% of a CPU reference that samples the same textures at 20 sampled pixels each`, async () => {
    requireMetal();
    const out = dir();
    const samples: Fetched[] = [];
    for (const s of SAMPLES) samples.push(await fetchSample(s, out));
    none(await checkSamples(bin(), out, samples), 'the six samples import with nothing dropped and render within 1% of the CPU reference');
  }, 3_600_000);

  it(`${AC16} a planted importer that drops each material's first lobe texture fails, naming the material and the texture`, async () => {
    requireMetal();
    const out = dir();
    const samples: Fetched[] = [];
    for (const s of SAMPLES) samples.push(await fetchSample(s, out));
    const failures = await checkSamples(bin(), out, samples, 'drops_lobe_texture');
    const named = singleLobeTextures(samples);
    expect(named.length, 'the six samples hold materials with exactly one lobe texture').toBeGreaterThan(0);
    for (const { material, texture } of named) {
      expect(failures.some((f) => f.includes(material) && f.includes(texture)), `--planted drops_lobe_texture: a failure names ${material} and ${texture}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
    }
  }, 3_600_000);
});
