import { describe, expect, it } from 'vitest';
import { MATERIAL, materialxDocument, plantedLinearBaseColorBaker, uvSphereGlb } from './fixtures.ts';
import { readGlb, readMaterialAtTriangleCentres } from './gltf.ts';
import { AC1, TIMEOUT, bakeMaterial, openWorld, output, plantedTool, show } from './helpers.ts';

const LICENSE = { name: 'CC0-1.0 terracotta by the fixture author', allows: ['export', 'report'] as const };
const PLANTED = 'planted-linear-bake@1.0.0';
const MTLX = 'terracotta.mtlx';
const SPHERE = 'uv_sphere.glb';
const SIZE = 256;

describe(`${AC1} MaterialX on convert-in: the planted baker`, () => {
  it(`${AC1} a planted baker that writes the linear values into the sRGB base color map reads red back as 0.604 and fails, naming the map`, async () => {
    const planted = await plantedTool(PLANTED, plantedLinearBaseColorBaker);
    const w = await openWorld([
      { name: MTLX, bytes: materialxDocument(), license: LICENSE },
      { name: SPHERE, bytes: uvSphereGlb('uv_sphere', true), license: LICENSE },
    ], planted.writer);

    const ran = await bakeMaterial(w, PLANTED, MTLX, MATERIAL, SPHERE, SIZE);
    expect(planted.wrote.length, `the hub ran the planted baker: ${ran.text.slice(0, 1500)}`).toBeGreaterThan(0);
    const reds = readMaterialAtTriangleCentres(readGlb(planted.wrote[0]!)).map((r) => r.baseColor[0]!);
    expect(Math.max(...reds.map((red) => Math.abs(red - 0.604))), `the planted .glb's base color reads red back as 0.604: ${show(reds.slice(0, 5))}`).toBeLessThanOrEqual(0.0005);

    expect(ran.value.status, `the bake on the planted baker fails: ${ran.text.slice(0, 1500)}`).toBe('failed');
    expect(ran.text, 'the failure names the base color map').toMatch(/base[\s_-]*colou?r/i);
    expect(output(ran, 'mesh').sha256, `the failed bake keeps no mesh: ${show(ran.value.outputs)}`).toBeUndefined();
  }, TIMEOUT);
});
