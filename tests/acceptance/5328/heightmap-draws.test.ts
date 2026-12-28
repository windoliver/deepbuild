import { describe, expect, it } from 'vitest';
import {
  AC, STRIP_HEIGHTS, TIMEOUT, flatPlate, heightRefusals, heightmapPlate, lastLiveFrame, liveCall, liveRefusals, payload, readStrips, requireMetal,
  runGpu, sessionDoc, sha256, stripFailures, stripsHeightmap, useDeepGpu, useOut, view3dCall, view3dFrame, writeFile,
} from './helpers.ts';

const bin = useDeepGpu();
const out = useOut();

function heightmapAsset(dir: string): { sha: string; path: string } {
  const png = stripsHeightmap();
  const sha = sha256(png);
  return { sha, path: writeFile(dir, `${sha}.png`, png) };
}

describe('a terrain plate whose height is a heightmap named in the call’s assets draws in the GPU layer', () => {
  it(`${AC.draws} view3d draws the heightmap plate from the call’s assets: nothing refuses params/terrain/height, and each strip’s top edge stands at its heightmap height (5, 1, 7 and 3 m) within 0.4 m`, () => {
    requireMetal();
    const dir = out();
    const map = heightmapAsset(dir);
    const doc = writeFile(dir, 'plate.json', JSON.stringify(sessionDoc('heightmap-5328', heightmapPlate(map.sha))));
    const [reply] = runGpu(bin(), dir, [view3dCall(doc, { [map.sha]: map.path })]);
    expect(heightRefusals(reply!), 'view3d reads the heightmap through the call’s assets').toEqual([]);
    expect(stripFailures(readStrips(view3dFrame(dir, reply!, 'view3d'), STRIP_HEIGHTS)), 'the drawn plate stands at the heightmap’s heights').toEqual([]);
  }, TIMEOUT);

  it(`${AC.draws} a live session draws the heightmap plate from the call’s assets: the session stays live with no issue at params/terrain/height, and each strip’s top edge stands at its heightmap height (5, 1, 7 and 3 m) within 0.4 m`, () => {
    requireMetal();
    const dir = out();
    const map = heightmapAsset(dir);
    const doc = writeFile(dir, 'plate.json', JSON.stringify(payload('heightmap-5328-live', heightmapPlate(map.sha))));
    const [reply] = runGpu(bin(), dir, [liveCall(doc, { [map.sha]: map.path })]);
    expect(liveRefusals(reply!), 'the live session reads the heightmap through the call’s assets').toEqual([]);
    const frame = lastLiveFrame(dir, reply!);
    expect(typeof frame === 'string' ? frame : '', 'a frame of the session was drawn and captured').toBe('');
    if (typeof frame === 'string') return;
    expect(stripFailures(readStrips(frame, STRIP_HEIGHTS)), 'the drawn plate stands at the heightmap’s heights').toEqual([]);
  }, TIMEOUT);

  it(`${AC.draws} planted twin: the strip reading tells the heightmap from a flat plate and from a missing heightmap: a flat 3 m plate reads 3 m on every strip and fails the heightmap’s heights on the other three, and a heightmap the call’s assets don’t hold is refused or fails every strip`, () => {
    requireMetal();
    const dir = out();
    const map = heightmapAsset(dir);
    const flatDoc = writeFile(dir, 'flat.json', JSON.stringify(sessionDoc('flat-5328', flatPlate(3))));
    const missingDoc = writeFile(dir, 'missing.json', JSON.stringify(sessionDoc('missing-5328', heightmapPlate(map.sha))));
    const [flat, missing] = runGpu(bin(), dir, [view3dCall(flatDoc, {}), view3dCall(missingDoc, {})]);
    expect(heightRefusals(flat!), 'the flat plate is drawn').toEqual([]);
    const flatPicture = view3dFrame(dir, flat!, 'the flat plate');
    expect(stripFailures(readStrips(flatPicture, [3, 3, 3, 3])), 'the reading finds the flat plate at 3 m on every strip').toEqual([]);
    expect(stripFailures(readStrips(flatPicture, STRIP_HEIGHTS)).map((f) => f.split(' at ')[0]), 'the flat plate fails the heightmap’s heights on strips 0, 1 and 2').toEqual(['strip 0', 'strip 1', 'strip 2']);
    const refused = heightRefusals(missing!);
    const missingFailures = refused.length > 0 ? [] : stripFailures(readStrips(view3dFrame(dir, missing!, 'the missing heightmap'), STRIP_HEIGHTS));
    expect(refused.length > 0 || missingFailures.length === 4, `a heightmap the call’s assets don’t hold is refused or fails every strip: ${missingFailures.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
