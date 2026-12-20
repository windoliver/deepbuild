import { describe, expect, it } from 'vitest';
import {
  AC, SIZE, STORYBOOK, blankness, cameraOnly, castleExample, drawScenes, finalOf, refusalsOf, requireMetal, storybook, threeTimes,
  useDir, useGpu, withUnknownItem,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`AC1 ${AC.opens} the storybook castle opens in the 3D view at 1280 × 800 and draws`, () => {
  it(`AC1 ${AC.opens} ${STORYBOOK} with its look draws at 1280 × 800 with no item refused, and its frames at 0 s, the middle and the end are each nonblank`, () => {
    const scene = storybook();
    expect(scene.doc['size'], `${STORYBOOK} is ${SIZE[0]} × ${SIZE[1]}`).toEqual(SIZE);
    requireMetal();
    const out = dir();
    const [shots] = drawScenes(gpu(), out, [{ scene, times: threeTimes(scene.doc), targets: ['final'] }]);
    expect(shots!.flatMap(refusalsOf), 'items the view refuses or leaves out').toEqual([]);
    expect(shots!.flatMap((s) => blankness(finalOf(out, s)).map((why) => `at ${s.t} s ${why}`)), 'blank frames').toEqual([]);
  }, 3_600_000);

  it(`AC1 ${AC.opens} planted: an item the view does not know is reported refused, and a document of only its camera draws blank frames`, () => {
    requireMetal();
    const out = dir();
    const castle = castleExample();
    const scene = storybook();
    const [unknown, bare] = drawScenes(gpu(), out, [
      { scene: { ...scene, name: 'with an unknown item', doc: withUnknownItem(scene.doc) }, times: [0], targets: ['final'] },
      { scene: { ...castle, name: 'the castle example with only its camera', doc: cameraOnly(castle.doc) }, times: [0], targets: ['final'] },
    ]);
    expect(refusalsOf(unknown![0]!).join('\n'), 'the planted unknown item is refused by name').toMatch(/tower_6093_unknown|storybook\.unknown_tower@1|refuses/);
    expect(blankness(finalOf(out, bare![0]!)), 'a frame of nothing but the camera reads blank').not.toEqual([]);
  }, 3_600_000);
});
