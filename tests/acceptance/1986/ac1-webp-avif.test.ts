import { describe, it } from 'vitest';
import { ALBEDO, AVIF_SIDE, WEBP_SIDE, webpAndAvifSources } from './fixtures.ts';
import { AC1, DECODE_TOOL, TIMEOUT, convertIn, doneMesh, expectBaseColorPngEqual, expectDeliveredAsItCame, heldOrBlocked, openWorld, type Source, type World } from './helpers.ts';

let opened: Promise<{ w: World; files: Source[] }> | undefined;
const world = () => (opened ??= (async () => { const files = await webpAndAvifSources(); return { w: await openWorld(files, 'private'), files }; })());

describe(`${AC1} WebP and AVIF base color images convert in to PNG from the extension's image, never the fallback`, () => {
  it(`${AC1} a glTF whose base color uses EXT_texture_webp with a 2 × 2 PNG fallback converts to a working copy whose base color map equals the 256 × 256 PNG pixel for pixel, while the delivered file keeps its WebP image`, async () => {
    const { w, files } = await world();
    heldOrBlocked(w, DECODE_TOOL);
    const glb = doneMesh(w, await convertIn(w, DECODE_TOOL, 'gltf', 'crate-webp.gltf', WEBP_SIDE), `crate-webp.gltf on ${DECODE_TOOL}`);
    expectBaseColorPngEqual(glb, ALBEDO, 'the 256 × 256 PNG albedo.webp losslessly encodes');
    expectDeliveredAsItCame(w, files, ['crate-webp.gltf', 'albedo.webp']);
  }, TIMEOUT);

  it(`${AC1} a glTF whose base color uses EXT_texture_avif converts to a working copy whose base color map equals the 256 × 256 PNG pixel for pixel, while the delivered file keeps its AVIF image`, async () => {
    const { w, files } = await world();
    heldOrBlocked(w, DECODE_TOOL);
    const glb = doneMesh(w, await convertIn(w, DECODE_TOOL, 'gltf', 'crate-avif.gltf', AVIF_SIDE), `crate-avif.gltf on ${DECODE_TOOL}`);
    expectBaseColorPngEqual(glb, ALBEDO, 'the 256 × 256 PNG albedo.avif losslessly encodes');
    expectDeliveredAsItCame(w, files, ['crate-avif.gltf', 'albedo.avif']);
  }, TIMEOUT);
});
