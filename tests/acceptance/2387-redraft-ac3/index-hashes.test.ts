import { describe, expect, it } from 'vitest';
import { TIMEOUT } from '../195/jobs/helpers.ts';
import { indexFields, packFourTimes, sha256 } from './packs.ts';

describe('#2387.39df8a17 each index names its image and the index it kept', () => {
  it('#2387.39df8a17 each of the four packs records its own atlas image\'s SHA-256 as atlas, and the second, third and fourth record as kept the SHA-256 of the index each kept', async () => {
    const packs = await packFourTimes();
    const atlases = packs.map((p, k) => ({ pack: k + 1, atlas: indexFields(p, k + 1)['atlas'] }));
    expect(atlases, "each index's atlas is the SHA-256 of the atlas image it was packed with").toEqual(packs.map((p, k) => ({ pack: k + 1, atlas: sha256(p.atlas) })));
    const kept = packs.slice(1).map((p, k) => ({ pack: k + 2, kept: indexFields(p, k + 2)['kept'] }));
    expect(kept, "each later index's kept is the SHA-256 of the index given as keep").toEqual(packs.slice(1).map((_, k) => ({ pack: k + 2, kept: sha256(packs[k]!.index) })));
  }, TIMEOUT);
});
