import { describe, it } from 'vitest';
import {
  AC2, type GpuPlanted, type Image, type Standing, type V3, SIZE, failsNaming, groundPointAt, groundWithBoxDoc, none, onlyFrame, readLinear, requireMetal, runGpu, sunIlluminance,
  toSun, useDir, useGpu, view3dLinearCall, writeJson,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const ELEVATIONS = [4, 10] as const;
const BLOCK: Standing = { size: [6, 4, 2], pos: [0, 2, 40] };
const MARGIN = 0.5;
const CLEAR = 1.5;
const LEAST_PIXELS = 150;
const SHARE_TOLERANCE = 0.1;

const half = (i: number): number => BLOCK.size[i]! / 2;
function sunRayMeetsBlock(p: V3, elevation: number, inset: number): boolean {
  const s = toSun(elevation);
  const lo = [0, 1, 2].map((i) => BLOCK.pos[i]! - half(i) + inset);
  const hi = [0, 1, 2].map((i) => BLOCK.pos[i]! + half(i) - inset);
  let t0 = 0; let t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(s[i]!) < 1e-12) { if (p[i]! < lo[i]! || p[i]! > hi[i]!) return false; continue; }
    const a = (lo[i]! - p[i]!) / s[i]!; const b = (hi[i]! - p[i]!) / s[i]!;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 <= t1;
}
const beforeBlock = (p: V3): boolean => p[2] <= BLOCK.pos[2] - half(2) - MARGIN;
const inCoreShadow = (p: V3, elevation: number): boolean => beforeBlock(p) && sunRayMeetsBlock(p, elevation, MARGIN);
const clearlyLit = (p: V3): boolean => beforeBlock(p) && Math.abs(p[0] - BLOCK.pos[0]) >= half(0) + CLEAR && Math.abs(p[0]) <= 40;

function groundPixelsWhere(test: (p: V3) => boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 1; y < SIZE[1] - 1; y++) for (let x = 1; x < SIZE[0] - 1; x++) {
    const all = [[x, y], [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].every(([u, v]) => { const p = groundPointAt(u!, v!); return p !== null && test(p); });
    if (all) out.push([x, y]);
  }
  return out;
}
const brightness = (img: Image, x: number, y: number): number => (img.at(x, y, 0) + img.at(x, y, 1) + img.at(x, y, 2)) / 3;
const meanOver = (img: Image, px: [number, number][]): number => px.reduce((s, [x, y]) => s + brightness(img, x, y), 0) / px.length;

function boxShadowFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const calls = ELEVATIONS.flatMap((elevation) => [sunIlluminance(elevation), 0].map((illuminance) =>
    view3dLinearCall(writeJson(out, `box-${elevation}-${illuminance > 0 ? 'sun' : 'nosun'}`, groundWithBoxDoc({ elevation, illuminance, standing: BLOCK })))));
  const replies = runGpu(bin(), out, calls, planted);
  const failures: string[] = [];
  ELEVATIONS.forEach((elevation, i) => {
    const sunlit = readLinear(out, onlyFrame(replies[2 * i]!, `${elevation}° with the sun`), `${elevation}° with the sun`);
    const sunless = readLinear(out, onlyFrame(replies[2 * i + 1]!, `${elevation}° with the sun off`), `${elevation}° with the sun off`);
    const shadow = groundPixelsWhere((p) => inCoreShadow(p, elevation));
    const lit = groundPixelsWhere(clearlyLit);
    if (shadow.length < LEAST_PIXELS || lit.length < LEAST_PIXELS) {
      failures.push(`${elevation}°: the view shows ${shadow.length} pixels of the box's shadow and ${lit.length} of lit ground beside it, not at least ${LEAST_PIXELS} of each`);
      return;
    }
    const share = meanOver(sunlit, lit) - meanOver(sunless, lit);
    if (!(share > 0)) { failures.push(`${elevation}°: the sun adds ${share} to the lit ground, nothing to measure its share by`); return; }
    const kept = (meanOver(sunlit, shadow) - meanOver(sunless, shadow)) / share;
    if (!(Math.abs(kept) <= SHARE_TOLERANCE)) failures.push(`${elevation}°: the ground in the box's shadow keeps ${(kept * 100).toFixed(1)}% of the sun's share, not 0 within ${SHARE_TOLERANCE * 100}%`);
    const darker = (meanOver(sunlit, lit) - meanOver(sunlit, shadow)) / share;
    if (!(Math.abs(darker - 1) <= SHARE_TOLERANCE)) failures.push(`${elevation}°: the ground in the box's shadow reads darker than the lit ground by ${(darker * 100).toFixed(1)}% of the sun's share, not 100% within ${SHARE_TOLERANCE * 100}%`);
  });
  return failures;
}

describe(`${AC2} a box on the grazing-lit ground still casts its shadow there`, () => {
  it(`${AC2} a 6 × 4 × 2 m plain-material box standing on the plain-material ground 40 m out, under a key sun at 4° and at 10° with shadow: true: the ground in its shadow keeps only the light it has with the sun off, and reads darker than the lit ground beside it by the sun's share, each within 10% of that share`, () => {
    requireMetal();
    none(boxShadowFailures(), "the box's shadow on the ground");
  }, 1_800_000);

  it(`${AC2} the planted twin sun_shadow_dropped_at_grazing, the key sun's shadow taken as 1 wherever the sun stands 15° or less above the surface, fails this check naming the sun's share the shadow keeps at 4° and at 10°`, () => {
    requireMetal();
    failsNaming(boxShadowFailures('sun_shadow_dropped_at_grazing'), [/^4°: the ground in the box's shadow keeps/, /^10°: the ground in the box's shadow keeps/], 'sun_shadow_dropped_at_grazing');
  }, 1_800_000);
});
