import { describe, expect, it } from 'vitest';
import { baseColorImages, fallbackPng, imageBytes, panelGltf, panelPng, pngHeader, readGlb, type Json } from './fixtures.ts';
import { AC1, DECODE, TIMEOUT, convertIn, heldOrBlocked, losslessWebp, openWorld, output, plantedAnswer, sha256, show } from './helpers.ts';

const FALLBACK_URI = 'textures/panel-2x2.png';
const WEBP_URI = 'textures/panel.webp';

describe(`${AC1} a planted convert that reads the core fallback in place of the EXT_texture_webp image fails`, () => {
  it(`${AC1} a planted gltf-decode@1.0.0 that qualifies, then reads the 2 × 2 PNG fallback of a texture whose EXT_texture_webp source is a lossless 256 × 256 WebP, writes a 2 × 2 base color map and its convert fails naming the WebP image with no mesh answered`, async () => {
    const webp = losslessWebp(panelPng());
    const w = await openWorld([
      { name: 'panel.gltf', bytes: panelGltf(FALLBACK_URI, WEBP_URI) },
      { name: 'panel-2x2.png', bytes: fallbackPng() },
      { name: 'panel.webp', bytes: webp },
    ]);
    heldOrBlocked(w, DECODE);
    expect(w.joined, `the planted runner passes convert's qualification at deep install and ${DECODE} joins convert`).toContain(DECODE);

    const ran = await convertIn(w, DECODE, { from: 'gltf', to: 'glb', side: [FALLBACK_URI, WEBP_URI] }, 'panel.gltf', ['panel-2x2.png', 'panel.webp']);

    const planted = plantedAnswer(w, 'panel.gltf');
    const glb = planted?.mesh ? readGlb(planted.mesh) : undefined;
    const maps = glb ? baseColorImages(glb).map((i) => pngHeader(imageBytes(glb, i) ?? Buffer.alloc(0))) : [];
    expect(maps.map((m) => `${m?.width} × ${m?.height}`), 'the planted convert answered a .glb whose base color map is the 2 × 2 fallback').toEqual(['2 × 2']);
    const contents = (planted?.receipt?.contents ?? []) as Json[];
    const unfound = contents.filter((r) => r.state === 'kept' && r.kind === 'image' && !((glb?.json.images ?? []) as Json[]).some((i) => i.name === r.path || i.uri === r.path));
    expect({ rows: contents.map((r) => `${r.kind} ${r.path}`).sort(), unfound }, 'the planted receipt lists one row per source entry and each kept image is in its .glb, so a failure is not a contents row').toEqual({ rows: ['image textures/panel-2x2.png', 'image textures/panel.webp', 'material painted', 'object panel'], unfound: [] });

    expect(['failed', 'refused'], `the convert whose base color map came from the fallback fails: ${ran.text.slice(0, 1500)}`).toContain(ran.value.status);
    const reason = show(ran.value.reason, 4000);
    expect([WEBP_URI, sha256(webp)].some((name) => reason.includes(name)), `the failure names the WebP image as ${WEBP_URI} or its sha256: ${reason}`).toBe(true);
    expect(output(ran, 'mesh').sha256, `the failed convert answers no mesh: ${show(ran.value.outputs)}`).toBeUndefined();
  }, TIMEOUT);
});
