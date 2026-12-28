import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEEP_GPU, LOOK, RENDER, answers, arr, compareToGolden, decodePng, gpuReplies, maskDoc, needsMac, obj, outPng, rampExcess, str, useBuilds, useDir,
  type Image, type JsonObject, type MaskFixture,
} from './helpers.ts';

const builds = useBuilds([DEEP_GPU, RENDER]);
const dir = useDir('deep-4368-masks-');
const MASKS = ['alpha', 'luminance', 'feather'] as const;

function golden(out: string, kind: MaskFixture): Image {
  const line = { out: join(out, `${kind}.golden.png`), doc: maskDoc(kind), look: LOOK };
  const [answer] = answers(builds.bin(RENDER), ['raster'], [line]);
  expect(answer!['ok'], `raster drew the ${kind} golden: ${JSON.stringify(answer)}`).toBe(true);
  expect(obj(answer!['renderer'], 'raster: renderer'), 'the golden is Vello CPU, f32, scalar').toMatchObject({ name: 'vello_cpu', pipeline: 'f32', simd: 'scalar' });
  return decodePng(readFileSync(line.out));
}

function gpuLayerPictures(out: string, kinds: readonly MaskFixture[], planted: string[] = []): Map<MaskFixture, { path: unknown; image: Image | null; refusal: unknown }> {
  const calls: JsonObject[] = kinds.map((k) => ({ call: 'layers', doc: maskDoc(k), look: LOOK, by: ['gpu_layer'] }));
  const replies = gpuReplies(builds.bin(DEEP_GPU), out, calls, planted);
  const got = new Map<MaskFixture, { path: unknown; image: Image | null; refusal: unknown }>();
  kinds.forEach((k, i) => {
    const layer = obj(arr(replies[i]!['layers'], `${k}: layers`)[0], `${k}: layer main`);
    const side = obj(obj(layer['drawn'], `${k}: drawn`)['gpu_layer'], `${k}: drawn.gpu_layer`);
    got.set(k, { path: layer['path'], image: side['ok'] === false ? null : outPng(out, str(side['png'], 'png'), `${k}: the GPU layer's picture`), refusal: side['ok'] === false ? side : null });
  });
  return got;
}

describe('C1 alpha, luminance and feathered masks draw natively on the GPU and match the Vello CPU goldens', () => {
  it('C1 the 2D renderer reports its mask layers on: renderer2d answers mask_layers true from a renderer that is not vello_gpu', () => {
    needsMac();
    const [reply] = gpuReplies(builds.bin(DEEP_GPU), dir(), [{ call: 'renderer2d' }]);
    expect(reply!['mask_layers'], 'MASK_LAYERS is true').toBe(true);
    expect(str(obj(reply!['renderer'], 'renderer2d: renderer')['name'], 'renderer.name'), 'the live 2D renderer is the unified one').not.toMatch(/^vello_gpu/);
  }, 1_800_000);

  it('C1 the live view draws each mask on the GPU layer, never refusing it module_missing, within 1/255 per channel of its Vello CPU golden', () => {
    needsMac();
    const out = dir();
    const drawn = gpuLayerPictures(out, MASKS);
    const problems: string[] = [];
    for (const k of MASKS) {
      const { path, image, refusal } = drawn.get(k)!;
      if (path !== 'gpu_layer') problems.push(`${k}: the live view's path is ${JSON.stringify(path)}, not gpu_layer`);
      if (!image) { problems.push(`${k}: the GPU layer refused the mask: ${JSON.stringify(refusal)}`); continue; }
      const m = compareToGolden(image, golden(out, k));
      if (m.worst > 1) problems.push(`${k}: ${m.pixels} pixels more than 1/255 from the golden; worst ${m.worst} codes at ${JSON.stringify(m.at)}`);
    }
    expect(problems).toEqual([]);
  }, 1_800_000);

  it('C1 a three-stop OKLab ramp on the GPU layer is within 1/255 of its golden and within 0.001 ΔEOK of the exact OKLab ramp past 8-bit rounding', () => {
    needsMac();
    const out = dir();
    const { image, refusal } = gpuLayerPictures(out, ['oklab']).get('oklab')!;
    expect(refusal, 'the GPU layer draws the ramp').toBeNull();
    const m = compareToGolden(image!, golden(out, 'oklab'));
    expect(m.worst, `worst ${m.worst} codes at ${JSON.stringify(m.at)} against the golden`).toBeLessThanOrEqual(1);
    const excess = rampExcess(image!);
    expect(excess.worst, `the GPU ramp's worst ΔEOK past rounding is ${excess.worst.toFixed(5)} at column ${excess.at}`).toBeLessThanOrEqual(0.001);
  }, 1_800_000);

  it('C1 a planted compositor that skips feathering fails the feathered mask\'s golden', () => {
    needsMac();
    const out = dir();
    const { image, refusal } = gpuLayerPictures(out, ['feather'], ['--planted', 'mask_skips_feather']).get('feather')!;
    expect(refusal, 'the planted compositor still draws the mask').toBeNull();
    const m = compareToGolden(image!, golden(out, 'feather'));
    expect(m.worst, `the hard-edged mask is more than 1/255 off the feathered golden (worst ${m.worst} at ${JSON.stringify(m.at)})`).toBeGreaterThan(1);
  }, 1_800_000);

  it('C1 a planted compositor that takes a luminance mask\'s alpha fails the luminance golden', () => {
    needsMac();
    const out = dir();
    const { image, refusal } = gpuLayerPictures(out, ['luminance'], ['--planted', 'mask_luminance_as_alpha']).get('luminance')!;
    expect(refusal, 'the planted compositor still draws the mask').toBeNull();
    const m = compareToGolden(image!, golden(out, 'luminance'));
    expect(m.worst, `the alpha-read mask is more than 1/255 off the luminance golden (worst ${m.worst} at ${JSON.stringify(m.at)})`).toBeGreaterThan(1);
  }, 1_800_000);
});
