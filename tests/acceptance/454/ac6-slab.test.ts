import { describe, expect, it } from 'vitest';
import { AC, ASSET_TOOLS, BOOLEAN_DEFAULTS, TIMEOUT, TOOL, addedDefects, doneWith, exactBooleanTool, failedWith, namesOp, outputFile, plant, plantWrites, pointsIn, proof, reasonOf, receiptOf, runJob, sha256, worldOf, type World } from './helpers.ts';
import { HOLES, SLAB, SLAB_VOLUME, boxGlb, edgesNotSharedByTwoFaces, signedVolume, slabVolumeOfFloats } from './meshes.ts';

const slab = boxGlb(SLAB.name, SLAB.min, SLAB.max);
const holes = HOLES.map((h) => boxGlb(h.name, h.min, h.max));
const PARAMS = { base: sha256(slab), ops: holes.map((h) => ({ op: 'difference', with: sha256(h) })) };
const INPUTS = [{ name: 'base', bytes: slab, byHash: true }, ...holes.map((h) => ({ name: 'with', bytes: h, byHash: true }))];
const world = () => worldOf('ac6', { plugins: [ASSET_TOOLS], yours: [{ name: 'slab.glb', bytes: slab }, ...holes.map((h, i) => ({ name: `hole${i + 1}.glb`, bytes: h }))] });

async function slabHolds(w: World, tool: string, solver: string): Promise<void> {
  const run = await runJob(w, 'boolean', tool, { ...PARAMS, solver }, INPUTS);
  doneWith(run, `the slab's four cuts with solver ${solver} on ${tool}`);
  const volume = signedVolume(outputFile(w, run, 'mesh'));
  const want = slabVolumeOfFloats();
  proof(`ac6-${solver}.json`, { reply: run.value, volume, want });
  expect(Math.abs(want / SLAB_VOLUME - 1), 'the slab less its holes as its f32 corners give it, against 0.084 m³').toBeLessThan(1e-7);
  expect(Math.abs(volume / want - 1), `solver ${solver}'s volume ${volume} against ${want} m³`).toBeLessThanOrEqual(1e-9);
  expect(receiptOf(run)['boolean.tested'], `solver ${solver}'s receipt holds the points tested, of 4,096 seeded`).toBeGreaterThanOrEqual(4000);
  expect(receiptOf(run)['boolean.disagreed'], `solver ${solver}'s receipt holds the points that disagreed`).toBe(0);
}

describe(`${AC[6]} a slab with four square holes cut by one boolean comes out of both solvers at 0.084 m³, and a tool that leaves a cut out fails`, () => {
  it(`${AC[6]} solver manifold on ${TOOL.boolean} gives 0.084 m³ within 1e-9 relative with every tested point agreeing`, async () => {
    await slabHolds(await world(), TOOL.boolean, 'manifold');
  }, TIMEOUT);

  it(`${AC[6]} solver exact on the private runner's boolean tool gives 0.084 m³ within 1e-9 relative with every tested point agreeing`, async () => {
    const w = await world();
    await slabHolds(w, await exactBooleanTool(w), 'exact');
  }, TIMEOUT);

  it(`${AC[6]} the planted one-cut-out, which leaves the fourth hole uncut, returns a closed mesh with no new defect and fails naming ops[3], difference and a point inside the missing hole`, async () => {
    const w = await world();
    const tool = await plant(w, 'boolean', 'one-cut-out', [slab]);
    const wrote = plantWrites(w, tool, { ...PARAMS, ...BOOLEAN_DEFAULTS }, { base: slab, with: holes });
    expect(edgesNotSharedByTwoFaces(wrote.mesh!), 'edges of the planted output not shared by two faces, by this suite\'s own reading').toBe(0);

    const run = await runJob(w, 'boolean', tool, PARAMS, INPUTS);
    proof('ac6-one-cut-out.json', run.value);
    failedWith(run, `the slab's four cuts on ${tool}`);
    const reason = reasonOf(run);
    expect(addedDefects(run, `the slab on ${tool}`), 'defects the missing cut adds').toEqual([]);
    expect(namesOp(reason, 3, 'difference'), `the reason names ops[3] and difference: ${reason}`).toBe(true);
    const hole = HOLES[3]!;
    const inside = (p: number[]) => [0, 1].every((k) => p[k]! >= hole.min[k]! - 1e-3 && p[k]! <= hole.max[k]! + 1e-3) && p[2]! >= SLAB.min[2]! - 1e-3 && p[2]! <= SLAB.max[2]! + 1e-3;
    expect(pointsIn(reason).filter(inside), `a point the reason names lies inside the missing hole ${hole.name}: ${reason}`).not.toEqual([]);
  }, TIMEOUT);
});
