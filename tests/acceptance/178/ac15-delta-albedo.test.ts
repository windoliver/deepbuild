import { describe, expect, it } from 'vitest';
import { CHECKER_SIZE, checkerDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, fmt, frameAt, framesOf, idsOf, linearOf, luminance, none, pixelsOf, runFinals, sub, uniformHdr, useDir, useGpu,
  writeJson, type PathFields, type Planted, type Rgb32,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SEEN: [string, string, string][] = [['slab', 'clear_glass', 'through the glass slab'], ['mirror', 'mirror_metal', 'in the mirror']];

function contrasts(path: PathFields, planted?: Planted): Map<string, number> {
  const out = dir(); const env = uniformHdr(out);
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'checker', checkerDoc(env.sha)), { path, size: CHECKER_SIZE, store: sub(out, 'store'), assets: { [env.sha]: env.path } })], planted);
  const frame = frameAt(framesOf(reply!, 'the checker floor'), 0, 'the checker floor');
  const img = linearOf(out, frame, CHECKER_SIZE, 'the checker floor'); const ids = idsOf(out, frame, 'the checker floor');
  return new Map(SEEN.map(([id]) => {
    const inner = pixelsOf(ids, CHECKER_SIZE, id, 2);
    expect(inner.length, `the ${id} covers pixels well inside its outline`).toBeGreaterThan(400);
    return [id, edgeContrast(img, inner)];
  }));
}
function edgeContrast(img: Rgb32, pixels: [number, number][]): number {
  let sum = 0;
  for (const [x, y] of pixels) sum += Math.abs(luminance(img, x + 1, y) - luminance(img, x, y)) + Math.abs(luminance(img, x, y + 1) - luminance(img, x, y));
  return sum / (2 * pixels.length);
}
function againstReference(planted?: Planted): string[] {
  const reference = contrasts({ samples: 4096, denoise: 'none' });
  const denoised = contrasts({ samples: 16, denoise: 'oidn' }, planted);
  return SEEN.flatMap(([id, material, where]) => {
    const want = reference.get(id)!; const got = denoised.get(id)!;
    return Math.abs(got - want) <= 0.1 * want ? [] : [`${where} (material ${material}): the checker's edge contrast is ${fmt(got)} denoised at 16 samples, ${fmt(want)} at 4,096 samples undenoised`];
  });
}

describe(`${AC[15]} the denoiser keeps the checker seen through glass and in a mirror`, () => {
  it(`${AC[15]} at 16 samples with denoise oidn the checker's edge contrast through the glass slab and in the mirror is within 10% of a 4,096-sample undenoised reference`, () => {
    none(againstReference(), 'the denoised checker through glass and in the mirror');
  }, TIMEOUT);

  it(`${AC[15]} planted denoise_albedo_one_at_delta_hit lets the denoiser blur the checker and fails, naming the material`, () => {
    failsNaming(againstReference('denoise_albedo_one_at_delta_hit'), ['clear_glass', 'mirror_metal'], 'a denoise albedo of 1 at the first delta hit');
  }, TIMEOUT);
});
