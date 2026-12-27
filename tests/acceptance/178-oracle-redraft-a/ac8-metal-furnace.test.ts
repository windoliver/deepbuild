import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, none, project, uniformHdr, useDir, useGpu, windowMean } from '../178/helpers.ts';
import { METALLIC_FURNACE, metalFurnaces, readUpstreamScene, traceFurnace } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function upstreamMetalFurnaces(): { out: string; env: { sha: string; path: string }; furnaces: ReturnType<typeof metalFurnaces> } {
  const out = dir(); const env = uniformHdr(out);
  return { out, env, furnaces: metalFurnaces(readUpstreamScene(METALLIC_FURNACE, out), env.sha) };
}

describe(`${AC[8]} white metal in the upstream metallic furnace, path traced by our final`, () => {
  it(`${AC[8]} the upstream metallic furnace's nine white metal spheres, roughness 0 to 0.95, render every pixel at 1 within 1% at 1,024 samples in an environment of radiance 1`, () => {
    const { out, env, furnaces } = upstreamMetalFurnaces();
    none(traceFurnace(gpu(), out, env, furnaces.grid, 'the upstream metallic furnace').failures, 'the upstream metallic furnace as our final');
  }, TIMEOUT);

  it(`${AC[8]} a white metal sphere at roughness 1 in the upstream metallic furnace's frame renders every pixel at 1 within 1% at 1,024 samples`, () => {
    const { out, env, furnaces } = upstreamMetalFurnaces();
    none(traceFurnace(gpu(), out, env, furnaces.roughest, 'the roughness 1 sphere').failures, 'the roughness 1 white metal sphere as our final');
  }, TIMEOUT);

  it(`${AC[8]} planted specular_without_ms_compensation renders the roughness 1 sphere's centre at 1 − ln 2 ≈ 0.31 and fails, naming the material`, () => {
    const { out, env, furnaces } = upstreamMetalFurnaces();
    const traced = traceFurnace(gpu(), out, env, furnaces.roughest, 'the roughness 1 sphere without compensation', 'specular_without_ms_compensation');
    const centre = windowMean(traced.img, project(furnaces.roughest.camera, furnaces.roughest.balls[0]!.at), 1);
    const singleScattering = 1 - Math.log(2);
    expect(centre, `the roughness 1 sphere's centre without multiple-scattering compensation reads 1 − ln 2 = ${singleScattering.toFixed(4)} within 0.02`).toBeGreaterThan(singleScattering - 0.02);
    expect(centre, `the roughness 1 sphere's centre without multiple-scattering compensation reads 1 − ln 2 = ${singleScattering.toFixed(4)} within 0.02`).toBeLessThan(singleScattering + 0.02);
    failsNaming(traced.failures, ['metal_r1000'], 'a final that traces the specular lobe without its multiple-scattering compensation');
  }, TIMEOUT);
});
