import { describe, expect, it } from 'vitest';
import { LONE_SIZE, loneSphereDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, fmt, frameAt, framesOf, idsOf, linearOf, meanOver, none, pixelsOf, runFinals, sub, uniformHdr, useDir, useGpu,
  writeJson, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const BASES: [number, string][] = [[0.25, 'diffuse_base_025'], [0.5, 'diffuse_base_050'], [1, 'diffuse_base_100']];

function loneSphere(base: number, name: string, planted?: Planted): { failures: string[]; mean: number } {
  const out = dir(); const env = uniformHdr(out);
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, name, loneSphereDoc(env.sha, base, name)), { path: { samples: 16, denoise: 'oidn' }, size: LONE_SIZE, store: sub(out, 'store'), assets: { [env.sha]: env.path } })], planted);
  const frame = frameAt(framesOf(reply!, `the ${name} sphere`), 0, `the ${name} sphere`);
  const img = linearOf(out, frame, LONE_SIZE, `the ${name} sphere`);
  const inner = pixelsOf(idsOf(out, frame, `the ${name} sphere`), LONE_SIZE, 'sphere', 3);
  expect(inner.length, `the ${name} sphere covers pixels more than 2 px inside its silhouette`).toBeGreaterThan(2000);
  const off = inner.flatMap(([x, y]) => [0, 1, 2].filter((c) => !(Math.abs(img.at(x, y, c) - base) <= 0.01 * base)).map((c) => `(${x}, ${y}) ${'rgb'[c]} ${fmt(img.at(x, y, c))}`));
  const failures = off.length ? [`sphere (material ${name}): ${off.length} pixel channels are off its base color ${base} by more than 1%, among them ${off.slice(0, 6).join(', ')}`] : [];
  return { failures, mean: (meanOver(img, inner, 0) + meanOver(img, inner, 1) + meanOver(img, inner, 2)) / 3 };
}

describe(`${AC[12]} the denoiser keeps a diffuse sphere at its base color`, () => {
  it(`${AC[12]} a lone diffuse sphere at base color 0.25, 0.5 and 1, denoised at 16 samples, reads its base color within 1% in every pixel more than 2 px inside its silhouette`, () => {
    none(BASES.flatMap(([base, name]) => loneSphere(base, name).failures), 'the lone diffuse spheres, denoised');
  }, TIMEOUT);

  it(`${AC[12]} planted denoise_multiplies_albedo_again renders the 0.5 sphere at 0.25 and fails, naming the material`, () => {
    const planted = loneSphere(0.5, 'diffuse_base_050', 'denoise_multiplies_albedo_again');
    expect(Math.abs(planted.mean - 0.25), `the 0.5 sphere reads ${fmt(planted.mean)}, about 0.25, when the denoise step multiplies by the albedo again`).toBeLessThan(0.0125);
    failsNaming(planted.failures, ['diffuse_base_050'], 'a denoise step that multiplies its output by the albedo again');
  }, TIMEOUT);
});
