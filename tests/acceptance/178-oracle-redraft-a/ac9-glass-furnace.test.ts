import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, meanOver, none, pixelsOf, uniformHdr, useDir, useGpu } from '../178/helpers.ts';
import { GLASS_FURNACE, glassFurnace, readUpstreamScene, traceFurnace } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function upstreamGlassFurnace(): { out: string; env: { sha: string; path: string }; furnace: ReturnType<typeof glassFurnace> } {
  const out = dir(); const env = uniformHdr(out);
  return { out, env, furnace: glassFurnace(readUpstreamScene(GLASS_FURNACE, out), env.sha) };
}

describe(`${AC[9]} clear, dispersive and iridescent glass in the upstream glass furnace, path traced by our final`, () => {
  it(`${AC[9]} the upstream glass furnace's ior 1.5 spheres at roughness 0.1, 0.25 and 0.75, clear, with dispersion 1 and with iridescence weight 1, render every pixel at 1 within 1% at 1,024 samples in an environment of radiance 1`, () => {
    const { out, env, furnace } = upstreamGlassFurnace();
    none(traceFurnace(gpu(), out, env, furnace, 'the upstream glass furnace').failures, 'the upstream glass furnace as our final');
  }, TIMEOUT);

  it(`${AC[9]} planted thin_film_outside_refraction renders each iridescent sphere above 1 and fails, naming its material`, () => {
    const { out, env, furnace } = upstreamGlassFurnace();
    const traced = traceFurnace(gpu(), out, env, furnace, 'the upstream glass furnace with the film outside refraction', 'thin_film_outside_refraction');
    const iridescent = furnace.balls.filter((b) => b.material.startsWith('glass_iridescence_'));
    for (const b of iridescent) {
      const inner = pixelsOf(traced.ids, furnace.size, b.id, 3);
      expect(inner.length, `${b.material}'s sphere covers pixels 3 px inside its silhouette`).toBeGreaterThan(100);
      const mean = (meanOver(traced.img, inner, 0) + meanOver(traced.img, inner, 1) + meanOver(traced.img, inner, 2)) / 3;
      expect(mean, `${b.material}'s sphere reads above 1 when its film's reflection is not taken from the refracted path`).toBeGreaterThan(1.01);
    }
    failsNaming(traced.failures, iridescent.map((b) => b.material), 'a final that adds the thin film\'s reflection on top of the refracted path');
  }, TIMEOUT);
});
