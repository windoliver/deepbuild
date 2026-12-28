import { beforeAll, describe, expect, it } from 'vitest';
import { baseSide, binPath, buildOn, headSide, type Side } from '../4394/helpers.ts';
import { LINKING_VECTOR, MATH_FACE, PLAYER_SETS, RENDER_AND_SHOW, mathFace, playerWasms, probesFound, strippedBytes } from './helpers.ts';

let head: Side;
let base: Side;
let face: Buffer;

beforeAll(() => {
  head = headSide();
  base = baseSide();
  face = mathFace(base);
  buildOn(head, [...LINKING_VECTOR]);
  buildOn(base, [...RENDER_AND_SHOW]);
},
// deadline: cold builds of four binaries at head and two at the merge base
4 * 3_600_000);

describe('#5813 no native binary linking deep-canvas-vector and no player set holds NewCMMath-Regular.otf', () => {
  it('#5813.859c0305 no stripped deep-app, deep-show, deep-replica or deep-canvas-render built at head holds the bytes of the 1,306,268-byte NewCMMath-Regular.otf, while the same scan finds them in the merge base\'s stripped deep-canvas-render and deep-show', () => {
    const atBase = RENDER_AND_SHOW.map(({ bin }) => ({ bin, found: probesFound(strippedBytes(binPath(base, bin), bin), face) }));
    expect(atBase.filter((b) => b.found === 0).map((b) => b.bin), `the scan finds ${MATH_FACE} compiled into the merge base's binaries (${base.commit.slice(0, 9)}): ${JSON.stringify(atBase)}`).toEqual([]);
    const atHead = LINKING_VECTOR.map(({ bin }) => ({ bin, found: probesFound(strippedBytes(binPath(head, bin), bin), face) }));
    console.log(`READING ${MATH_FACE} probes found (of 7, 4 KB each): merge base ${JSON.stringify(atBase)}; head ${JSON.stringify(atHead)}`);
    expect(atHead.filter((b) => b.found > 0).map((b) => `${b.bin} holds ${b.found} of 7 probes of ${MATH_FACE}`)).toEqual([]);
  },
  // deadline: stripping and scanning six debug binaries
  1_200_000);

  it('#5813.859c0305 no player set pinned in sets.json (figure, game2d, full), read from its refs/player commit at its recorded SHA-256, holds NewCMMath-Regular.otf\'s bytes, while the same scan finds them in the merge base\'s full set', () => {
    const baseSets = playerWasms(base.src);
    expect(probesFound(baseSets.get('full')!, face), `the scan finds ${MATH_FACE} in the merge base's pinned full set`).toBeGreaterThan(0);
    const sets = playerWasms(head.src);
    expect([...sets.keys()].sort(), 'sets.json pins the figure, game2d and full sets').toEqual(expect.arrayContaining([...PLAYER_SETS]));
    const found = [...sets].map(([name, bytes]) => ({ name, found: probesFound(bytes, face) }));
    console.log(`READING ${MATH_FACE} probes found in the pinned player sets at head: ${JSON.stringify(found)}`);
    expect(found.filter((s) => s.found > 0).map((s) => `the ${s.name} set's player_bg.wasm holds ${s.found} of 7 probes of ${MATH_FACE}`)).toEqual([]);
  },
  // deadline: reading and scanning six pinned player modules
  600_000);
});
