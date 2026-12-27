import { describe, expect, it } from 'vitest';
import { crossingDecal, type Decal } from './fixtures.ts';
import { AC, TIMEOUT, finalCall, frameHashes, isObject, obj, runTraced, useDir, useGpu, type JsonValue } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const DECALS: Decal[] = ['offset 2 cm by its operator', 'left where it is', 'moved 2 cm toward the camera'];

const withoutHashes = (key: string): string => key.replace(/[0-9a-f]{12,}/g, 'hash');
function placesNaming(value: JsonValue, name: string, at = ''): string[] {
  if (typeof value === 'string') return value.includes(name) ? [at] : [];
  if (Array.isArray(value)) return value.flatMap((v, i) => placesNaming(v, name, `${at}[${i}]`));
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([key, v]) => [...(key.includes(name) ? [`${at}.${withoutHashes(key)}`] : []), ...placesNaming(v, name, `${at}.${withoutHashes(key)}`)]);
}

describe(`${AC[7]} a part with a depth_offset in a final`, () => {
  it(`${AC[7]} the frame has the hash of the same part without the offset, a part moved by that much has another, and the receipt lists the part for its offset alone`, () => {
    const out = dir();
    const replies = runTraced(gpu(), out, DECALS.map((decal) => finalCall(crossingDecal(out, decal), { samples: 16 })));
    const [offset, plain, moved] = replies.map((reply, k) => frameHashes(reply, `the decal ${DECALS[k]}`));
    expect(offset, 'the frame of the decal with a depth_offset, beside the same decal without one').toEqual(plain);
    expect(moved, 'the frame of the decal moved 2 cm, beside the decal left where it is').not.toEqual(plain);
    const [listed, unlisted] = replies.map((reply, k) => placesNaming(obj(reply['receipt'], `the receipt of the decal ${DECALS[k]}`), 'decal'));
    expect(listed!.filter((place) => !unlisted!.includes(place)), 'the places where only the receipt of the decal with a depth_offset names it').not.toEqual([]);
  }, TIMEOUT);
});
