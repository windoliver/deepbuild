import { describe, expect, it } from 'vitest';
import { celPixels, hitSphere, rayAt } from '../485/reference.ts';
import { TIMEOUT, expectLight, failsNaming, fmt, look, none, requireMetal, useDir, useGpu, view3d, type Linear } from '../476/helpers.ts';
import { CEL, celScene, celDoc } from './fixtures.ts';
import { AC, defaultLobeOf, linearAt, runRays, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const [W, H] = CEL.cam.size;
const CHANNELS = [0, 1, 2] as const;
const EDGE = 0.02;
const POST_MARGIN = 0.12;

const code10 = (linear: number): number => {
  const v = Math.min(1, Math.max(0, linear));
  return Math.round(1023 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
};
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;

function reflectedPixels(): [number, number][] {
  const out: [number, number][] = [];
  const eye = CEL.cam.position;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = rayAt(CEL.cam, x + 0.5, y + 0.5);
    if (d[1] >= 0 || hitSphere(eye, d, CEL.centre, 1) !== null) continue;
    const t = (CEL.floorY - eye[1]) / d[1];
    const at: [number, number, number] = [eye[0] + t * d[0], CEL.floorY, eye[2] + t * d[2]];
    if (hitSphere(at, [d[0], -d[1], d[2]], CEL.centre, 1) !== null) out.push([x, y]);
  }
  return out;
}

function bandFailures(img: Linear): string[] {
  const failures: string[] = [];
  const inner = celPixels(celScene(), POST_MARGIN); const outer = celPixels(celScene(), -POST_MARGIN);
  const away = (n: number): boolean => [1 / 3, 2 / 3].every((b) => Math.abs(n - b) > EDGE) && n > 0.12;
  const pixels = [...inner.ndl.keys()].filter((i) => away(inner.ndl[i]!)).map((i) => ({ x: i % W, y: Math.floor(i / W), ndl: inner.ndl[i]!, shaded: inner.umbra[i] === 1, open: outer.umbra[i] === 0 }));
  const top = pixels.filter((p) => p.open && p.ndl > 2 / 3);
  const shadow = pixels.filter((p) => p.shaded && p.ndl > 1 / 3);
  expect(Math.min(top.length, shadow.length), 'the fixture shows at least 500 pixels of the upper band and 500 of the post\'s shadow').toBeGreaterThanOrEqual(500);
  const full = CHANNELS.map((c) => median(top.map((p) => img.at(p.x, p.y)[c])));
  if (!(full[0]! > 0.05)) failures.push(`the sphere's upper band reads ${fmt(full[0]!)}, unlit`);
  CHANNELS.forEach((c) => { if (!(Math.abs(full[c]! / full[0]! - CEL.base[c] / CEL.base[0]) <= 0.01)) failures.push(`the sphere's upper band isn't its base color times the light: ${full.map(fmt).join(', ')}`); });
  const reads = (p: { x: number; y: number }, band: number): boolean => CHANNELS.every((c) => Math.abs(img.at(p.x, p.y)[c] - (full[c]! * band) / 2) <= 0.004 * full[c]!);
  const lit = pixels.filter((p) => p.open && !reads(p, Math.min(2, Math.floor(3 * p.ndl))));
  if (lit.length) failures.push(`pixel (${lit[0]!.x}, ${lit[0]!.y}) of the lit sphere is out of its band, and ${lit.length - 1} more`);
  const upper = shadow.find((p) => !reads(p, 0));
  if (upper) failures.push(`pixel (${upper.x}, ${upper.y}) in the post's shadow reads ${img.at(upper.x, upper.y).map(fmt).join(', ')}, above the lowest band`);
  return failures;
}

function drawCel(planted?: Planted): { failures: string[]; cel: Linear; plain: Linear; listed: unknown[] } {
  const out = dir(); const call = { look: look(), class: 'render_back', frames: 1, capture: [0], targets: ['linear'] };
  const [cel, plain] = runRays(gpu(), out, [
    view3d(out, 'cel', celDoc('cel'), CEL.cam.size, call), view3d(out, 'default', celDoc('default'), CEL.cam.size, call),
  ], planted);
  expectLight(cel!, 'rays', 'the cel sphere'); expectLight(plain!, 'rays', 'the sphere with the default functions');
  const img = linearAt(out, cel!, CEL.cam.size, 'the cel sphere');
  return {
    failures: bandFailures(img), cel: img, plain: linearAt(out, plain!, CEL.cam.size, 'the sphere with the default functions'),
    listed: defaultLobeOf(cel!, 'the cel sphere'),
  };
}

describe(`${AC[2]} a cel sphere over a mirror floor, its post's shadow traced`, () => {
  it(`${AC[2]} the sphere takes its three bands with the post's traced shadow in the lowest, its reflection equals the default functions' within one 10-bit code value on 99.9% of pixels, and the receipt names it under light_response: default_lobe`, () => {
    requireMetal();
    const { failures, cel, plain, listed } = drawCel();
    const seen = reflectedPixels();
    const apart = seen.filter(([x, y]) => CHANNELS.some((c) => Math.abs(code10(cel.at(x, y)[c]) - code10(plain.at(x, y)[c])) > 1));
    const lit = seen.filter(([x, y]) => plain.at(x, y)[0] > 0.02);
    if (seen.length < 10_000 || lit.length < 2_000) failures.push(`the floor reflects the default sphere lit on ${lit.length} of ${seen.length} pixels, too few to compare`);
    if (apart.length > 0.001 * seen.length) failures.push(`the sphere's reflection differs from the default functions' on ${apart.length} of ${seen.length} pixels, first at (${apart[0]!.join(', ')})`);
    if (JSON.stringify(listed) !== '["ball"]') failures.push(`the receipt lists ${JSON.stringify(listed)} under light_response: default_lobe, not the sphere ball`);
    none(failures, 'the cel sphere');
  }, TIMEOUT);

  it(`${AC[2]} the planted ray path handing the response a shadow of 1 leaves the post's shadow in upper bands and fails, naming the first such pixel`, () => {
    requireMetal();
    const { failures } = drawCel('ray_response_shadow_one');
    failsNaming(failures, ['in the post\'s shadow reads'], 'ray_response_shadow_one');
    expect(failures.at(-1), 'the failure names the pixel').toMatch(/^pixel \(\d+, \d+\) in the post's shadow/);
  }, TIMEOUT);
});
