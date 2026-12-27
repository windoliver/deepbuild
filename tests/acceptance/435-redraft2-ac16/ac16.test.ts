import { expect, test } from 'vitest';
import { none, requireMetal, useDir } from '../428/helpers.ts';
import { fetchSample } from '../435/materials-redraft-ac16/helpers.ts';
import { checkSamples, lobeTextured, useGpu } from './helpers.ts';
import { SAMPLES } from './samples.ts';

const TIMEOUT = 3_600_000;
const gpu = useGpu();
const dir = useDir();

test('AC16 #435.f0f1df8d: the six Khronos samples import with an empty dropped and render within 1% of a CPU reference that samples the same textures, at 20 pixels each', async () => {
  requireMetal();
  const samples = await Promise.all(SAMPLES.map((s) => fetchSample(s, dir())));
  const { unjudged, wrong } = checkSamples(gpu(), dir(), samples);
  none([...unjudged, ...wrong], 'the six samples');
}, TIMEOUT);

test('AC16 #435.f0f1df8d: the planted importer that drops a lobe texture fails, naming each material and the texture it lost', async () => {
  requireMetal();
  const samples = await Promise.all(SAMPLES.map((s) => fetchSample(s, dir())));
  const { unjudged, wrong } = checkSamples(gpu(), dir(), samples, 'drops_lobe_texture');
  const unnamed = lobeTextured(samples).filter(({ material, textures }) => !wrong.some((f) => f.includes(material) && textures.some((t) => f.includes(t))));
  expect({ unjudged, unnamed }, `drops_lobe_texture leaves every sample judged and fails every material with a lobe texture; the failures were:\n  ${wrong.join('\n  ')}`).toEqual({ unjudged: [], unnamed: [] });
}, TIMEOUT);
