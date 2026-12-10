import { describe, expect, it } from 'vitest';
import { lwoBox, mdd, quadGlb, vtkPolydataBox, type Box, type Vec3 } from './fixtures.ts';
import { bounds, boundsOff, keyTimes, morphTargetCount, morphTargetPoints, readGlb, worldPoints } from './gltf.ts';
import { AC3, TIMEOUT, convertIn, heldOrBlocked, openWorld, show, storedMesh, type World } from './helpers.ts';

const LWO = 'lwo-convert@1.1.0';
const MDD = 'mdd-convert@1.0.0';
const VTK = 'vtk-convert@1.0.0';
const LWO2_BOX: Box = { min: [0, 0, -0.75], max: [2, 1, 0.75] };
const LWO3_BOX: Box = { min: [-1, 0, -0.5], max: [1, 2, 0.5] };
const VTK_BOX: Box = { min: [0, 0, -2], max: [3, 0.5, 1] };
const CLOTH: Vec3[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];
const TIMES = [0, 0.04, 0.1];
const FRAMES: Vec3[][] = [CLOTH, CLOTH.map(([x, y, z]) => [x * 2, y, z]), CLOTH.map(([x, y, z]) => [x, y + 0.5, z])];
const ONTO = quadGlb(CLOTH);

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= openWorld([
    { name: 'box.lwo2.lwo', bytes: lwoBox('LWO2', LWO2_BOX) },
    { name: 'box.lwo3.lwo', bytes: lwoBox('LWO3', LWO3_BOX) },
    { name: 'cloth.mdd', bytes: mdd(TIMES, FRAMES) },
    { name: 'cloth.glb', bytes: ONTO },
    { name: 'box.vtk', bytes: vtkPolydataBox(VTK_BOX) },
  ]);
  return opened;
}

const boundsOfFrame = (frame: Vec3[]): Box => bounds(frame.flat());

describe(`${AC3} LWO, MDD point caches and VTK polydata convert in through registered tools`, () => {
  it(`${AC3} an LWO2 box and an LWO3 box each convert in with their bounds within 1e-6 relative`, async () => {
    const w = await world();
    heldOrBlocked(w, LWO);
    for (const [file, want] of [['box.lwo2.lwo', LWO2_BOX], ['box.lwo3.lwo', LWO3_BOX]] as const) {
      const got = bounds(worldPoints(readGlb(storedMesh(w, await convertIn(w, LWO, { from: 'lwo', to: 'glb' }, file)))));
      expect(boundsOff(got, want), `the .glb from ${file} has the bounds ${show(want)} within 1e-6 relative (it has ${show(got)})`).toEqual([]);
    }
  }, TIMEOUT);

  it(`${AC3} an MDD point cache of three frames at 0, 0.04 and 0.1 s converts onto its mesh as morph targets with one clip whose key times equal the frame times and whose frames have the cache's bounds`, async () => {
    const w = await world();
    heldOrBlocked(w, MDD);
    const g = readGlb(storedMesh(w, await convertIn(w, MDD, { from: 'mdd', to: 'glb', onto: w.sources['cloth.glb'] }, 'cloth.mdd', { onto: ['cloth.glb'] })));
    expect((g.json.animations ?? []).length, `the converted cache holds one clip: ${show(g.json.animations)}`).toBe(1);
    const times = keyTimes(g, 0);
    expect(times.length === TIMES.length && times.every((t, i) => Math.abs(t - TIMES[i]!) <= 1e-6), `the clip's key times ${show(times)} equal the file's frame times ${show(TIMES)}`).toBe(true);
    expect(morphTargetCount(g), 'each frame of the cache is a morph target').toBe(FRAMES.length);
    FRAMES.forEach((frame, i) => {
      const got = bounds(morphTargetPoints(g, i));
      expect(boundsOff(got, boundsOfFrame(frame)), `morph target ${i} has frame ${i}'s bounds ${show(boundsOfFrame(frame))} within 1e-6 relative (it has ${show(got)})`).toEqual([]);
    });
  }, TIMEOUT);

  it(`${AC3} a VTK polydata box converts in with its bounds within 1e-6 relative`, async () => {
    const w = await world();
    heldOrBlocked(w, VTK);
    const got = bounds(worldPoints(readGlb(storedMesh(w, await convertIn(w, VTK, { from: 'vtk', to: 'glb' }, 'box.vtk')))));
    expect(boundsOff(got, VTK_BOX), `the .glb from box.vtk has the bounds ${show(VTK_BOX)} within 1e-6 relative (it has ${show(got)})`).toEqual([]);
  }, TIMEOUT);
});
