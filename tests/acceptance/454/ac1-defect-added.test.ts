import { describe, expect, it } from 'vitest';
import { ASSET_TOOLS, AC, ENGINE, TIMEOUT, TOOL, addedDefects, doneWith, failedWith, namesCount, plant, proof, reasonOf, runJob, sha256, shadingCounts, worldOf } from './helpers.ts';
import { CUBE_A, CUBE_B, boxGlb, chestGlb } from './meshes.ts';

const world = () => worldOf('ac1', { plugins: [ENGINE, ASSET_TOOLS] });

describe(`${AC[1]} a simplify and a boolean that add a defect each fail naming it and its count, with both counts in the receipt`, () => {
  it(`${AC[1]} the chest simplified to half on meshoptimizer adds no defect and is done, and the planted flip-face that reverses one face of lod1 fails naming flipped_faces 1, its receipt holding 0 in and 1 out`, async () => {
    const w = await world();
    const chest = chestGlb(false).bytes;
    const params = { levels: [{ ratio: 0.5 }] };
    const clean = await runJob(w, 'simplify', TOOL.simplify, params, [{ name: 'mesh', bytes: chest }]);
    proof('ac1-simplify-clean.json', clean.value);
    doneWith(clean, `the chest's simplify on ${TOOL.simplify}`);
    expect(addedDefects(clean, 'the clean simplify'), 'defects the clean simplify adds').toEqual([]);

    const tool = await plant(w, 'simplify', 'flip-face', [chest]);
    const bad = await runJob(w, 'simplify', tool, params, [{ name: 'mesh', bytes: chest }]);
    proof('ac1-simplify-flipped.json', bad.value);
    failedWith(bad, `the chest's simplify on ${tool}`);
    expect(namesCount(reasonOf(bad), 'flipped_faces', 1), `the reason names flipped_faces and its count 1: ${reasonOf(bad)}`).toBe(true);
    const counts = { in: shadingCounts(bad, 'input', 'the flipped simplify').flipped_faces, out: shadingCounts(bad, 'output', 'the flipped simplify').flipped_faces };
    expect(counts, 'the receipt holds flipped_faces in and out').toEqual({ in: 0, out: 1 });
  }, TIMEOUT);

  it(`${AC[1]} the union of two 1 m cubes on manifold-boolean adds no defect and is done, and the planted fin that adds a two-sided fin on one output edge fails naming non_manifold_edges 1, its receipt holding 0 in and 1 out`, async () => {
    const w = await world();
    const a = boxGlb(CUBE_A.name, CUBE_A.min, CUBE_A.max);
    const b = boxGlb(CUBE_B.name, CUBE_B.min, CUBE_B.max);
    const params = { base: sha256(a), ops: [{ op: 'union', with: sha256(b) }] };
    const inputs = [{ name: 'base', bytes: a }, { name: 'with', bytes: b }];
    const clean = await runJob(w, 'boolean', TOOL.boolean, params, inputs);
    proof('ac1-boolean-clean.json', clean.value);
    doneWith(clean, `the cubes' union on ${TOOL.boolean}`);
    expect(addedDefects(clean, 'the clean union'), 'defects the clean union adds').toEqual([]);

    const tool = await plant(w, 'boolean', 'fin', [a]);
    const bad = await runJob(w, 'boolean', tool, params, inputs);
    proof('ac1-boolean-fin.json', bad.value);
    failedWith(bad, `the cubes' union on ${tool}`);
    expect(namesCount(reasonOf(bad), 'non_manifold_edges', 1), `the reason names non_manifold_edges and its count 1: ${reasonOf(bad)}`).toBe(true);
    const counts = { in: shadingCounts(bad, 'input', 'the finned union').non_manifold_edges, out: shadingCounts(bad, 'output', 'the finned union').non_manifold_edges };
    expect(counts, 'the receipt holds non_manifold_edges in and out').toEqual({ in: 0, out: 1 });
  }, TIMEOUT);
});
