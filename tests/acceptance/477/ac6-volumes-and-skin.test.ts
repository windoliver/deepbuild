import { describe, it } from 'vitest';
import { HALL, add, hallDoc, hallHit, inCone, inHall, inWallShadow, rayAt, scale } from '../478/helpers.ts';
import { FIN_RADIUS, FIN_SIZE, PLAIN_LOOK as FIN_LOOK, finDoc } from '../481/helpers.ts';
import {
  TIMEOUT, expectLight, failsNaming, fmt, frameAt, linearOf, look, none, patchMean, requireMetal, useDir, useGpu, view3d, type JsonObject,
} from '../476/helpers.ts';
import { AC, linearAt, runRays, withRays, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const [W, H] = HALL.size;

type Seen = 'lit' | 'shadowed' | 'dark' | 'near';
interface Ray { seen: Seen; inside: number }
function throughTheCone(): Ray[] {
  const steps = 400; const { spot } = HALL;
  return Array.from({ length: W * H }, (_, i) => {
    const d = rayAt(HALL.cam, (i % W) + 0.5, Math.floor(i / W) + 0.5); const end = hallHit(HALL.cam.position, d, true); const reach = end + 1.5;
    let inside = 0; let near = false; let shadowed = false;
    for (let k = 0; k < steps; k++) {
      const at = ((k + 0.5) / steps) * reach; const p = add(HALL.cam.position, scale(d, at));
      if (at < end && inCone(p, -0.15, spot.inner) && !inWallShadow(p, 0.15) && inHall(p, -0.15)) inside += reach / steps;
      if (inCone(p, 0.5, spot.outer) && !inWallShadow(p, -0.5) && inHall(p, 0.5)) near = true;
      if (at < end && inCone(p, -0.3, spot.outer) && inHall(p, -0.3) && inWallShadow(p, -0.3)) shadowed = true;
    }
    return { seen: inside >= 1.5 ? 'lit' : near ? 'near' : shadowed ? 'shadowed' : 'dark', inside };
  });
}
function clearOf(rays: Ray[], i: number, r: number, ok: (ray: Ray) => boolean): boolean {
  const x = i % W; const y = Math.floor(i / W);
  if (x < r || y < r || x >= W - r || y >= H - r) return false;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!ok(rays[i + dy * W + dx]!)) return false;
  return true;
}

function hallFailures(planted?: Planted): string[] {
  const out = dir(); const call = { look: look(), frames: 1, capture: [0], targets: ['shafts'] };
  const [grid, march] = runRays(gpu(), out, [true, false].map((froxels) => view3d(out, froxels ? 'grid' : 'march', withRays(hallDoc({ froxels })), HALL.size, call)), planted);
  const shafts = ([[grid!, 'the grid'], [march!, 'the march']] as const).map(([reply, what]) => {
    expectLight(reply, 'rays', `the hall with ${what}`);
    const frame = frameAt(reply, 0, `the hall with ${what}`);
    return linearOf(out, { ...frame, linear: frame['shafts']! }, HALL.size, `the shafts of ${what}`);
  });
  const at = (k: number, i: number): number[] => shafts[k]!.at(i % W, Math.floor(i / W));
  const rays = throughTheCone(); const pixels = rays.map((_, i) => i); const failures: string[] = [];
  const pixel = (i: number): string => `pixel (${i % W}, ${Math.floor(i / W)})`;
  const lit = pixels.filter((i) => rays[i]!.seen === 'lit');
  const dark = pixels.filter((i) => clearOf(rays, i, 6, (r) => r.seen === 'dark' || r.seen === 'shadowed'));
  const shadowed = dark.filter((i) => rays[i]!.seen === 'shadowed');
  if (lit.length < 500 || dark.length < 500 || shadowed.length < 200) failures.push(`the hall shows ${lit.length} pixels in the cone, ${dark.length} clear of it and ${shadowed.length} through the wall's shadow; 500, 500 and 200 wanted`);
  const unlit = lit.filter((i) => !(Math.max(...at(0, i)) > 0));
  if (unlit.length) failures.push(`the light spot scatters nothing inside its cone at ${pixel(unlit[0]!)} and ${unlit.length - 1} more`);
  const glowing = dark.filter((i) => Math.max(...at(0, i)) !== 0);
  if (glowing.length) failures.push(`the light spot scatters outside its cone or in the wall's shadow at ${pixel(glowing[0]!)} and ${glowing.length - 1} more`);
  const deep = pixels.filter((i) => rays[i]!.inside >= 2 && clearOf(rays, i, 4, (r) => r.seen === 'lit'));
  for (let k = 0; k < 10; k++) {
    const i = deep[Math.floor(((k + 0.5) * deep.length) / 10)]!; const [g, m] = [at(0, i), at(1, i)];
    if (g.some((v, c) => !(m[c]! > 0) || !(Math.abs(v - m[c]!) <= 0.05 * m[c]!))) failures.push(`the light spot at ${pixel(i)}: the grid scatters ${g.map(fmt).join(', ')}, the march ${m.map(fmt).join(', ')}, not within 5%`);
  }
  return failures;
}

function finFailures(): string[] {
  const out = dir(); const thin = 0.0001; const thick = [0.002, 0.006];
  const replies = runRays(gpu(), out, [thin, ...thick].map((d) => view3d(out, `fin-${d}`, withRays(finDoc(String(d * 1000), d) as JsonObject), FIN_SIZE, { look: FIN_LOOK, frames: 1, capture: [0], targets: ['linear'] })));
  const [free, ...through] = replies.map((r, k) => {
    expectLight(r, 'rays', `fin ${k}`);
    return patchMean(linearAt(out, r, FIN_SIZE, `fin ${k}`), FIN_SIZE[0] / 2, FIN_SIZE[1] / 2, FIN_SIZE[0] / 4);
  });
  const failures = free!.some((v) => !(v >= 0.01)) ? [`the 0.1 mm fin lets through ${free!.map(fmt).join(', ')}, too little to compare`] : [];
  through.forEach((seen, k) => FIN_RADIUS.forEach((radius, c) => {
    const want = Math.exp(-(thick[k]! - thin) / radius); const got = seen[c]! / free![c]!;
    if (!(Math.abs(got / want - 1) <= 0.05)) failures.push(`the fin of ${1000 * thick[k]!} mm lets through ${fmt(got)} in channel ${c}, not exp(−d ÷ radius) = ${fmt(want)} within 5%`);
  }));
  return failures;
}

describe(`${AC[6]} volumes and thin skin read the shadow map with rays on`, () => {
  it(`${AC[6]} #478 AC2 holds with rays on: the spot's cone scatters inside it and nowhere outside it or in the wall's shadow, and the grid matches the march within 5% along 10 rays`, () => {
    requireMetal();
    none(hallFailures(), 'the hall\'s spot with rays on');
  }, TIMEOUT);

  it(`${AC[6]} #481 AC3 holds with rays on: the backlit fin lets light through by exp(−d ÷ radius) within 5% at 2 mm and 6 mm`, () => {
    requireMetal();
    none(finFailures(), 'the backlit fin with rays on');
  }, TIMEOUT);

  it(`${AC[6]} the planted build that skips the shadow map when rays are on fails #478 AC2, naming the light`, () => {
    requireMetal();
    failsNaming(hallFailures('rays_skip_shadow_map'), ['the light spot'], 'rays_skip_shadow_map');
  }, TIMEOUT);
});
