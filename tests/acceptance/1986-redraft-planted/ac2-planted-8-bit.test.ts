import { describe, expect, it } from 'vitest';
import { baseColorImages, gradeTiff, imageBytes, pngHeader, readGlb, texturedFbx, tiff16, type Json } from './fixtures.ts';
import { AC2, FBX, TIMEOUT, convertIn, heldOrBlocked, openWorld, output, plantedAnswer, sha256, show } from './helpers.ts';

const TIFF_URI = 'grade.tif';

describe(`${AC2} a planted convert that truncates a 16-bit TIFF side texture to 8 bits fails`, () => {
  it(`${AC2} a planted fbx-convert@2020.3.7 that qualifies, then writes the 16-bit TIFF diffuse texture of an FBX as an 8-bit map, has its convert fail naming the image with no mesh answered`, async () => {
    const tiff = tiff16(gradeTiff());
    const w = await openWorld([
      { name: 'panel.fbx', bytes: texturedFbx(TIFF_URI) },
      { name: 'grade.tif', bytes: tiff },
    ]);
    heldOrBlocked(w, FBX);
    expect(w.joined, `the planted runner passes convert's qualification at deep install and ${FBX} joins convert`).toContain(FBX);

    const ran = await convertIn(w, FBX, { from: 'fbx', to: 'glb', side: [TIFF_URI] }, 'panel.fbx', ['grade.tif']);

    const planted = plantedAnswer(w, 'panel.fbx');
    const glb = planted?.mesh ? readGlb(planted.mesh) : undefined;
    const maps = glb ? baseColorImages(glb).map((i) => pngHeader(imageBytes(glb, i) ?? Buffer.alloc(0))) : [];
    expect(maps.map((m) => `${m?.width} × ${m?.height}, ${m?.bitDepth}-bit`), 'the planted convert answered a .glb whose base color map is the TIFF truncated to 8 bits').toEqual(['4 × 4, 8-bit']);
    const contents = (planted?.receipt?.contents ?? []) as Json[];
    const unfound = contents.filter((r) => r.state === 'kept' && r.kind === 'image' && !((glb?.json.images ?? []) as Json[]).some((i) => i.name === r.path || i.uri === r.path));
    expect({ rows: contents.map((r) => `${r.kind} ${r.path}`).sort(), unfound }, 'the planted receipt lists one row per source entry and each kept image is in its .glb, so a failure is not a contents row').toEqual({ rows: ['image grade.tif', 'material Painted', 'object Panel'], unfound: [] });

    expect(['failed', 'refused'], `the convert whose map lost the TIFF's low 8 bits fails: ${ran.text.slice(0, 1500)}`).toContain(ran.value.status);
    const reason = show(ran.value.reason, 4000);
    expect([TIFF_URI, sha256(tiff)].some((name) => reason.includes(name)), `the failure names the TIFF image as ${TIFF_URI} or its sha256: ${reason}`).toBe(true);
    expect(output(ran, 'mesh').sha256, `the failed convert answers no mesh: ${show(ran.value.outputs)}`).toBeUndefined();
  }, TIMEOUT);
});
