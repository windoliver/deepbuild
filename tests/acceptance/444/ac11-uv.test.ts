import { describe, expect, it } from 'vitest';
import { REMESH_CUBE, chartedCube } from './castle.ts';
import { glb, readGlb } from './fixtures/planted/mesh.mjs';
import { AC, TIMEOUT, hubOf, mustBeDone, numberAt, proof, runJob, shading, showBin, writeInput } from './helpers.ts';

describe(`${AC[11]} a remesh with keep: [uv0] passes geometry.shading with uv_flipped 0`, () => {
  it(`${AC[11]} the charted cube remeshed isotropically with keep [uv0] carries uv0 on every vertex, and geometry.shading reads uv0's flipped triangles as 0`, async () => {
    const hub = await hubOf(['remesh']);
    const bin = await showBin();
    const input = writeInput(hub, 'cube.glb', glb([chartedCube('cube')]));
    const run = await runJob(hub, 'remesh', { ...REMESH_CUBE, keep: ['uv0'] }, [{ name: 'mesh', path: input.path }]);
    const d = await mustBeDone(hub, run, 'the remesh of the charted cube keeping uv0', ['mesh']);
    const parts = readGlb(d.files.mesh!);
    expect(parts.every((p) => p.uv0 !== undefined && p.uv0.length === (p.positions.length / 3) * 2), 'every primitive of the output carries uv0').toBe(true);
    const reading = shading(bin, d.files.mesh!, { uv_when: 'always' }, 'geometry.shading on the remesh keeping uv0');
    proof('ac11-uv.json', { reply: run.outcome.value, reading });
    expect(numberAt(reading, 'triangles', 'the remesh keeping uv0'), 'the remesh is finer than the 12-triangle cube').toBeGreaterThan(12);
    expect(numberAt(reading, 'uv.uv0.uv_flipped', 'the remesh keeping uv0'), 'geometry.shading\'s uv_flipped on uv0').toBe(0);
  }, TIMEOUT);
});
