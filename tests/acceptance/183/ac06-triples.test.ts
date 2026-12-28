import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bake, bakeRun } from './helpers.ts';
import { gridParams, level } from './level.ts';
import { claimsBothTriples, otherMachineMisses, writeJobFor } from './triples.ts';

describe(`${AC[6]} the level's graph, in both forms, is the same bytes on macOS arm64 and Linux x86_64`, () => {
  it(`${AC[6]} the baker claims the same bytes on both triples, gives the same bytes twice here, and the grid and mesh graphs from Linux x86_64 are this machine's bytes; without those bytes the test is INCONCLUSIVE`, async () => {
    await claimsBothTriples();
    const w = level();
    const { form: _grid, ...mesh } = gridParams();
    const here = { grid: (await bake(gridParams(), w)).bytes, mesh: (await bake(mesh, w)).bytes };
    expect((await bakeRun(mesh, w)).outputs['graph']?.equals(here.mesh), 'the mesh form, the default, baked again here gives the same bytes').toBe(true);
    expect((await bake(mesh, w)).form, 'with no form named the job bakes the mesh form').toBe('mesh');
    writeJobFor('level-grid', gridParams(), w);
    writeJobFor('level-mesh', mesh, w);
    expect(otherMachineMisses(here), 'the Linux x86_64 graphs are this machine\'s bytes').toEqual([]);
  }, TIMEOUT);
});
