import { rmSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { BINARIES, REPO, baseSide, binPath, freshDir, headSide, type Side } from '../4394/helpers.ts';
import {
  FACE, NAMED_BINARIES, PLAYER_SETS, binariesLinkingVector, buildBoth, faceAtBase, holdsFace, setBytes, setsAtCommit, setsOfTree,
  strippedBytes, type Target,
} from './helpers.ts';

let head: Side;
let base: Side;
let linking: Target[] = [];
let face: Buffer = Buffer.alloc(0);

beforeAll(() => {
  head = headSide();
  base = baseSide();
  face = faceAtBase(base);
  linking = binariesLinkingVector(REPO);
  buildBoth(head, linking, base, [...BINARIES]);
  console.log(`READING binaries linking deep-canvas-vector at head ${head.commit.slice(0, 9)}: ${linking.map((t) => `${t.crate}/${t.bin}`).join(', ')}`);
// deadline: bounds the cargo builds of every binary at head and the four at the merge base, from an empty target
}, 4 * 3_600_000);

describe('#5813 the math face leaves every binary that links deep-canvas-vector and every player set', () => {
  it('AC1 #5813.859c0305 no stripped native binary that links deep-canvas-vector (deep-app, deep-show, deep-replica, deep-canvas-render among them) holds NewCMMath-Regular.otf\'s bytes, where the merge base\'s four each do', () => {
    const names = linking.map((t) => t.bin);
    expect(names, 'cargo metadata names the four binaries the issue lists among those linking deep-canvas-vector').toEqual(expect.arrayContaining([...NAMED_BINARIES]));
    const dir = freshDir('5813-stripped');
    try {
      const atBase = BINARIES.filter(({ bin }) => holdsFace(strippedBytes(binPath(base, bin), dir, `base-${bin}`), face)).map(({ bin }) => bin);
      expect(atBase, `the check finds ${FACE} in each of the merge base's four stripped binaries, which compile it in`).toEqual(BINARIES.map(({ bin }) => bin));
      const planted = Buffer.concat([strippedBytes(binPath(head, 'deep-canvas-render'), dir, 'head-planted'), Buffer.from([0x5a, 0x5a, 0x5a]), face]);
      expect(holdsFace(planted, face), `the check finds ${FACE} appended at an odd offset to head's stripped deep-canvas-render`).toBe(true);
      const holding = linking.filter(({ bin }) => holdsFace(strippedBytes(binPath(head, bin), dir, `head-${bin}`), face)).map(({ crate, bin }) => `${crate}/${bin}`);
      expect(holding, `stripped binaries at head that still hold ${FACE}'s 1,306,268 bytes`).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
// deadline: bounds stripping and scanning every binary at head and four at the merge base
  }, 3_600_000);

  it('AC1 #5813.859c0305 no player set (figure, game2d, full) that sets.json pins holds NewCMMath-Regular.otf\'s bytes, where the merge base\'s full set does', () => {
    const before = setsAtCommit(base.commit).wasm;
    const baseFull = before.find((f) => f.set === 'full')!;
    expect(holdsFace(setBytes(baseFull), face), `the check finds ${FACE} in the merge base's full player_bg.wasm (sha256 ${baseFull.sha256})`).toBe(true);
    const now = setsOfTree(REPO).wasm;
    expect(now.map((f) => f.set), 'head pins the three player sets').toEqual([...PLAYER_SETS]);
    const holding = now.filter((f) => holdsFace(setBytes(f), face)).map((f) => `${f.set} (${f.path}, sha256 ${f.sha256})`);
    expect(holding, `player sets at head whose player_bg.wasm still holds ${FACE}'s bytes`).toEqual([]);
// deadline: bounds reading three pinned players from git
  }, 600_000);
});
