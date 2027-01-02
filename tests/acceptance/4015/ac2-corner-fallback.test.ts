import { expect, it } from 'vitest';
import { FPS, HALF, REACHED, SIZE, SOUGHT_FROM, nicheDoc, view3d } from './niche.ts';
import { AC, TIMEOUT, drawnFrames, fmt, lastAt, lightOf, linearOf, luminance, none, pixelHash, runGpu, sdfsFor, useDir, useGpu, writeJson, type JsonObject } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const ALONG = [0, 0.3, 0.55, 0.75, 0.88, 0.95];
const STEP_SLACK = 0.005;
const CORNER_AT_MOST = 0.9;
const PX_PER_M = SIZE[0] / (2 * HALF);

function patchLuminance(read: (x: number, y: number) => [number, number, number], mx: number, my: number): number {
  const cx = Math.floor(SIZE[0] / 2 + mx * PX_PER_M); const cy = Math.floor(SIZE[1] / 2 - my * PX_PER_M);
  let sum = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) sum += luminance(read(cx + dx, cy + dy));
  return sum / 9;
}

it(`${AC[2]} with ray queries withheld, the niche's corners darken monotonically against probe-only shading, and the receipt reads light: sdf_fallback`, () => {
  const out = dir();
  const fallbackDoc = writeJson(out, 'fallback', nicheDoc('sdf_fallback', false));
  const probeDoc = writeJson(out, 'probe-only', nicheDoc('probe_only', false));
  const sdfs = sdfsFor(gpu(), out, fallbackDoc);
  const once: JsonObject = { from: 0, frames: 1 };
  const [fallback, probeOnly] = runGpu(gpu(), out, 'withheld', [view3d(fallbackDoc, sdfs, once, [0]), view3d(probeDoc, sdfs, once, [0])]);
  const problems: string[] = [];
  const light = lightOf(fallback!, 'the fallback niche');
  if (light !== 'sdf_fallback') problems.push(`receipt: the withheld niche's receipt.light is ${JSON.stringify(light)}, not "sdf_fallback"`);
  if (lightOf(probeOnly!, 'the probe-only niche') === 'sdf_fallback') problems.push('receipt: the probe-only niche, with no ao or gi, still reads light: sdf_fallback');
  const a = linearOf(out, lastAt(drawnFrames(fallback!, 'the fallback niche'), 0, 'the fallback niche'), SIZE, 'the fallback niche');
  const b = linearOf(out, lastAt(drawnFrames(probeOnly!, 'the probe-only niche'), 0, 'the probe-only niche'), SIZE, 'the probe-only niche');
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const ratios = ALONG.map((s) => {
      const lit = patchLuminance(b, sx * s * HALF, sy * s * HALF);
      expect(lit, `the probe-only niche is lit at ${s} of the way to the corner (${sx}, ${sy})`).toBeGreaterThan(0);
      return patchLuminance(a, sx * s * HALF, sy * s * HALF) / lit;
    });
    const named = `toward the corner (${sx}, ${sy}) the fallback over probe-only luminance is ${ratios.map(fmt).join(', ')} at ${ALONG.join(', ')} of the way`;
    for (let k = 1; k < ratios.length; k++) if (ratios[k]! > ratios[k - 1]! + STEP_SLACK) problems.push(`monotonic: ${named}: it rises at ${ALONG[k]}`);
    if (ratios.some((r) => r > 1 + STEP_SLACK)) problems.push(`darkens: ${named}: the fallback is brighter than probe-only somewhere`);
    if (!(ratios.at(-1)! <= CORNER_AT_MOST)) problems.push(`darkens: ${named}: the occluded corner is not darkened to ${CORNER_AT_MOST} or below`);
  }
  none(problems, 'the withheld niche against probe-only shading');
}, TIMEOUT);

it(`${AC[2]} with ray queries withheld, the niche with a drifting cube has one pixel hash at 2.5 s played from 0 and sought from 5 s, both reading light: sdf_fallback`, () => {
  const out = dir();
  const doc = writeJson(out, 'moving', nicheDoc('sdf_fallback', true));
  const sdfs = sdfsFor(gpu(), out, doc);
  const played: JsonObject = { from: 0, frames: REACHED + 1 };
  const sought: JsonObject = { from: SOUGHT_FROM, frames: 1, seeks: [{ after: SOUGHT_FROM, to: REACHED }] };
  const [p, s] = runGpu(gpu(), out, 'withheld', [view3d(doc, sdfs, played, [REACHED]), view3d(doc, sdfs, sought, [REACHED])]);
  const problems: string[] = [];
  for (const [reply, what] of [[p!, 'played from 0'], [s!, 'sought from 5 s']] as const) {
    const light = lightOf(reply, what);
    if (light !== 'sdf_fallback') problems.push(`receipt: the niche ${what} reads light ${JSON.stringify(light)}, not "sdf_fallback"`);
  }
  const hp = pixelHash(lastAt(drawnFrames(p!, 'played'), REACHED, 'played'), 'played');
  const hs = pixelHash(lastAt(drawnFrames(s!, 'sought'), REACHED, 'sought'), 'sought');
  if (hp !== hs) problems.push(`seek: at ${REACHED / FPS} s the niche hashes ${hp} played from 0 and ${hs} sought from ${SOUGHT_FROM / FPS} s`);
  none(problems, 'the drifting niche at 2.5 s');
}, TIMEOUT);
