import { describe, expect, it } from 'vitest';
import { CHEST_MAX, CHEST_MIN, PLY_POINTS, STL_MAX_MM, STL_MIN_MM, boxOf, fbxTruncated, imageBytes, objChest, plyScan, stlBracket, worldBox } from './formats.ts';
import { AC, TIMEOUT, boundsMatch, brief, convert, joinRunnerTools, openWorld, readsTheLaneOnly, recordOf, startRunner, storedOutput, validatorErrors, type JobRun, type License, type World } from './helpers.ts';
import { fromObj, fromPly, fromStl } from './stand-in.ts';

const OBJ_LICENSE: License = { name: 'CC-BY-4.0', allows: ['export', 'post'] };
const STL_LICENSE: License = { name: 'CC0-1.0', allows: ['export', 'report', 'post'] };
const PLY_LICENSE: License = { name: 'scan-terms-1984', allows: ['export'] };
const TOOLS = { obj: 'stand-in-convert-obj@1.0.0', stl: 'stand-in-convert-stl@1.0.0', ply: 'stand-in-convert-ply@1.0.0' } as const;
const OUTSIDE_TOOL = 'outside-convert@1.0.0';

const chest = objChest();
let world: Promise<World> | undefined;
function rig(): Promise<World> {
  world ??= (async () => {
    const w = await openWorld([
      { name: 'chest.obj', bytes: chest.obj, license: OBJ_LICENSE },
      { name: 'chest.mtl', bytes: chest.mtl, license: OBJ_LICENSE },
      { name: 'wood.png', bytes: chest.png, license: OBJ_LICENSE },
      { name: 'bracket.stl', bytes: stlBracket(), license: STL_LICENSE },
      { name: 'scan.ply', bytes: plyScan(), license: PLY_LICENSE },
      { name: 'crate-cm-z-up.fbx', bytes: fbxTruncated(), license: OBJ_LICENSE },
    ]);
    const runner = await startRunner(Object.values(TOOLS), { '/obj': fromObj, '/stl': fromStl, '/ply': fromPly });
    await joinRunnerTools(w, runner, [{ tool: TOOLS.obj, path: '/obj' }, { tool: TOOLS.stl, path: '/stl' }, { tool: TOOLS.ply, path: '/ply' }]);
    return w;
  })();
  return world;
}

async function convertedAsset(w: World, r: JobRun, license: License): Promise<Buffer> {
  expect(r.status, `the convert is done: ${brief(r)}`).toBe('done');
  const mesh = storedOutput(w, r, 'mesh');
  expect(await validatorErrors(mesh.bytes), 'the Khronos validator passes the .glb with no errors').toEqual([]);
  expect(mesh.entry.license, `the deep_job answer's mesh carries the source's license: ${brief(r)}`).toEqual(license);
  expect((await recordOf(w, mesh.sha))?.license, 'the .glb\'s evidence record carries the source\'s license').toEqual(license);
  return mesh.bytes;
}

describe(`${AC[1]} each format converts to a .glb in metres with +Y up that the Khronos validator passes, with the source's license`, () => {
  it(`${AC[1]} an OBJ with its MTL and texture converts, by hash with its side files, to a .glb holding the texture whose bounds equal the source's`, async () => {
    const w = await rig();
    const r = await convert(w, TOOLS.obj, { from: 'obj', to: 'glb', side: ['chest.mtl', 'textures/wood.png'] }, [
      { name: 'file', file: 'chest.obj' }, { name: 'side', file: 'chest.mtl' }, { name: 'side', file: 'wood.png' },
    ]);
    const glb = await convertedAsset(w, r, OBJ_LICENSE);
    boundsMatch(worldBox(glb), { min: CHEST_MIN, max: CHEST_MAX }, 'the OBJ\'s .glb');
    expect(imageBytes(glb).some((b) => b.equals(chest.png)), 'the .glb holds the MTL\'s texture byte for byte').toBe(true);
  }, TIMEOUT);

  it(`${AC[1]} an STL modeled in millimetres with +Z up converts to a .glb whose bounds are the source's in metres with +Y up`, async () => {
    const w = await rig();
    const r = await convert(w, TOOLS.stl, { from: 'stl', to: 'glb' }, [{ name: 'file', file: 'bracket.stl' }]);
    const glb = await convertedAsset(w, r, STL_LICENSE);
    const want = { min: [STL_MIN_MM[0] / 1000, STL_MIN_MM[2] / 1000, -STL_MAX_MM[1] / 1000], max: [STL_MAX_MM[0] / 1000, STL_MAX_MM[2] / 1000, -STL_MIN_MM[1] / 1000] };
    boundsMatch(worldBox(glb), want, 'the STL\'s .glb');
  }, TIMEOUT);

  it(`${AC[1]} a PLY scan converts to a .glb whose bounds equal the scan's, under the scan's own license`, async () => {
    const w = await rig();
    const r = await convert(w, TOOLS.ply, { from: 'ply', to: 'glb' }, [{ name: 'file', file: 'scan.ply' }]);
    const glb = await convertedAsset(w, r, PLY_LICENSE);
    boundsMatch(worldBox(glb), boxOf(PLY_POINTS), 'the PLY\'s .glb');
  }, TIMEOUT);

  it(`${AC[1]} an FBX in centimetres with Z up converts and a truncated FBX fails naming the file, through the FBX writer's own tool on the private runner`, async () => {
    const w = await rig();
    const r = await convert(w, OUTSIDE_TOOL, { from: 'fbx', to: 'glb' }, [{ name: 'file', file: 'crate-cm-z-up.fbx' }]);
    readsTheLaneOnly(r, 'the FBX converts');
  }, TIMEOUT);
});
