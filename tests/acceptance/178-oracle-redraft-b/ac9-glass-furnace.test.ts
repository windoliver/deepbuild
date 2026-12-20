import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, failsNaming, finalCall, frameAt, framesOf, furnaceFailures, idsOf, linearOf, meanOver, none, pixelsOf, runFinals, sub, uniformHdr, useDir, useGpu,
  writeJson, type Planted,
} from '../178/helpers.ts';
import { AC9, GLASS_SCENE, glassFurnace, readUpstreamScene, type GlassVariant } from './upstream.ts';

const gpu = useGpu();
const dir = useDir();
const ESCAPE_BOUNCES = 255;

interface Rendered { variant: GlassVariant; failures: string[]; criterionSphereMean: number; criterionMaterials: string[] }
function upstreamGlassFurnaces(variants: GlassVariant[], planted?: Planted): Rendered[] {
  const read = readUpstreamScene(GLASS_SCENE);
  const out = dir(); const env = uniformHdr(out);
  const furnaces = variants.map((v) => glassFurnace(read, env.sha, v));
  const calls = furnaces.map((f, k) => finalCall(writeJson(out, `oracle-glass-furnace-${variants[k]}`, f.doc), {
    path: { samples: 1024, bounces: ESCAPE_BOUNCES }, size: f.size, store: sub(out, `store-${variants[k]}`), assets: { [env.sha]: env.path },
  }));
  return runFinals(gpu(), out, calls, planted).map((reply, k) => {
    const what = `the upstream glass furnace, ${variants[k]}`; const f = furnaces[k]!;
    const frame = frameAt(framesOf(reply, what), 0, what);
    const img = linearOf(out, frame, f.size, what); const ids = idsOf(out, frame, what);
    const criterion = f.spheres.filter((s) => s.ior === 1.5);
    expect(criterion.length, `${what}: the upstream grid holds its row of ior 1.5 spheres`).toBe(3);
    const inner = criterion.flatMap((s) => pixelsOf(ids, f.size, s.item, 3));
    expect(inner.length, `${what}: the ior 1.5 spheres cover pixels well inside their silhouettes`).toBeGreaterThan(300);
    return {
      variant: variants[k]!, failures: furnaceFailures(img, ids, f.doc), criterionMaterials: criterion.map((s) => s.material),
      criterionSphereMean: (meanOver(img, inner, 0) + meanOver(img, inner, 1) + meanOver(img, inner, 2)) / 3,
    };
  });
}

describe(`${AC9} the upstream glass furnace as clear, dispersive and iridescent glass`, () => {
  it(`${AC9} the upstream glass furnace's nine spheres, ior 1.5 among them, as clear glass, with dispersion 1 and with iridescence weight 1, render every pixel at 1 within 1% at 1,024 samples`, () => {
    for (const r of upstreamGlassFurnaces(['clear', 'dispersion', 'film'])) none(r.failures, `the upstream glass furnace as our final, ${r.variant}`);
  }, TIMEOUT);

  it(`${AC9} planted thin_film_outside_refraction renders the upstream grid's iridescent ior 1.5 spheres above 1 and fails`, () => {
    const [film] = upstreamGlassFurnaces(['film'], 'thin_film_outside_refraction');
    expect(film!.criterionSphereMean, 'the iridescent ior 1.5 spheres read above 1 when the film\'s reflection is not taken from the refracted path').toBeGreaterThan(1);
    failsNaming(film!.failures, [], 'the iridescent upstream glass furnace with the film outside refraction');
    expect(film!.failures.some((f) => film!.criterionMaterials.some((m) => f.includes(m))), `a failure names an iridescent ior 1.5 sphere (${film!.criterionMaterials.join(', ')}); the failures were:\n  ${film!.failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
