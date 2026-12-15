import { describe, expect, it } from 'vitest';
import { CELL, ID, NAMES, SIZE, decodePng, numbersOf, placementFaults, runPacker, sha256 } from './helpers.ts';

const ATLAS_195 = '5a6d85fd2c78516b4037271b34a78d901143595531e8a1ac379d7947a930a1ab';

describe(`${ID} atlas.pack of 40 sprites`, () => {
  it(`${ID} packs 40 sprites of 16 px into a 512 px RGBA8 atlas in name order, each edge extruded into its 1 px ring, with a name index recording the atlas image's hash`, () => {
    const packed = runPacker();
    expect(packed.refused, 'atlas.pack packs the 40 sprites').toBeUndefined();
    const im = decodePng(packed.atlas);
    expect([im.width, im.height, im.rgba.length], 'the atlas is 512 × 512 RGBA8').toEqual([SIZE, SIZE, SIZE * SIZE * 4]);
    const numbers = numbersOf(packed.index);
    const inNameOrder = [...NAMES].sort();
    expect(numbers, 'the index names each sprite by its place in name order').toEqual(Object.fromEntries(inNameOrder.map((n, k) => [n, k])));
    expect(numbers.door_open, 'door_open sorts first').toBe(0);
    expect(placementFaults(im, numbers), `each ${CELL} px sprite sits in its cell with its edge pixels repeated in its padding ring`).toEqual([]);
    expect(packed.index.atlas, 'the index records atlas, the SHA-256 of the image it was packed with').toBe(sha256(packed.atlas));
  });

  it(`${ID} two runs in separate processes under different locales and time zones give the same atlas and index bytes, the atlas being #195's bytes`, () => {
    const first = runPacker({ TZ: 'UTC', LANG: 'C', LC_ALL: 'C' });
    const second = runPacker({ TZ: 'Asia/Kolkata', LANG: 'tr_TR.UTF-8', LC_ALL: 'tr_TR.UTF-8' });
    expect(sha256(second.atlas), 'the atlas bytes are the same in both runs').toBe(sha256(first.atlas));
    expect(sha256(second.indexBytes), 'the index bytes are the same in both runs').toBe(sha256(first.indexBytes));
    expect(sha256(first.atlas), "without keep the atlas bytes are #195's, recorded from the base's packer").toBe(ATLAS_195);
    expect(first.index.atlas, "the index records the atlas image's hash").toBe(sha256(first.atlas));
  });
});
