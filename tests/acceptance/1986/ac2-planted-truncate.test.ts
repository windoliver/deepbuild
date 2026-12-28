import { describe, it } from 'vitest';
import { AC2, FBX_TOOL, TIMEOUT, convertIn, failedNaming, heldOrBlocked, openWorld } from './helpers.ts';
import { FBX_SIDE, objAndFbxSources } from './fixtures.ts';

describe(`${AC2} planted twin: a convert that truncates a 16-bit TIFF to 8 bits`, () => {
  it(`${AC2} a planted convert that writes the 16-bit TIFF side texture as an 8-bit PNG fails, naming the image`, async () => {
    const w = await openWorld(objAndFbxSources(), 'planted');
    heldOrBlocked(w, FBX_TOOL);
    const ran = await convertIn(w, FBX_TOOL, 'fbx', 'crate.fbx', FBX_SIDE);
    failedNaming(ran, `crate.fbx with albedo.tif on the planted ${FBX_TOOL}`, ['albedo.tif', w.sources['albedo.tif']!]);
  }, TIMEOUT);
});
