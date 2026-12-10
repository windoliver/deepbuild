import { describe, expect, it } from 'vitest';
import { ISOTROPIC_EDGE, REMESH_QUAD, bumpSphere } from './castle.ts';
import { glb, merge, readGlb, twoSidedError } from './fixtures/planted/mesh.mjs';
import { AC, TIMEOUT, brief, hubOf, installPlanted, mustBeDone, numberAt, ok, proof, runJob, shading, showBin, statusOf, writeInput, type Line } from './helpers.ts';

const PLANTED = 'isotropic-as-quad@1.0.0';
const CHECK = 'remesh.quad_ratio';

function faces(reading: Line, what: string): number {
  const triangles = numberAt(reading, 'triangles', what);
  const unpaired = numberAt(reading, 'unpaired', what);
  return (triangles - unpaired) / 2 + unpaired;
}

describe(`${AC[9]} a quad remesh of a 20,000-triangle bump sphere to faces 2,000 holds its count, quad ratio and error`, () => {
  it(`${AC[9]} the remesh gives 2,000 ± 5% faces, a quad ratio of at least 0.95 by geometry.shading, and an error under 0.005 in its receipt and by this suite's measure`, async () => {
    const hub = await hubOf(['remesh']);
    const bin = await showBin();
    const source = bumpSphere();
    expect(source.indices.length / 3, 'the bump sphere holds exactly 20,000 triangles').toBe(20000);
    const input = writeInput(hub, 'bump-sphere.glb', glb([source]));
    const run = await runJob(hub, 'remesh', REMESH_QUAD, [{ name: 'mesh', path: input.path }]);
    const d = await mustBeDone(hub, run, 'the quad remesh of the bump sphere', ['mesh']);
    const reading = shading(bin, d.files.mesh!, {}, 'geometry.shading on the quad remesh');
    const measured = twoSidedError(merge(readGlb(d.files.mesh!)), source);
    proof('ac9-quad.json', { reply: run.outcome.value, reading, measured });
    const count = faces(reading, 'the quad remesh');
    expect(count >= 1900 && count <= 2100, `the quad remesh's faces (pairs and unpaired triangles by geometry.shading): ${count}`).toBe(true);
    expect(numberAt(reading, 'quad_ratio', 'the quad remesh'), 'geometry.shading\'s quad ratio of the quad remesh').toBeGreaterThanOrEqual(0.95);
    expect(Number(d.receipt.error), `the receipt's error: ${brief(run)}`).toBeLessThan(0.005);
    expect(measured, 'this suite\'s two-sided sampled distance as a fraction of the source\'s bounding diagonal').toBeLessThan(0.005);
  }, TIMEOUT);

  it(`${AC[9]} the planted ${PLANTED}, which returns a triangulated isotropic mesh, fails ${CHECK}, naming quad_ratio`, async () => {
    const hub = await hubOf(['remesh']);
    const bin = await showBin();
    const input = writeInput(hub, 'bump-sphere.glb', glb([bumpSphere()]));
    const twin = await mustBeDone(hub, await runJob(hub, 'remesh', { mode: 'isotropic', target_edge: ISOTROPIC_EDGE }, [{ name: 'mesh', path: input.path }]), 'the isotropic remesh the plant returns', ['mesh']);
    const ratio = numberAt(shading(bin, twin.files.mesh!, {}, 'geometry.shading on the isotropic remesh'), 'quad_ratio', 'the isotropic remesh');
    expect(ratio, 'the triangulated isotropic mesh the plant returns reads under 0.95 by geometry.shading').toBeLessThan(0.95);
    ok(await installPlanted(hub, 'remesh', PLANTED, { mode: 'isotropic', target_edge: ISOTROPIC_EDGE }), `the planted ${PLANTED} installed and listed for remesh`);
    const bad = await runJob(hub, 'remesh', REMESH_QUAD, [{ name: 'mesh', path: input.path }], PLANTED);
    proof('ac9-planted.json', { reply: bad.outcome.value, ratio });
    expect({ status: statusOf(bad.outcome), check: bad.outcome.value.check }, `the planted run: ${brief(bad)}`).toEqual({ status: 'failed', check: CHECK });
    expect(String(bad.outcome.value.reason ?? ''), 'the reason names the quad ratio').toMatch(/quad_ratio/);
  }, TIMEOUT);
});
