import { beforeAll, describe, expect, it } from 'vitest';
import { REPO, baseSide, binPath, buildOn, headSide, type Side } from '../4394/helpers.ts';
import {
  BUILD_MS, FACE_FILE, LINKERS, NAMED_BINARIES, PLAYER_SETS, RENDER, RUN_MS, faceOf, heldWindows, playerFile, playerSets, strippedBytes,
  windowsOf,
} from './helpers.ts';

let head: Side;
let base: Side;
let windows: Buffer[] = [];

const prepare = (): void => {
  head = headSide();
  base = baseSide();
  windows = windowsOf(faceOf(base));
  buildOn(head, LINKERS);
  buildOn(base, [RENDER]);
};
// deadline: the nine binaries at head and deep-canvas-render at the merge base take hours to build on a loaded machine
beforeAll(prepare, BUILD_MS);

describe('#5813 the math face leaves every native binary that links deep-canvas-vector and every player set', () => {
  // deadline: stripping nine debug binaries and reading each for the face's windows
  it('#5813.859c0305 no stripped deep-app, deep-show, deep-replica, deep-canvas-render, or other binary linking deep-canvas-vector holds any 4 KB window of NewCMMath-Regular.otf, while the merge base\'s stripped deep-canvas-render holds every one', { timeout: RUN_MS }, () => {
    expect(LINKERS.map((l) => l.bin), 'the four binaries the issue names are among those read').toEqual(expect.arrayContaining(NAMED_BINARIES));
    const atBase = heldWindows(strippedBytes(binPath(base, RENDER.bin)), windows);
    expect(atBase, `the check finds ${FACE_FILE} compiled into the merge base's (${base.commit}) stripped deep-canvas-render: ${atBase} of ${windows.length} windows`).toBe(windows.length);
    const holding = LINKERS.flatMap(({ bin }) => {
      const n = heldWindows(strippedBytes(binPath(head, bin)), windows);
      return n > 0 ? [`${bin} holds ${n} of ${windows.length} windows of ${FACE_FILE}`] : [];
    });
    console.log(`READING binaries read at head ${head.commit}: ${LINKERS.map((l) => l.bin).join(', ')}`);
    expect(holding, `no stripped binary that links deep-canvas-vector holds ${FACE_FILE}'s bytes`).toEqual([]);
  });

  // deadline: reading three player sets' WebAssembly from the checkout or from git
  it('#5813.859c0305 none of the player sets figure, game2d and full that sets.json names holds any 4 KB window of NewCMMath-Regular.otf, while the merge base\'s full set holds every one', { timeout: RUN_MS }, () => {
    const baseFull = playerSets(base.src).find((s) => s.set === 'full');
    expect(baseFull, "the merge base's sets.json names the full set").toBeDefined();
    const atBase = heldWindows(playerFile(base.src, 'full', baseFull!.wasm), windows);
    expect(atBase, `the check finds ${FACE_FILE} compiled into the merge base's full player_bg.wasm (${baseFull!.wasm.sha256}): ${atBase} of ${windows.length} windows`).toBe(windows.length);
    const sets = playerSets(REPO);
    expect(sets.map((s) => s.set).sort(), "head's sets.json names the player sets figure, game2d and full").toEqual([...PLAYER_SETS].sort());
    const holding = sets.flatMap((s) => {
      const n = heldWindows(playerFile(REPO, s.set, s.wasm), windows);
      return n > 0 ? [`the ${s.set} set's player_bg.wasm (${s.wasm.sha256}) holds ${n} of ${windows.length} windows of ${FACE_FILE}`] : [];
    });
    expect(holding, `no player set holds ${FACE_FILE}'s bytes`).toEqual([]);
  });
});
