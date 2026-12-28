import { beforeAll, describe, expect, it } from 'vitest';
import { chunksOf } from './formula.ts';
import { gridMesh, meshGlb } from './glb.ts';
import { TIMEOUT, probed, useBin, useFolder } from './helpers.ts';
import { builtTree, openWorld, plantTool, runJob, toolOf, writeInput, type World } from './world.ts';

const gpu = useBin('deep-gpu');
const folder = useFolder();
let w: World;
let tool = '';
let opened = 'not opened';
beforeAll(async () => {
  try {
    w = await openWorld();
    tool = await toolOf(w, 'chunks.build', /./);
    opened = '';
  } catch (e) { opened = (e as Error).message; }
}, TIMEOUT);

const CELLS = 512;
const hills = (): Buffer => meshGlb(gridMesh([-512, -512], [512, 512], CELLS, (x, z) => 20 * Math.sin(x / 40) * Math.cos(z / 35) + 2 * Math.sin(x / 3) * Math.sin(z / 4)));

describe('#199.d4badf3e a simplifier\'s own word never sets a chunk\'s error', () => {
  it('#199.d4badf3e a mesh built with the stub simplifier that reports half its true error records each chunk at the measured value: the same errors as the honest build, and a tree the probe accepts', async () => {
    expect(opened, 'the hub lists chunks.build').toBe('');
    const path = writeInput(w, 'hills.glb', hills());
    const honest = builtTree(w, await runJob(w, 'chunks.build', tool, { source: 'mesh' }, [{ name: 'mesh', path }]), 'chunks.build of the hills');
    const stub = builtTree(w, await runJob(w, 'chunks.build', await plantTool(w, 'chunks.build', tool, 'simplifier_reports_half'), { source: 'mesh' }, [{ name: 'mesh', path }]), 'chunks.build of the hills on the stub simplifier');
    const errors = (tree: typeof honest): Map<number, number> => new Map(chunksOf(tree.tree).map((c) => [c.id, c.error]));
    const [measured, recorded] = [errors(honest), errors(stub)];
    expect(honest.tree.root.children.length, 'the hills split into more than one level').toBeGreaterThan(0);
    expect(honest.tree.root.error, 'the root\'s measured error').toBeGreaterThan(0);
    const off = [...measured].filter(([id, error]) => Math.abs((recorded.get(id) ?? NaN) - error) > error * 1e-6).map(([id, error]) => `chunk ${id} is recorded at ${String(recorded.get(id))} m on the stub, measured ${error} m`);
    expect(off, 'chunks recorded at another value than the measured one').toEqual([]);
    expect(probed(gpu(), folder(), w.store, stub), 'the probe of the tree built on the stub simplifier').toBeNull();
    expect(probed(gpu(), folder(), w.store, honest), 'the probe of the honest tree').toBeNull();
  }, TIMEOUT);
});
