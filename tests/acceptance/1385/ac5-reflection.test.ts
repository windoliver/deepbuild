import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { camera, hydroScene, look3d, pixelRay, readNamed, requireMetal, runGpu, stage, useGpu, frameFiles, type Planted, type V3 } from './gpu.ts';
import { AC, REACH_SIZE, TIMEOUT, groundAt, hydro, reach, type Hydro } from './helpers.ts';

const bin = useGpu();
const SIZE: [number, number] = [64, 64];
const PIXEL: [number, number] = [32, 32];
const EYE: V3 = [20, 12.06, -6];
const AIM: V3 = [20, 11, 0];
const FOV = 30;
const CELL = 1;

function onSurface(h: Hydro, o: V3, d: V3): { p: V3; n: V3 } | null {
  const pos = h.surface.positions; const ix = h.surface.indices;
  let best: { t: number; n: V3 } | null = null;
  const v = (k: number): V3 => [pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!];
  for (let f = 0; f < ix.length; f += 3) {
    const [a, b, c] = [v(ix[f]!), v(ix[f + 1]!), v(ix[f + 2]!)];
    const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const p: V3 = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
    if (Math.abs(det) < 1e-12) continue;
    const s: V3 = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
    const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
    const q: V3 = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
    const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
    if (u < 0 || w < 0 || u + w > 1 || t <= 0 || (best && t >= best.t)) continue;
    const n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) * Math.sign(n[1] || 1);
    best = { t, n: [n[0] / l, n[1] / l, n[2] / l] };
  }
  return best && { p: [o[0] + best.t * d[0], o[1] + best.t * d[1], o[2] + best.t * d[2]], n: best.n };
}

function tracedBankPoint(h: Hydro, at: { p: V3; n: V3 }, d: V3): V3 | null {
  const k = d[0] * at.n[0] + d[1] * at.n[1] + d[2] * at.n[2];
  const r: V3 = [d[0] - 2 * k * at.n[0], d[1] - 2 * k * at.n[1], d[2] - 2 * k * at.n[2]];
  for (let t = 0.02; t < 200; t += 0.02) {
    const [x, y, z] = [at.p[0] + t * r[0], at.p[1] + t * r[1], at.p[2] + t * r[2]];
    if (Math.abs(x) > REACH_SIZE[0] / 2 || Math.abs(z) > REACH_SIZE[1] / 2) return null;
    if (y <= groundAt(h, x, z)) return [x, y, z];
  }
  return null;
}

async function reading(planted?: Planted): Promise<{ traced: V3; got: V3 | null; drop: number }> {
  const h = await hydro({ threshold: 0.0005, width: { a: 200, b: 0.5 }, freeboard: 2 }, reach());
  const out = mkdtempSync(join(tmpdir(), 'deep-1385-'));
  try {
    const bed = stage(out, 'bed.png', h.ran.outputs['bed']!);
    const surface = stage(out, 'surface.glb', h.ran.outputs['surface']!);
    const doc = join(out, 'reach.json');
    writeFileSync(doc, JSON.stringify(hydroScene('sloped-reach', SIZE, h, { size: REACH_SIZE, spacing: CELL }, bed.sha, surface.sha, camera(EYE, AIM, FOV))));
    const [reply] = runGpu(bin(), out, [{ call: 'view3d', doc, look: look3d('reach'), size: SIZE, frames: 1, capture: [0], targets: ['reflection_hit'], assets: { [bed.sha]: bed.path, [surface.sha]: surface.path } }], planted);
    const file = readNamed(out, frameFiles(reply!, 'reflection_hit', 'the sloped reach')[0]!, 'f32');
    expect(file.length, 'reflection_hit holds 64 × 64 pixels of four f32').toBe(SIZE[0] * SIZE[1] * 16);
    const o = (PIXEL[1] * SIZE[0] + PIXEL[0]) * 16;
    const got: V3 | null = file.readFloatLE(o + 12) === 1 ? [file.readFloatLE(o), file.readFloatLE(o + 4), file.readFloatLE(o + 8)] : null;
    const d = pixelRay(EYE, AIM, FOV, SIZE, PIXEL[0], PIXEL[1]);
    const at = onSurface(h, EYE, d);
    expect(at, 'the centre pixel looks at the river surface').not.toBeNull();
    const traced = tracedBankPoint(h, at!, d);
    expect(traced, 'the ray reflected off the sloped surface meets the far bank on the plate').not.toBeNull();
    let top = -Infinity;
    for (let i = 1; i < h.surface.positions.length; i += 3) top = Math.max(top, h.surface.positions[i]!);
    return { traced: traced!, got, drop: top - at!.p[1] };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

const offCells = (a: V3, b: V3 | null): number => (b ? Math.max(Math.abs(a[0] - b[0]), Math.abs(a[2] - b[2])) / CELL : Infinity);

describe(`${AC[5]} a sloped reach reflects by a walk over the height cells`, () => {
  it(`${AC[5]} the centre pixel of the sloped reach reflects the far bank within one height cell of the point traced over the plate's triangles`, async () => {
    requireMetal();
    const { traced, got } = await reading();
    expect(offCells(traced, got), `the renderer's reflected point ${JSON.stringify(got)} is within one 1 m cell of the traced ${JSON.stringify(traced)}`).toBeLessThanOrEqual(1);
  }, TIMEOUT);

  it(`${AC[5]} planted water_planar_mirror reflects through one flat mirror at the reach's top and misses the traced point by at least the reach's drop`, async () => {
    requireMetal();
    const { traced, got, drop } = await reading('water_planar_mirror');
    const miss = got ? Math.hypot(traced[0] - got[0], traced[1] - got[1], traced[2] - got[2]) : Infinity;
    expect(offCells(traced, got), `the planted mirror's point ${JSON.stringify(got)} is more than one cell from the traced ${JSON.stringify(traced)}`).toBeGreaterThan(1);
    expect(miss, `the planted mirror misses by ${miss.toFixed(3)} m, at least the reach's drop ${drop.toFixed(3)} m`).toBeGreaterThanOrEqual(drop);
  }, TIMEOUT);
});
