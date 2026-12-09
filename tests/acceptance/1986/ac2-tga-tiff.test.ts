import { describe, it } from 'vitest';
import { FBX_SIDE, OBJ_SIDE, TGA_ALBEDO, TIFF_ALBEDO, objAndFbxSources } from './fixtures.ts';
import { AC2, FBX_TOOL, MESH_TOOL, TIMEOUT, convertIn, doneMesh, expectBaseColorPngEqual, heldOrBlocked, openWorld, type World } from './helpers.ts';

let opened: Promise<World> | undefined;
const world = () => (opened ??= openWorld(objAndFbxSources(), 'private'));

describe(`${AC2} TGA and TIFF side textures of OBJ and FBX files convert in to PNG at their full bit depth`, () => {
  it(`${AC2} an OBJ whose MTL names a TGA side texture converts to a working copy whose base color map is a PNG equal, pixel for pixel, to the TGA's reference decode`, async () => {
    const w = await world();
    heldOrBlocked(w, MESH_TOOL);
    const glb = doneMesh(w, await convertIn(w, MESH_TOOL, 'obj', 'crate.obj', OBJ_SIDE), `crate.obj with albedo.tga on ${MESH_TOOL}`);
    expectBaseColorPngEqual(glb, TGA_ALBEDO, "albedo.tga's reference decode");
  }, TIMEOUT);

  it(`${AC2} an FBX whose diffuse texture is a 16-bit TIFF side file converts to a working copy whose base color map is a 16-bit PNG equal, pixel for pixel, to the TIFF's reference decode`, async () => {
    const w = await world();
    heldOrBlocked(w, FBX_TOOL);
    const glb = doneMesh(w, await convertIn(w, FBX_TOOL, 'fbx', 'crate.fbx', FBX_SIDE), `crate.fbx with albedo.tif on ${FBX_TOOL}`);
    expectBaseColorPngEqual(glb, TIFF_ALBEDO, "albedo.tif's 16-bit reference decode");
  }, TIMEOUT);
});
