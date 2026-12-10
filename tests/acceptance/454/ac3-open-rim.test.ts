import { describe, expect, it } from 'vitest';
import { AC, ASSET_TOOLS, BOOLEAN_DEFAULTS, TIMEOUT, failedWith, plant, plantWrites, proof, reasonOf, runJob, sha256, worldOf } from './helpers.ts';
import { boundaryEdgeIds, boxGlb } from './meshes.ts';

describe(`${AC[3]} a boolean that leaves an open rim fails on geometry.shading's boundary_edges`, () => {
  it(`${AC[3]} the planted open-rim, which drops the pocket's walls from a 1 m block less a pocket, fails naming boundary_edges and one of its open edges`, async () => {
    const w = await worldOf('ac3', { plugins: [ASSET_TOOLS] });
    const block = boxGlb('block', [0, 0, 0], [1, 1, 1]);
    const pocket = boxGlb('pocket', [0.25, 0.25, 0.5], [0.75, 0.75, 1.5]);
    const params = { base: sha256(block), ops: [{ op: 'difference', with: sha256(pocket) }] };
    const tool = await plant(w, 'boolean', 'open-rim', [block]);
    const wrote = plantWrites(w, tool, { ...params, ...BOOLEAN_DEFAULTS }, { base: block, with: [pocket] });
    const open = boundaryEdgeIds(wrote.mesh!);
    expect(open.length, 'the planted output has open edges by this suite\'s own reading').toBeGreaterThan(0);

    const bad = await runJob(w, 'boolean', tool, params, [{ name: 'base', bytes: block }, { name: 'with', bytes: pocket }]);
    proof('ac3-open-rim.json', { reply: bad.value, open });
    failedWith(bad, `the block less its pocket on ${tool}`);
    const reason = reasonOf(bad);
    expect(/\bboundary_edges\b/.test(reason), `the reason names boundary_edges: ${reason}`).toBe(true);
    expect(open.filter((id) => new RegExp(`(?<![\\d:])${id}(?![\\d:])`).test(reason)), `the reason names an open edge of the output, one of ${open.slice(0, 8).join(', ')}: ${reason}`).not.toEqual([]);
  }, TIMEOUT);
});
