import { describe, expect, it } from 'vitest';
import { BASE_COLOR, MATERIAL, ROUGHNESS, materialxDocument, uvSphereGlb } from './fixtures.ts';
import { linearToSrgb, readGlb, readMaterialAtTriangleCentres, validatorErrors, type Reading } from './gltf.ts';
import { AC1, MTLX_TOOL, TIMEOUT, bakeMaterial, openWorld, output, privateRunnerHolding, show, stored } from './helpers.ts';

const LICENSE = { name: 'CC0-1.0 terracotta by the fixture author', allows: ['export', 'report'] as const };
const MTLX = 'terracotta.mtlx';
const SPHERE = 'uv_sphere.glb';
const BARE = 'bare_sphere.glb';
const SIZE = 256;

const srgbCode = (linear: number): number => linearToSrgb(linear) * 255;

describe(`${AC1} MaterialX on convert-in: a named material baked onto a mesh asset as glTF maps`, () => {
  it(`${AC1} a standard surface converts onto a UV sphere into a .glb the Khronos validator passes, base color reading back linear (0.8, 0.2, 0.1) and roughness 0.3 within one 8-bit step, subsurface in dropped; and a mesh without uv0 fails, naming it`, async () => {
    const runner = await privateRunnerHolding(MTLX_TOOL);
    const w = await openWorld([
      { name: MTLX, bytes: materialxDocument(), license: LICENSE },
      { name: SPHERE, bytes: uvSphereGlb('uv_sphere', true), license: LICENSE },
      { name: BARE, bytes: uvSphereGlb('bare_sphere', false), license: LICENSE },
    ], runner);

    const ran = await bakeMaterial(w, MTLX_TOOL, MTLX, MATERIAL, SPHERE, SIZE);
    expect(ran.value.status, `the bake of ${MATERIAL} onto ${SPHERE} on ${MTLX_TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const glb = stored(w, output(ran, 'mesh').sha256);
    expect(glb, `the evidence store holds the .glb under outputs.mesh.sha256 (${show(ran.value.outputs)})`).not.toBeNull();
    const errors = await validatorErrors(glb!);
    expect(errors, `the Khronos validator finds no error in the baked .glb: ${show(errors)}`).toEqual([]);

    const readings = readMaterialAtTriangleCentres(readGlb(glb!));
    expect(readings.length, 'the baked .glb has triangles to read the maps at').toBeGreaterThan(0);
    const worstBy = (off: (r: Reading) => number): Reading => readings.reduce((a, r) => (off(r) > off(a) ? r : a));
    for (const [c, channel] of ['red', 'green', 'blue'].entries()) {
      const off = (r: Reading) => Math.abs(srgbCode(r.baseColor[c]!) - srgbCode(BASE_COLOR[c]!));
      const worst = worstBy(off);
      expect(off(worst), `base color ${channel} reads back as linear ${BASE_COLOR[c]} within one 8-bit sRGB step; the worst reading is ${worst.baseColor[c]} on ${worst.primitive} at uv ${show(worst.uv)}`).toBeLessThanOrEqual(1);
    }
    const roughnessOff = (r: Reading) => Math.abs(r.roughness - ROUGHNESS) * 255;
    const worst = worstBy(roughnessOff);
    expect(roughnessOff(worst), `roughness reads back as ${ROUGHNESS} within one 8-bit step; the worst reading is ${worst.roughness} on ${worst.primitive} at uv ${show(worst.uv)}`).toBeLessThanOrEqual(1);

    const receiptBytes = stored(w, output(ran, 'receipt').sha256);
    expect(receiptBytes, `the evidence store holds the receipt under outputs.receipt.sha256 (${show(ran.value.outputs)})`).not.toBeNull();
    const receipt = JSON.parse(receiptBytes!.toString('utf8'));
    expect(Array.isArray(receipt.dropped) ? receipt.dropped.map((d: { name?: unknown }) => d?.name) : [], `the receipt lists subsurface in dropped: ${show(receipt)}`).toContain('subsurface');

    const bare = await bakeMaterial(w, MTLX_TOOL, MTLX, MATERIAL, BARE, SIZE);
    expect(bare.value.status, `the bake onto ${BARE}, a mesh without uv0, fails: ${bare.text.slice(0, 1500)}`).toBe('failed');
    expect(bare.text.includes(w.sources[BARE]!) || bare.text.includes('bare_sphere'), `the failure names the mesh, by its sha256 ${w.sources[BARE]} or its name bare_sphere: ${bare.text.slice(0, 1500)}`).toBe(true);
    expect(output(bare, 'mesh').sha256, `the failed bake keeps no mesh: ${show(bare.value.outputs)}`).toBeUndefined();
  }, TIMEOUT);
});
