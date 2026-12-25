import { describe, expect, it } from 'vitest';
import { bumps, geotiff, reading, surface } from './fixtures.ts';
import { AC, TIMEOUT, contourBuild, none, sha256 } from './helpers.ts';
import { contoursOf, pointText, type LonLat } from './shapes.ts';

const SEED = 1368;
const COUNT = 200;
const TOLERANCE_M = 0.05;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe(`${AC[2]} contour vertices lie on their level on the declared surface`, () => {
  it(`${AC[2]} at ${COUNT} vertices drawn with seed ${SEED}, each lies within 0.05 m of its line's elevation on the bilinear surface of the heights it was given; a build shifted one cell fails, naming a vertex`, () => {
    const r = reading();
    const tiff = geotiff(bumps(r));
    const built = contourBuild(tiff, r.interval, 'the bumps');
    expect([built.report['smooth'], built.report['surface']], 'the report says no smoothing and names the surface it read: the heights given, by SHA-256').toEqual(['none', sha256(tiff)]);
    const heights = bumps(r);
    const pool: { at: LonLat; key: string; elevation: number }[] = contoursOf(built.shapes, 'the bumps').flatMap((line) =>
      (line.closed ? line.points.slice(0, -1) : line.points).map((at) => ({ at, key: line.key, elevation: line.elevation })));
    expect(pool.length, `the bumps' contours hold at least ${COUNT} vertices`).toBeGreaterThanOrEqual(COUNT);
    const next = mulberry32(SEED);
    for (let i = 0; i < COUNT; i++) {
      const j = i + Math.floor(next() * (pool.length - i));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    const failures = pool.slice(0, COUNT).flatMap(({ at, key, elevation }, k) => {
      const v = surface(heights, at);
      if (v === undefined) return [`seeded vertex ${k + 1} ${pointText(at)} of line ${key} lies off the heights' valid samples`];
      return Math.abs(v - elevation) <= TOLERANCE_M ? [] : [`seeded vertex ${k + 1} ${pointText(at)} of line ${key} reads ${v.toFixed(4)} m on the surface, ${Math.abs(v - elevation).toFixed(4)} m off its level ${elevation} m`];
    });
    none(failures, `seeded vertices more than ${TOLERANCE_M} m off their level`);
  }, TIMEOUT);
});
