import { describe, it } from 'vitest';
import { AC1, DECODE_TOOL, TIMEOUT, convertIn, failedNaming, heldOrBlocked, openWorld } from './helpers.ts';
import { WEBP_SIDE, webpAndAvifSources } from './fixtures.ts';

describe(`${AC1} planted twin: a convert that reads the glTF fallback image`, () => {
  it(`${AC1} a planted convert that reads the 2 × 2 PNG fallback in place of the EXT_texture_webp image writes a 2 × 2 map and fails, naming the image`, async () => {
    const w = await openWorld(await webpAndAvifSources(), 'planted');
    heldOrBlocked(w, DECODE_TOOL);
    const ran = await convertIn(w, DECODE_TOOL, 'gltf', 'crate-webp.gltf', WEBP_SIDE);
    failedNaming(ran, `crate-webp.gltf on the planted ${DECODE_TOOL}`, ['albedo.webp', w.sources['albedo.webp']!]);
  }, TIMEOUT);
});
