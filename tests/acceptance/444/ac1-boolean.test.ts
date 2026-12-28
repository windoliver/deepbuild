import { describe, expect, it } from 'vitest';
import { CUT_VOLUME, castleWall, nonManifoldCutter, slitCutter } from './castle.ts';
import { glb, merge, surface, volume, watertightFailures, type Mesh } from './fixtures/planted/mesh.mjs';
import { AC, TIMEOUT, brief, hubOf, meshOf, mustBeDone, outputsOf, proof, runJob, statusOf, writeInput } from './helpers.ts';

function strayFaces(part: Mesh, maker: Mesh): number {
  const near = surface(maker);
  let stray = 0;
  for (let t = 0; t < part.indices.length; t += 3) {
    const c = [0, 1, 2].map((k) => (part.positions[part.indices[t]! * 3 + k]! + part.positions[part.indices[t + 1]! * 3 + k]! + part.positions[part.indices[t + 2]! * 3 + k]!) / 3);
    if (near(c) > 1e-4) stray++;
  }
  return stray;
}

describe(`${AC[1]} a boolean of two watertight meshes keeps named parts and refuses a non-manifold input`, () => {
  it(`${AC[1]} the castle wall minus its arrow slits is one watertight mesh asset of 6.7 m³ whose parts wall and slit each lie on the faces that made them`, async () => {
    const hub = await hubOf(['boolean']);
    const wall = writeInput(hub, 'wall.glb', glb([castleWall()]));
    const slits = writeInput(hub, 'slits.glb', glb([slitCutter()]));
    const run = await runJob(hub, 'boolean', { base: wall.sha, ops: [{ op: 'difference', with: slits.sha }] }, [{ name: 'base', path: wall.path }, { name: 'with', path: slits.path }]);
    const d = await mustBeDone(hub, run, 'the boolean of the castle wall and its slits', ['mesh']);
    const parts = meshOf(d.files.mesh!, 'the boolean output');
    proof('ac1-boolean.json', { reply: run.outcome.value, parts: parts.map((p) => ({ name: p.name, triangles: p.indices.length / 3 })) });
    expect(parts.map((p) => p.name).sort(), 'the output names its parts by the input parts that made them').toEqual(['slit', 'wall']);
    const all = merge(parts);
    expect(watertightFailures(all, 'the boolean output'), 'every edge of the welded output is shared by exactly two faces, one each way').toEqual([]);
    expect(Math.abs(volume(all) - CUT_VOLUME), `the output encloses the wall less the two slits, ${CUT_VOLUME} m³; it encloses ${volume(all)}`).toBeLessThan(1e-4);
    const makers: Record<string, Mesh> = { wall: castleWall(), slit: slitCutter() };
    for (const part of parts) {
      expect(part.indices.length, `the part ${part.name} has faces`).toBeGreaterThan(0);
      expect(strayFaces(part, makers[part.name]!), `faces of the part ${part.name} whose centres lie off the input ${part.name}'s surface by more than 0.1 mm`).toBe(0);
    }
  }, TIMEOUT);

  it(`${AC[1]} a boolean whose cutter is two boxes sharing one edge is refused, naming that input's hash and the fix remesh, and keeps nothing`, async () => {
    const hub = await hubOf(['boolean']);
    const wall = writeInput(hub, 'wall.glb', glb([castleWall()]));
    const bad = writeInput(hub, 'bow-tie.glb', glb([nonManifoldCutter()]));
    expect(watertightFailures(nonManifoldCutter(), 'the bow-tie cutter'), 'the planted input is non-manifold by this suite\'s own reading').not.toEqual([]);
    const run = await runJob(hub, 'boolean', { base: wall.sha, ops: [{ op: 'difference', with: bad.sha }] }, [{ name: 'base', path: wall.path }, { name: 'with', path: bad.path }]);
    proof('ac1-refused.json', run.outcome.value);
    expect(statusOf(run.outcome), `the boolean with a non-manifold cutter: ${brief(run)}`).toBe('refused');
    const reason = String(run.outcome.value.reason ?? '');
    expect(/\bremesh\b/.test(reason), `the refusal names the fix, remesh: ${reason}`).toBe(true);
    expect(reason.includes(bad.sha), `the refusal names the non-manifold input by its SHA-256, ${bad.sha}: ${reason}`).toBe(true);
    expect(outputsOf(run.outcome), 'nothing is kept').toEqual({});
  }, TIMEOUT);
});
