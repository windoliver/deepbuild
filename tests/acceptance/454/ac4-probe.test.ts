import { describe, expect, it } from 'vitest';
import { AC, ENGINE, TIMEOUT, failedWith, outputMeasured, plant, plantWrites, proof, reasonOf, runJob, sha256, stored, storedHashes, worldOf } from './helpers.ts';
import { accessorValues, readGlb } from './glb.ts';
import { chestGlb } from './meshes.ts';

const PARAMS = { levels: [{ ratio: 0.5 }] };

describe(`${AC[4]} a job's output goes through the mesh probe before geometry.shading reads it`, () => {
  it(`${AC[4]} the stub index-past, whose lod1 has an index equal to its vertex count, fails at the probe naming that accessor, with no output counts in its receipt and nothing stored`, async () => {
    const w = await worldOf('ac4', { plugins: [ENGINE] });
    const chest = chestGlb(false).bytes;
    const tool = await plant(w, 'simplify', 'index-past', [chest]);
    const wrote = plantWrites(w, tool, PARAMS, { mesh: chest });
    const g = readGlb(wrote.lods!);
    const prim = g.json.meshes[0].primitives[0];
    const vertices = g.json.accessors[prim.attributes.POSITION].count as number;
    const accessor = prim.indices as number;
    expect(Math.max(...accessorValues(g, accessor).map((v) => v[0]!)), 'the stub\'s largest index, by this suite\'s own reading').toBe(vertices);

    const before = storedHashes(w);
    const bad = await runJob(w, 'simplify', tool, PARAMS, [{ name: 'mesh', bytes: chest }]);
    proof('ac4-probe.json', { reply: bad.value, accessor, vertices });
    failedWith(bad, `the chest's simplify on ${tool}`);
    const reason = reasonOf(bad);
    expect(new RegExp(`\\baccessors?(?:\\s+|\\[)${accessor}(?![\\d])`).test(reason), `the reason names accessor ${accessor}: ${reason}`).toBe(true);
    expect(outputMeasured(bad), 'receipt readings of geometry.shading on the refused output').toEqual([]);
    expect({ lods: stored(w, sha256(wrote.lods!)) === null, receipt: stored(w, sha256(wrote.receipt!)) === null }, 'neither output is in the evidence store').toEqual({ lods: true, receipt: true });
    expect(storedHashes(w).filter((h) => !before.includes(h) && h !== sha256(chest)), 'files the failed job added to the evidence store').toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a hub planted with DEEP_454_PLANT=measure-before-probe reports defect counts for the same stub's output and fails naming lods`, async () => {
    const w = await worldOf('ac4-planted', { plugins: [ENGINE], hubPlant: 'measure-before-probe' });
    const chest = chestGlb(false).bytes;
    const tool = await plant(w, 'simplify', 'index-past', [chest]);
    const bad = await runJob(w, 'simplify', tool, PARAMS, [{ name: 'mesh', bytes: chest }]);
    proof('ac4-measure-before-probe.json', bad.value);
    failedWith(bad, `the chest's simplify on ${tool} under measure-before-probe`);
    expect(/\blods\b/.test(reasonOf(bad)), `the reason names the output lods: ${reasonOf(bad)}`).toBe(true);
    expect(outputMeasured(bad).length, 'receipt readings of geometry.shading on the output, which the first test finds none of').toBeGreaterThan(0);
  }, TIMEOUT);
});
